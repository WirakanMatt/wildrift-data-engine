from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

import httpx

HERO_DETAIL_URL = (
    "https://game.gtimg.cn/images/lgamem/act/lrlib/js/hero/{hero_id}.js"
)

ROOT_DIR = Path(__file__).resolve().parent.parent
OVERRIDES_PATH = ROOT_DIR / "pipeline" / "overrides.json"
RAW_DUMP_DIR = ROOT_DIR / "pipeline" / "raw_cn_dump"


def parse_tencent_js(raw_text: str) -> Any:
    """Extract JSON object/array from raw JSON or JS variable wrapper."""
    text = raw_text.strip()
    if text.startswith("{") or text.startswith("["):
        return json.loads(text)
    match = re.search(r"(\{.*\}|\[.*\])", text, flags=re.DOTALL)
    if not match:
        raise ValueError("Unable to locate JSON payload in Tencent JS response.")
    return json.loads(match.group(1))


def first_float(obj: dict[str, Any], candidate_keys: list[str], default: float = 0.0) -> float:
    """Try known Tencent key aliases and safely coerce to float."""
    lowered = {k.lower(): v for k, v in obj.items()}
    for key in candidate_keys:
        val = lowered.get(key.lower())
        if val is not None and val != "":
            try:
                return float(str(val).replace("%", "").strip())
            except ValueError:
                continue
    return default


def unscale_cn_stat(val: float, divisor: float = 10000.0) -> float:
    """Tencent CN lrlib stores core stats as fixed-point integers scaled by 10,000."""
    return round(val / divisor, 4)


def extract_hero_stats(
    payload: dict[str, Any],
    existing_champ: dict[str, Any] | None = None,
) -> dict[str, Any]:
    hero_obj = payload.get("hero", payload)
    if not isinstance(hero_obj, dict):
        hero_obj = payload

    stat_bag: dict[str, Any] = {**hero_obj}
    for nested_key in ("stats", "attribute", "heroStats", "baseStats"):
        nested = hero_obj.get(nested_key)
        if isinstance(nested, dict):
            stat_bag.update(nested)

    # Core stats are scaled by 10,000 in Tencent CN hero/{id}.js
    hp_base = unscale_cn_stat(first_float(stat_bag, ["hp", "baseHp"]))
    hp_lvl = unscale_cn_stat(first_float(stat_bag, ["hpperlevel", "hpGrowth"]))

    mp_base = unscale_cn_stat(first_float(stat_bag, ["mp", "baseMp"]))
    mp_lvl = unscale_cn_stat(first_float(stat_bag, ["mpperlevel", "mpGrowth"]))

    # IMPORTANT: Never match "damage" — in Tencent CN JSON, "damage" (1-3) is the UI difficulty bar.
    ad_base = unscale_cn_stat(first_float(stat_bag, ["attack", "attackdamage", "baseAd"]))
    ad_lvl = unscale_cn_stat(
        first_float(stat_bag, ["attackperlevel", "attackdamageperlevel", "adGrowth"])
    )

    armor_base = unscale_cn_stat(first_float(stat_bag, ["armor", "baseArmor"]))
    armor_lvl = unscale_cn_stat(first_float(stat_bag, ["armorperlevel", "armorGrowth"]))

    mr_base = unscale_cn_stat(first_float(stat_bag, ["spellblock", "mr", "magicResist"]))
    mr_lvl = unscale_cn_stat(
        first_float(stat_bag, ["spellblockperlevel", "mrGrowth", "magicResistPerLevel"])
    )

    # Patch 7.3 CN encoding:
    # attackspeed: "2200" -> 22.0% Base Bonus AS (2200 / 100)
    # attackspeedperlevel: "210" -> 2.1% AS per level (210 / 100)
    as_bonus_pct = unscale_cn_stat(first_float(stat_bag, ["attackspeed"]), divisor=100.0)
    as_lvl_pct = unscale_cn_stat(
        first_float(stat_bag, ["attackspeedperlevel"]), divisor=100.0
    )

    # Preserve verified base AS & ratio from overrides if Tencent omits base attack delay
    existing_as = (existing_champ or {}).get("stats", {}).get("attackSpeed", {})
    as_base = float(existing_as.get("base", 0.658))
    as_ratio = float(existing_as.get("ratio", as_base))

    raw_range = first_float(stat_bag, ["attackrange", "range"], default=175.0)
    attack_range = unscale_cn_stat(raw_range) if raw_range > 10000 else raw_range
    is_ranged = (
        bool(existing_champ["isRanged"])
        if existing_champ and "isRanged" in existing_champ
        else attack_range >= 300
    )

    return {
        "cnHeroId": str(hero_obj.get("heroId", "")),
        "cnName": hero_obj.get("name", ""),
        "cnTitle": hero_obj.get("title", ""),
        "isRanged": is_ranged,
        "attackRange": attack_range,
        "stats": {
            "hp": {"base": hp_base, "perLevel": hp_lvl},
            "mana": {"base": mp_base, "perLevel": mp_lvl},
            "ad": {"base": ad_base, "perLevel": ad_lvl},
            "armor": {"base": armor_base, "perLevel": armor_lvl},
            "mr": {"base": mr_base, "perLevel": mr_lvl},
            "attackSpeed": {
                "base": as_base,
                "ratio": as_ratio,
                "baseBonusPct": as_bonus_pct,
                "perLevelPct": as_lvl_pct,
            },
        },
        "detectedKeys": sorted(list(stat_bag.keys())),
    }


def fetch_and_merge(hero_ids: list[str], apply_to_overrides: bool) -> None:
    RAW_DUMP_DIR.mkdir(parents=True, exist_ok=True)
    headers = {
        "User-Agent": "WildRiftDataEngine/1.0",
        "Referer": "https://lolm.qq.com/",
    }

    overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
    by_cn_id = {str(c.get("cnHeroId", "")): c for c in overrides["champions"]}

    with httpx.Client(headers=headers, follow_redirects=True, timeout=15.0) as client:
        for hid in hero_ids:
            url = HERO_DETAIL_URL.format(hero_id=hid)
            print(f"[FETCH] {url}")
            resp = client.get(url)
            resp.raise_for_status()
            payload = parse_tencent_js(resp.text)

            dump_file = RAW_DUMP_DIR / f"hero_{hid}.json"
            dump_file.write_text(
                json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
            )

            extracted = extract_hero_stats(payload, existing_champ=by_cn_id.get(hid))
            s = extracted["stats"]
            print(
                f"[STATS] {extracted['cnName']} ({hid}) -> "
                f"HP: {s['hp']}, Mana: {s['mana']}, AD: {s['ad']}, "
                f"Armor: {s['armor']}, MR: {s['mr']}, AS: {s['attackSpeed']}"
            )

            if s["hp"]["base"] <= 0 or s["ad"]["base"] <= 0:
                print(
                    f"[WARN]  Invalid base stats for {hid}! Inspect {dump_file} "
                    f"(keys: {extracted['detectedKeys'][:25]})"
                )
                continue

            if apply_to_overrides:
                if hid in by_cn_id:
                    by_cn_id[hid]["stats"] = s
                    by_cn_id[hid]["isRanged"] = extracted["isRanged"]
                    print(f"[MERGE] Updated {by_cn_id[hid]['name']} ({hid})")
                else:
                    slug = (
                        re.sub(r"[^a-z0-9]+", "_", extracted["cnName"].lower()).strip("_")
                        or f"hero_{hid}"
                    )
                    overrides["champions"].append(
                        {
                            "id": slug,
                            "cnHeroId": hid,
                            "name": extracted["cnName"] or f"Hero {hid}",
                            "isRanged": extracted["isRanged"],
                            "stats": s,
                            "abilities": [],
                        }
                    )
                    print(f"[MERGE] Added {slug} ({hid}) to overrides.json")

    if apply_to_overrides:
        OVERRIDES_PATH.write_text(
            json.dumps(overrides, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        print(f"[OK] Saved merged stats to {OVERRIDES_PATH}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract CN Wild Rift hero base stats.")
    parser.add_argument(
        "hero_ids",
        nargs="*",
        help="Tencent heroIds (e.g., 10101 for Jayce, 10058 for Volibear)",
    )
    parser.add_argument(
        "--sync-existing",
        action="store_true",
        help="Sync all champions already present in pipeline/overrides.json",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Write extracted stats directly into pipeline/overrides.json",
    )
    args = parser.parse_args()

    target_ids = list(args.hero_ids)
    if args.sync_existing:
        overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
        for c in overrides["champions"]:
            cid = str(c.get("cnHeroId", "")).strip()
            if cid and cid not in target_ids:
                target_ids.append(cid)

    if not target_ids:
        parser.error("Provide at least one hero_id or pass --sync-existing.")

    fetch_and_merge(target_ids, apply_to_overrides=args.apply)


if __name__ == "__main__":
    main()
