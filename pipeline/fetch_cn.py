from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from cn_utils import TENCENT_HEADERS, parse_tencent_js

HERO_LIST_URL = (
    "https://game.gtimg.cn/images/lgamem/act/lrlib/js/heroList/hero_list.js"
)
RANK_STATS_URL = (
    "https://mlol.qt.qq.com/go/lgame_battle_info/hero_rank_list_v2"
)

ROOT_DIR = Path(__file__).resolve().parent.parent
OVERRIDES_PATH = ROOT_DIR / "pipeline" / "overrides.json"
GENERATED_DIR = ROOT_DIR / "pipeline" / "generated"
OUT_DIR = ROOT_DIR / "app" / "public" / "api" / "latest"


def fetch_cn_rank_map(client: httpx.Client) -> dict[str, Any]:
    rank_map: dict[str, Any] = {}
    try:
        resp = client.get(RANK_STATS_URL, timeout=15.0)
        resp.raise_for_status()
        rank_data = resp.json()
        data_root = rank_data.get("data", {})
        if isinstance(data_root, dict):
            for tier_val in data_root.values():
                if not isinstance(tier_val, dict):
                    continue
                for lane_rows in tier_val.values():
                    if not isinstance(lane_rows, list):
                        continue
                    for row in lane_rows:
                        hid = str(row.get("hero_id", ""))
                        if hid and hid not in rank_map:
                            rank_map[hid] = {
                                "winRate": float(
                                    row.get("win_rate_float", row.get("win_rate", 0)) or 0
                                ),
                                "pickRate": float(
                                    row.get("appear_rate_float", row.get("appear_rate", 0)) or 0
                                ),
                                "banRate": float(
                                    row.get("forbid_rate_float", row.get("forbid_rate", 0)) or 0
                                ),
                                "statDate": row.get("dtstatdate", ""),
                            }
    except Exception as exc:
        print(f"[WARN] Could not fetch CN hero_rank_list_v2: {exc}")
    return rank_map


def load_generated_or_fallback(filename: str, fallback: list[Any]) -> list[Any]:
    path = GENERATED_DIR / filename
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return fallback


def build_static_api() -> None:
    overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    with httpx.Client(headers=TENCENT_HEADERS, follow_redirects=True) as client:
        cn_ranks = fetch_cn_rank_map(client)
        cn_catalog_total = 0
        try:
            resp = client.get(HERO_LIST_URL, timeout=15.0)
            resp.raise_for_status()
            parsed = parse_tencent_js(resp.text)
            raw_list = parsed.get("heroList", parsed) if isinstance(parsed, dict) else parsed
            cn_catalog_total = len(raw_list)
        except Exception as exc:
            print(f"[WARN] Could not fetch hero_list.js count: {exc}")

    champions_full = load_generated_or_fallback(
        "champions_full.json", overrides["champions"]
    )
    items_full = load_generated_or_fallback("items_full.json", overrides["items"])
    runes_full = load_generated_or_fallback("runes_full.json", overrides["runes"])

    # Attach live CN ranked stats to every champion
    for champ in champions_full:
        cid = str(champ.get("cnHeroId", ""))
        champ["cnRankStats"] = cn_ranks.get(cid)

    # Curated UI feeds: all champions (verified first), English completed+boots+enchant items, canonical Patch 7.3g runes
    ui_items = [
        it
        for it in items_full
        if it.get("englishVerified") and it.get("tier", "completed") in ("completed", "boots", "enchant")
    ]
    ui_runes = runes_full

    meta = {
        "patch": overrides["patch"],
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "rules": overrides["rules"],
        "endpoints": {
            "champions": "./api/latest/champions.json",
            "championsFull": "./api/latest/champions_full.json",
            "items": "./api/latest/items.json",
            "itemsFull": "./api/latest/items_full.json",
            "runes": "./api/latest/runes.json",
            "runesFull": "./api/latest/runes_full.json",
            "presets": "./api/latest/presets.json",
        },
        "counts": {
            "champions": len(champions_full),
            "items": len(ui_items),
            "itemsFull": len(items_full),
            "runes": len(ui_runes),
            "runesFull": len(runes_full),
            "cnCatalogTotal": cn_catalog_total or len(champions_full),
        },
    }

    (OUT_DIR / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (OUT_DIR / "champions.json").write_text(
        json.dumps(champions_full, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (OUT_DIR / "champions_full.json").write_text(
        json.dumps(champions_full, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (OUT_DIR / "items.json").write_text(
        json.dumps(ui_items, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (OUT_DIR / "items_full.json").write_text(
        json.dumps(items_full, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (OUT_DIR / "runes.json").write_text(
        json.dumps(ui_runes, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (OUT_DIR / "runes_full.json").write_text(
        json.dumps(runes_full, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"[OK] Built static Wild Rift API in {OUT_DIR} "
        f"(Patch {overrides['patch']} | {len(champions_full)} champs, "
        f"{len(ui_items)}/{len(items_full)} items, {len(ui_runes)}/{len(runes_full)} runes)"
    )


if __name__ == "__main__":
    build_static_api()
