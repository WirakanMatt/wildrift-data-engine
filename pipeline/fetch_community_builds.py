"""Fetch each champion's community build (core items, boots, final build, keystone, situational items) from
WildRiftFire's public guide pages. Owner authorization 2026-12-06; robots.txt allows /guide/.

Used ONLY as labels to check the math (docs/build-math-options.md, option 3): community builds are opinion, never truth.
Stores item and rune NAMES (facts), one request per champion, 1.2s apart. Evidence: Heuristic.

Usage: python -I pipeline/fetch_community_builds.py   (writes pipeline/community_builds.json)
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pipeline" / "community_builds.json"
BASE = "https://www.wildriftfire.com"
UA = "Mozilla/5.0 (research; wild-rift data engine; respects robots.txt)"


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def names(block: str) -> list[str]:
    return [html.unescape(n).strip() for n in re.findall(r'<div class="name">(.*?)</div>', block, flags=re.S)]


def section(page: str, cls: str) -> str:
    m = re.search(rf'<div class="section {cls}">(.*?)(?=<div class="section |</div>\s*</div>\s*<div class="wf-)', page, flags=re.S)
    return m.group(1) if m else ""


def parse(page: str) -> dict | None:
    start = page.find("Item Build</h2>")
    if start < 0:
        return None
    main = page[start : start + 30000]
    sm = re.search(r"Spells\s*(?:&amp;|&)\s*Runes", main)
    spells_at = sm.start() if sm else -1
    items_part = main[: spells_at if spells_at > 0 else len(main)]
    core = names(section(items_part, "core"))
    boots = names(section(items_part, "boots"))
    final = names(section(items_part, "final"))
    starting = names(section(items_part, "starting"))
    runes_part = main[spells_at:] if spells_at > 0 else ""
    rune_names = re.findall(r'<img class="[A-Za-z]*" src="/images/runes/[^"]+" alt=\'?"?([^\'">]+)', runes_part)[:5]
    keystone = re.search(r'class="keystone" src="[^"]+" alt=\'?"?([^\'">]+)', runes_part)
    sit_start = page.find("Situational Items</h2>")
    situational: dict[str, list[str]] = {}
    if sit_start > 0:
        sit = page[sit_start : sit_start + 30000]
        sit_end = sit.find("Situational Runes")
        sit = sit[: sit_end if sit_end > 0 else len(sit)]
        for m in re.finditer(r'<span class="situation" name="situation">(.*?)</span>(.*?)(?=<span class="situation"|$)', sit, flags=re.S):
            situational[html.unescape(m.group(1)).strip()] = names(m.group(2))
    if not core and not final:
        return None
    return {
        "starting": starting,
        "core": core,
        "boots": boots,
        "final": final,
        "keystone": html.unescape(keystone.group(1)).strip() if keystone else None,
        "runes": [html.unescape(r).strip() for r in rune_names],
        "situational": situational,
    }


def main() -> None:
    with httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True) as client:
        index = client.get(f"{BASE}/champions").text
        slugs = sorted(set(re.findall(r'href=["\']/guide/([a-z0-9\-]+)["\']', index)))
        out: dict[str, dict] = {}
        failed: list[str] = []
        for slug in slugs:
            try:
                r = client.get(f"{BASE}/guide/{slug}")
                parsed = parse(r.text) if r.status_code == 200 else None
            except httpx.HTTPError:
                parsed = None
            if parsed:
                out[norm(slug)] = {"slug": slug, **parsed}
            else:
                failed.append(slug)
            time.sleep(1.2)
    payload = {"source": "wildriftfire.com guide pages", "evidence": "Heuristic (community opinion)", "fetched": time.strftime("%Y-%m-%d"), "champions": out, "failed": failed}
    OUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(out)} champions, {len(failed)} failed: {failed}")


if __name__ == "__main__":
    sys.exit(main())
