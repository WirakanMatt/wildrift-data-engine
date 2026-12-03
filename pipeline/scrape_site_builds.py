"""Fetch and merge live Wild Rift builds from WildRiftFire and WR-META.

The scraper is deliberately defensive: site markup changes and offline runs are
expected, so every page is allowed to fail without affecting existing coverage.
"""

from __future__ import annotations

import argparse
import json
import re
import time
from difflib import SequenceMatcher
from html import unescape
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urljoin

import httpx


ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "app/public/api/latest"
CACHE = ROOT / "pipeline/raw_cn_dump/site_cache"
USER_AGENT = "wildrift-data-engine/1.0 (+https://github.com/)"
ALIASES = {
    "plated steelcaps": "armored_advance",
    "mercurys treads": "chainlaced_crushers",
    "boots of dynamism": "armorcrusher_boots",
    "boots of mana": "spellslingers_shoes",
    "berserkers greaves": "gunmetal_greaves",
    "ionian boots of lucidity": "crimson_lucidity",
    "manamune": "muramana",
    "archangels staff": "seraphs_embrace",
}


def normalize_name(name: str) -> str:
    """Normalize a displayed item/rune name for exact and fuzzy matching."""
    value = unescape(str(name)).lower().replace("’", "'")
    value = re.sub(r"[()'’]", "", value)
    return re.sub(r"[^a-z0-9]+", "", value)


def _lookup_key(name: str) -> str:
    return normalize_name(name)


def _read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _records(data: Any) -> list[dict[str, Any]]:
    if isinstance(data, list):
        return [x for x in data if isinstance(x, dict)]
    if isinstance(data, dict):
        for key in ("items", "runes", "champions", "presets", "data"):
            if isinstance(data.get(key), list):
                return [x for x in data[key] if isinstance(x, dict)]
    return []


def build_lookup(items: Any, runes: Any) -> dict[str, dict[str, Any]]:
    lookup: dict[str, dict[str, Any]] = {}
    for record in _records(items) + _records(runes):
        ident = record.get("id") or record.get("key") or record.get("slug")
        names = [record.get("name"), record.get("title"), record.get("label")]
        if not ident:
            continue
        for name in names:
            if name:
                lookup[_lookup_key(str(name))] = {"id": ident, "name": name, **record}
        # A canonical ID is useful when a site exposes the internal name.
        lookup[_lookup_key(str(ident))] = {"id": ident, **record}
    known_ids = {str(value.get("id")) for value in lookup.values()}
    for alias, ident in ALIASES.items():
        if ident in known_ids:
            lookup[_lookup_key(alias)] = {"id": ident, "name": alias}
    return lookup


def resolve_name(name: str, lookup: dict[str, dict[str, Any]]) -> str | None:
    key = _lookup_key(name)
    if key in lookup:
        return str(lookup[key]["id"])
    candidates = [(SequenceMatcher(None, key, candidate).ratio(), value) for candidate, value in lookup.items()]
    if candidates:
        score, value = max(candidates, key=lambda pair: pair[0])
        if score >= 0.82:
            return str(value["id"])
    return None


def _text(html: str) -> str:
    html = re.sub(r"<script\b[^>]*>.*?</script\s*>", " ", html, flags=re.I | re.S)
    html = re.sub(r"<style\b[^>]*>.*?</style\s*>", " ", html, flags=re.I | re.S)
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", html))).strip()


def _names_from_section(html: str, headings: Iterable[str]) -> list[str]:
    pattern = r"(?:%s)[^<]{0,300}(.*?)(?=<h[1-6]|</section|</article|$)" % "|".join(headings)
    match = re.search(pattern, html, flags=re.I | re.S)
    if not match:
        return []
    chunk = match.group(1)
    names = re.findall(r'(?:alt|title)=["\']([^"\']+)["\']', chunk, flags=re.I)
    if not names:
        names = [x.strip() for x in re.split(r"[|,;]", _text(chunk)) if x.strip()]
    return names


def _rune_from_html(html: str) -> str | None:
    match = re.search(r"(?:keystone|key stone)[^<]{0,160}(?:alt|title)=[\"']([^\"']+)", html, re.I | re.S)
    if match:
        return match.group(1).strip()
    match = re.search(r"(?:keystone|key stone)\s*[:\-]\s*([A-Za-z][A-Za-z '’-]+)", _text(html), re.I)
    return match.group(1).strip() if match else None


def parse_wildriftfire_html(html: str) -> dict[str, Any]:
    return {
        "items": _names_from_section(html, (r"core", r"final\s+build")),
        "keystone": _rune_from_html(html),
    }


def parse_wrmeta_html(html: str) -> dict[str, Any]:
    return {
        "items": _names_from_section(html, (r"build", r"items", r"winrate")),
        "keystone": _rune_from_html(html),
    }


def sanitize_items(names: Iterable[str], lookup: dict[str, dict[str, Any]], unique_groups: dict[str, str] | None = None) -> list[str]:
    result: list[str] = []
    groups: set[str] = set()
    for name in names:
        ident = resolve_name(name, lookup)
        if not ident or ident in result:
            continue
        group = (unique_groups or {}).get(ident)
        if group and group in groups:
            continue
        result.append(ident)
        if group:
            groups.add(group)
    return result


def _preset_items(preset: dict[str, Any]) -> list[str]:
    value = preset.get("build", preset.get("items", []))
    if isinstance(value, dict):
        value = value.get("itemIds", value.get("core", value.get("final", [])))
    return list(value) if isinstance(value, list) else []


def merge_presets(existing: Any, scraped: list[dict[str, Any]], fallback: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Replace only synthetic/site entries; preserve every hand-curated record."""
    records = _records(existing)
    by_key = {(str(p.get("championId")), str(p.get("source"))): p for p in scraped}
    output: list[dict[str, Any]] = []
    replaced: set[tuple[str, str]] = set()
    for preset in records:
        ident = str(preset.get("id", ""))
        key = (str(preset.get("championId")), str(preset.get("source")))
        if ident.endswith(("_generated", "_wildriftfire_live", "_wrmeta_live")) and key in by_key:
            output.append(by_key[key])
            replaced.add(key)
        else:
            output.append(preset)
    for preset in fallback:
        key = (str(preset.get("championId")), str(preset.get("source")))
        if key not in replaced and not any(str(p.get("id")) == preset.get("id") for p in output):
            output.append(preset)
    for preset in scraped:
        if not any(str(p.get("id")) == preset.get("id") for p in output):
            output.append(preset)
    return output


def _fetch(client: httpx.Client, url: str, cache: bool) -> str:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / (re.sub(r"[^a-zA-Z0-9_.-]+", "_", url) + ".html")
    if cache and path.exists():
        return path.read_text(encoding="utf-8")
    response = client.get(url, timeout=20)
    response.raise_for_status()
    if cache:
        path.write_text(response.text, encoding="utf-8")
    return response.text


def _champion_slug(champion: dict[str, Any]) -> str:
    return str(champion.get("slug") or champion.get("name", "")).lower().replace(" ", "-").replace("'", "")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int)
    parser.add_argument("--cache", action="store_true")
    args = parser.parse_args(argv)
    champions = _records(_read_json(API / "champions.json", []))
    items = _read_json(API / "items.json", [])
    runes = _read_json(API / "runes.json", [])
    existing = _read_json(API / "presets.json", [])
    lookup = build_lookup(items, runes)
    unique_groups = {
        str(x.get("id")): str(x.get("uniqueGroup") or x.get("unique_group"))
        for x in _records(items)
        if x.get("uniqueGroup") or x.get("unique_group")
    }
    scraped: list[dict[str, Any]] = []
    counts = {"WildRiftFire": 0, "WR-META": 0}
    with httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True) as client:
        for champion in champions[: args.limit]:
            champ_id = champion.get("id") or champion.get("key")
            if champ_id is None:
                continue
            slug = _champion_slug(champion)
            for source, url, parser_fn in (
                ("WildRiftFire", f"https://www.wildriftfire.com/guide/{slug}", parse_wildriftfire_html),
                ("WR-META", urljoin("https://wr-meta.com/", f"champion/{slug}/"), parse_wrmeta_html),
            ):
                try:
                    parsed = parser_fn(_fetch(client, url, args.cache))
                    valid_items = sanitize_items(parsed.get("items", []), lookup, unique_groups)
                    rune = resolve_name(parsed.get("keystone", ""), lookup) if parsed.get("keystone") else None
                    if len(valid_items) < 5:
                        continue
                    record = {
                        "id": f"{champ_id}_{source.lower().replace('-', '')}_live",
                        "championId": champ_id,
                        "source": source,
                        "label": f"{source} live build",
                        "patch": "7.3g",
                        "build": {
                            "itemIds": valid_items,
                            "keystoneId": rune or "conqueror",
                            "keystoneStacks": 6,
                        },
                    }
                    scraped.append(record)
                    counts[source] += 1
                except Exception:
                    pass
                time.sleep(0.25)
    merged = merge_presets(existing, scraped, [])
    (API / "presets.json").write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[OK] Scraped {counts['WildRiftFire']} WildRiftFire builds and {counts['WR-META']} WR-META builds -> presets.json")


if __name__ == "__main__":
    main()
