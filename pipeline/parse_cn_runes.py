from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import httpx

from cn_en_dictionary import PATCH_73G_RUNES
from cn_utils import TENCENT_HEADERS, parse_tencent_js, slugify, strip_html

RUNE_URL = "https://game.gtimg.cn/images/lgamem/act/lrlib/js/rune/rune.js"

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DUMP_DIR = ROOT_DIR / "pipeline" / "raw_cn_dump"
GENERATED_DIR = ROOT_DIR / "pipeline" / "generated"


def english_slug_from_icon(icon_path: str) -> str:
    if not icon_path:
        return ""
    stem = Path(icon_path).stem
    stem = re.sub(
        r"^(?:Keystone|Domination|Precision|Resolve|Inspiration|Sorcery|Defense|Defence|Defencs|Offense|Utility|Rune)_+",
        "",
        stem,
        flags=re.IGNORECASE,
    )
    stem = stem.replace("_", " ")
    spaced = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", stem)
    spaced = re.sub(r"([A-Za-z])ofthe\s+", r"\1 of the ", spaced)
    spaced = re.sub(r"([A-Za-z])tothe\s+", r"\1 to the ", spaced)
    return slugify(spaced, fallback="")


def extract_cn_rune_list(payload: Any) -> list[dict[str, Any]]:
    if isinstance(payload, list):
        return [x for x in payload if isinstance(x, dict)]
    if isinstance(payload, dict):
        for key in ("runeList", "runes", "data", "list"):
            val = payload.get(key)
            if isinstance(val, list):
                return [x for x in val if isinstance(x, dict)]
            if isinstance(val, dict):
                return [x for x in val.values() if isinstance(x, dict)]
    return []


def parse_cn_runes() -> None:
    RAW_DUMP_DIR.mkdir(parents=True, exist_ok=True)
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)

    with httpx.Client(headers=TENCENT_HEADERS, follow_redirects=True, timeout=15.0) as client:
        resp = client.get(RUNE_URL)
        resp.raise_for_status()
        payload = parse_tencent_js(resp.text)

    (RAW_DUMP_DIR / "runes.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    raw_list = extract_cn_rune_list(payload)
    cn_by_name: dict[str, dict[str, Any]] = {}
    cn_by_slug: dict[str, dict[str, Any]] = {}
    cn_by_icon_key: dict[str, dict[str, Any]] = {}

    def normalize_icon_key(text: str) -> str:
        return re.sub(r"[^a-z0-9]", "", (text or "").lower())

    for raw in raw_list:
        cname = str(raw.get("name", "")).strip()
        if cname and cname not in cn_by_name:
            cn_by_name[cname] = raw
        icon_path = str(raw.get("iconPath", ""))
        islug = english_slug_from_icon(icon_path)
        if islug and islug not in cn_by_slug:
            cn_by_slug[islug] = raw
        if icon_path:
            stem = Path(icon_path).stem
            full_key = normalize_icon_key(stem)
            short_stem = re.sub(
                r"^(?:Keystone|Domination|Precision|Resolve|Inspiration|Sorcery|Defense|Defence|Defencs|Offense|Utility|Rune)_+",
                "",
                stem,
                flags=re.IGNORECASE,
            )
            short_key = normalize_icon_key(short_stem)
            if full_key and full_key not in cn_by_icon_key:
                cn_by_icon_key[full_key] = raw
            if short_key and short_key not in cn_by_icon_key:
                cn_by_icon_key[short_key] = raw

    enriched_runes: list[dict[str, Any]] = []
    matched_count = 0
    missing_icons: list[str] = []

    for entry in PATCH_73G_RUNES:
        item = {k: v for k, v in entry.items() if k not in ("cnNames", "iconKeys")}
        cn_match: dict[str, Any] | None = None
        for cname in entry.get("cnNames", []):
            if cname in cn_by_name:
                cn_match = cn_by_name[cname]
                break
        if cn_match is None:
            for ikey in entry.get("iconKeys", []):
                norm_ikey = normalize_icon_key(ikey)
                if norm_ikey in cn_by_icon_key:
                    cn_match = cn_by_icon_key[norm_ikey]
                    break
        if cn_match is None:
            cn_match = cn_by_slug.get(entry["id"]) or cn_by_icon_key.get(
                normalize_icon_key(entry["id"])
            )

        if cn_match is not None:
            matched_count += 1
            item["cnRuneId"] = str(cn_match.get("runeId", "")).strip()
            item["cnName"] = str(cn_match.get("name", "")).strip()
            item["icon"] = str(cn_match.get("iconPath", "")).strip()
            detail = strip_html(
                str(cn_match.get("detailInfo", "") or cn_match.get("description", ""))
            )
            if detail:
                item["cnDetailInfo"] = detail

        if not item.get("icon"):
            missing_icons.append(item["id"])

        enriched_runes.append(item)

    out_path = GENERATED_DIR / "runes_full.json"
    out_path.write_text(
        json.dumps(enriched_runes, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"[OK] Saved {len(enriched_runes)} canonical Patch 7.3g English runes "
        f"({matched_count} enriched from CN rune.js; missing icons: {missing_icons}) -> {out_path}"
    )


if __name__ == "__main__":
    parse_cn_runes()
