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


RANK_TIER_MAP: dict[str, str] = {
    "0": "overall",
    "1": "diamond_plus",
    "2": "master_plus",
    "3": "challenger",
    "4": "legendary",
    "diamond": "diamond_plus",
    "diamond_plus": "diamond_plus",
    "master": "master_plus",
    "master_plus": "master_plus",
    "grandmaster": "challenger",
    "challenger": "challenger",
    "king": "challenger",
    "super_king": "legendary",
    "legendary": "legendary",
    "peak": "legendary",
}

LANE_MAP: dict[str, str] = {
    "0": "All",
    "1": "Mid",
    "2": "Solo",
    "3": "Duo",
    "4": "Support",
    "5": "Jungle",
    "all": "All",
    "mid": "Mid",
    "middle": "Mid",
    "solo": "Solo",
    "top": "Solo",
    "baron": "Solo",
    "duo": "Duo",
    "ad": "Duo",
    "adc": "Duo",
    "bot": "Duo",
    "dragon": "Duo",
    "support": "Support",
    "sup": "Support",
    "jungle": "Jungle",
    "jug": "Jungle",
    "jg": "Jungle",
}


def compute_meta_tier(win_rate: float, pick_rate: float, ban_rate: float) -> str:
    presence = pick_rate + ban_rate * 0.75
    score = (win_rate - 50.0) * 2.2 + min(presence, 60.0) * 0.18
    if win_rate >= 52.5 and score >= 7.5:
        return "S+"
    if score >= 4.5 or (win_rate >= 51.5 and presence >= 12.0):
        return "S"
    if score >= 1.0 or win_rate >= 50.0:
        return "A"
    if score >= -2.5 or win_rate >= 48.0:
        return "B"
    return "C"


def build_cn_meta_ranks(
    client: httpx.Client,
    champions_full: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    rank_map: dict[str, Any] = {}
    meta_rows: list[dict[str, Any]] = []
    seen_meta_rows: set[tuple[str, str, str]] = set()
    champ_by_cn_id = {
        str(c.get("cnHeroId", "")): c for c in champions_full if c.get("cnHeroId")
    }

    try:
        resp = client.get(RANK_STATS_URL, timeout=15.0)
        resp.raise_for_status()
        rank_data = resp.json()
        data_root = rank_data.get("data", {})
        if isinstance(data_root, dict):
            for tier_key, tier_val in data_root.items():
                if not isinstance(tier_val, dict):
                    continue
                rank_tier = RANK_TIER_MAP.get(str(tier_key).lower(), str(tier_key))
                for lane_key, lane_rows in tier_val.items():
                    if not isinstance(lane_rows, list):
                        continue
                    lane = LANE_MAP.get(str(lane_key).lower(), str(lane_key))
                    for row in lane_rows:
                        hid = str(row.get("hero_id", ""))
                        if not hid:
                            continue
                        def _pct(pct_key: str, dec_key: str) -> float:
                            raw_pct = row.get(pct_key)
                            if raw_pct not in (None, ""):
                                return round(float(raw_pct), 2)
                            raw_dec = float(row.get(dec_key, 0) or 0)
                            return round(raw_dec * 100.0 if raw_dec <= 1.0 else raw_dec, 2)

                        win_rate = _pct("win_rate_percent", "win_rate")
                        pick_rate = _pct("appear_rate_percent", "appear_rate")
                        ban_rate = _pct("forbid_rate_percent", "forbid_rate")
                        stat_date = str(row.get("dtstatdate", "") or "")

                        if hid not in rank_map or (
                            rank_tier == "diamond_plus" and lane == "All"
                        ):
                            rank_map[hid] = {
                                "winRate": win_rate,
                                "pickRate": pick_rate,
                                "banRate": ban_rate,
                                "statDate": stat_date,
                            }

                        champ = champ_by_cn_id.get(hid)
                        if champ:
                            row_key = (str(champ["id"]), lane, rank_tier)
                            if row_key in seen_meta_rows:
                                continue
                            seen_meta_rows.add(row_key)
                            meta_rows.append(
                                {
                                    "championId": champ["id"],
                                    "cnHeroId": hid,
                                    "name": champ["name"],
                                    "avatar": champ.get("avatar", ""),
                                    "class": champ.get("championClass", ""),
                                    "subclass": champ.get("subclass", ""),
                                    "lane": lane,
                                    "rankTier": rank_tier,
                                    "winRate": round(win_rate, 2),
                                    "pickRate": round(pick_rate, 2),
                                    "banRate": round(ban_rate, 2),
                                    "tier": compute_meta_tier(
                                        win_rate, pick_rate, ban_rate
                                    ),
                                    "statDate": stat_date,
                                }
                            )
    except Exception as exc:
        print(f"[WARN] Could not fetch CN hero_rank_list_v2: {exc}")

    # Offline fallback: derive Diamond+ / All rows from existing cnRankStats on champions
    if not meta_rows:
        for champ in champions_full:
            stats = champ.get("cnRankStats")
            if not isinstance(stats, dict):
                continue
            win_rate = float(stats.get("winRate", 0) or 0)
            pick_rate = float(stats.get("pickRate", 0) or 0)
            ban_rate = float(stats.get("banRate", 0) or 0)
            hid = str(champ.get("cnHeroId", ""))
            if hid and hid not in rank_map:
                rank_map[hid] = stats
            row_key = (str(champ["id"]), "All", "diamond_plus")
            if row_key in seen_meta_rows:
                continue
            seen_meta_rows.add(row_key)
            meta_rows.append(
                {
                    "championId": champ["id"],
                    "cnHeroId": hid,
                    "name": champ["name"],
                    "avatar": champ.get("avatar", ""),
                    "class": champ.get("championClass", ""),
                    "subclass": champ.get("subclass", ""),
                    "lane": "All",
                    "rankTier": "diamond_plus",
                    "winRate": round(win_rate, 2),
                    "pickRate": round(pick_rate, 2),
                    "banRate": round(ban_rate, 2),
                    "tier": compute_meta_tier(win_rate, pick_rate, ban_rate),
                    "statDate": str(stats.get("statDate", "") or ""),
                }
            )

    return rank_map, meta_rows


def fetch_cn_rank_map(client: httpx.Client) -> dict[str, Any]:
    rank_map, _ = build_cn_meta_ranks(client, [])
    return rank_map


def load_generated_or_fallback(filename: str, fallback: list[Any]) -> list[Any]:
    path = GENERATED_DIR / filename
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return fallback


def build_static_api() -> None:
    overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    champions_full = load_generated_or_fallback(
        "champions_full.json", overrides["champions"]
    )
    items_full = load_generated_or_fallback("items_full.json", overrides["items"])
    runes_full = load_generated_or_fallback("runes_full.json", overrides["runes"])

    with httpx.Client(headers=TENCENT_HEADERS, follow_redirects=True) as client:
        cn_ranks, meta_rank_rows = build_cn_meta_ranks(client, champions_full)
        cn_catalog_total = 0
        try:
            resp = client.get(HERO_LIST_URL, timeout=15.0)
            resp.raise_for_status()
            parsed = parse_tencent_js(resp.text)
            raw_list = parsed.get("heroList", parsed) if isinstance(parsed, dict) else parsed
            cn_catalog_total = len(raw_list)
        except Exception as exc:
            print(f"[WARN] Could not fetch hero_list.js count: {exc}")

    # Attach live CN ranked stats to every champion
    for champ in champions_full:
        cid = str(champ.get("cnHeroId", ""))
        if cid in cn_ranks:
            champ["cnRankStats"] = cn_ranks[cid]
        elif "cnRankStats" not in champ:
            champ["cnRankStats"] = None

    # Curated UI feeds: all champions (verified first), English completed+boots+enchant items, canonical Patch 7.3g runes
    ui_items = [
        it
        for it in items_full
        if it.get("englishVerified") and it.get("tier", "completed") in ("completed", "boots", "enchant")
    ]
    ui_runes = runes_full

    generated_at = datetime.now(timezone.utc).isoformat()
    meta = {
        "patch": overrides["patch"],
        "generatedAt": generated_at,
        "rules": overrides["rules"],
        "endpoints": {
            "champions": "./api/latest/champions.json",
            "championsFull": "./api/latest/champions_full.json",
            "items": "./api/latest/items.json",
            "itemsFull": "./api/latest/items_full.json",
            "runes": "./api/latest/runes.json",
            "runesFull": "./api/latest/runes_full.json",
            "presets": "./api/latest/presets.json",
            "metaRanks": "./api/latest/meta_ranks.json",
        },
        "counts": {
            "champions": len(champions_full),
            "items": len(ui_items),
            "itemsFull": len(items_full),
            "runes": len(ui_runes),
            "runesFull": len(runes_full),
            "cnCatalogTotal": cn_catalog_total or len(champions_full),
            "metaRanks": len(meta_rank_rows),
        },
    }

    meta_ranks_payload = {
        "patch": overrides["patch"],
        "updatedAt": generated_at,
        "rows": meta_rank_rows,
    }

    (OUT_DIR / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (OUT_DIR / "meta_ranks.json").write_text(
        json.dumps(meta_ranks_payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )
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
    _run_site_build_scraper()
    build_static_api()
from build_presets import main as build_presets_main
import atexit
from build_matchups_json import main as build_matchups_main

atexit.register(build_presets_main)
atexit.register(build_matchups_main)
try:
    from scrape_site_builds import main as scrape_site_builds
except ImportError:
    scrape_site_builds = None
def _run_site_build_scraper() -> None:
    if scrape_site_builds is not None:
        try:
            scrape_site_builds(["--cache"])
        except Exception as exc:
            print(f"[WARN] Site build scraping skipped: {exc}")
