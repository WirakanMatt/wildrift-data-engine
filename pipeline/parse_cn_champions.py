from __future__ import annotations

import argparse
import asyncio
import json
import re
from pathlib import Path
from typing import Any

import httpx

from cn_utils import (
    TENCENT_HEADERS,
    first_float,
    parse_tencent_js,
    slugify,
    strip_html,
    unscale_cn_stat,
)

HERO_LIST_URL = (
    "https://game.gtimg.cn/images/lgamem/act/lrlib/js/heroList/hero_list.js"
)
HERO_DETAIL_URL = (
    "https://game.gtimg.cn/images/lgamem/act/lrlib/js/hero/{hero_id}.js"
)

ROOT_DIR = Path(__file__).resolve().parent.parent
OVERRIDES_PATH = ROOT_DIR / "pipeline" / "overrides.json"
RAW_HERO_DIR = ROOT_DIR / "pipeline" / "raw_cn_dump" / "heroes"
GENERATED_DIR = ROOT_DIR / "pipeline" / "generated"


def extract_growth_curve(stat_bag: dict[str, Any]) -> list[float]:
    curve: list[float] = []
    for lvl in range(1, 16):
        val = first_float(stat_bag, [f"growthfix{lvl}"], default=-1.0)
        if val >= 0:
            curve.append(val)
    return curve


def extract_raw_skills(payload: dict[str, Any]) -> list[dict[str, Any]]:
    raw_skills = (
        payload.get("spells")
        or payload.get("skills")
        or payload.get("hero", {}).get("spells")
        or []
    )
    if isinstance(raw_skills, dict):
        raw_skills = list(raw_skills.values())

    parsed: list[dict[str, Any]] = []
    if not isinstance(raw_skills, list):
        return parsed

    for sk in raw_skills:
        if not isinstance(sk, dict):
            continue
        parsed.append(
            {
                "spellKey": str(sk.get("spellKey", sk.get("key", sk.get("slot", "")))),
                "name": str(sk.get("name", "")),
                "description": strip_html(
                    str(sk.get("description", sk.get("dynamicDescription", "")))
                ),
                "cooldown": sk.get("cooldown", sk.get("cd", "")),
                "cost": sk.get("cost", ""),
                "range": sk.get("range", ""),
                "icon": sk.get("abilityIconPath", sk.get("icon", "")),
            }
        )
    return parsed


SPECIAL_POSTER_NAMES: dict[str, str] = {
    "MonkeyKing": "Wukong",
    "Chogath": "Cho'Gath",
    "Kaisa": "Kai'Sa",
    "Khazix": "Kha'Zix",
    "KSante": "K'Sante",
    "Velkoz": "Vel'Koz",
    "Belveth": "Bel'Veth",
    "KogMaw": "Kog'Maw",
    "RekSai": "Rek'Sai",
    "Nunu": "Nunu & Willump",
    "DrMundo": "Dr. Mundo",
    "JarvanIV": "Jarvan IV",
    "XinZhao": "Xin Zhao",
    "LeeSin": "Lee Sin",
    "MasterYi": "Master Yi",
    "MissFortune": "Miss Fortune",
    "TahmKench": "Tahm Kench",
    "TwistedFate": "Twisted Fate",
    "AurelionSol": "Aurelion Sol",
    "Renata": "Renata Glasc",
    "Twistedfate": "Twisted Fate",
    "Aurelionsol": "Aurelion Sol",
    "Leesin": "Lee Sin",
    "Masteryi": "Master Yi",
    "Missfortune": "Miss Fortune",
    "Xinzhao": "Xin Zhao",
    "Drmundo": "Dr. Mundo",
    "Jarvaniv": "Jarvan IV",
    "Reksai": "Rek'Sai",
    "Tahmkench": "Tahm Kench",
}


def english_name_from_poster(poster_url: str, fallback: str) -> str:
    if not poster_url:
        return fallback
    stem = Path(poster_url.split("?")[0]).stem
    raw_token = re.sub(r"_\d+$", "", stem).strip()
    if not raw_token or not re.search(r"[A-Za-z]", raw_token):
        return fallback
    if raw_token in SPECIAL_POSTER_NAMES:
        return SPECIAL_POSTER_NAMES[raw_token]
    spaced = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", raw_token)
    return spaced.strip()


def normalize_champion(
    hero_id: str,
    list_meta: dict[str, Any],
    detail_payload: dict[str, Any],
    existing_override: dict[str, Any] | None,
) -> dict[str, Any]:
    hero_obj = detail_payload.get("hero", detail_payload)
    if not isinstance(hero_obj, dict):
        hero_obj = detail_payload

    stat_bag: dict[str, Any] = {**list_meta, **hero_obj}
    for nested_key in ("stats", "attribute", "heroStats", "baseStats"):
        nested = hero_obj.get(nested_key)
        if isinstance(nested, dict):
            stat_bag.update(nested)

    hp_base = unscale_cn_stat(first_float(stat_bag, ["hp", "baseHp"]))
    hp_lvl = unscale_cn_stat(first_float(stat_bag, ["hpperlevel", "hpGrowth"]))
    mp_base = unscale_cn_stat(first_float(stat_bag, ["mp", "baseMp"]))
    mp_lvl = unscale_cn_stat(first_float(stat_bag, ["mpperlevel", "mpGrowth"]))
    ad_base = unscale_cn_stat(first_float(stat_bag, ["attack", "attackdamage"]))
    ad_lvl = unscale_cn_stat(
        first_float(stat_bag, ["attackperlevel", "attackdamageperlevel"])
    )
    armor_base = unscale_cn_stat(first_float(stat_bag, ["armor"]))
    armor_lvl = unscale_cn_stat(first_float(stat_bag, ["armorperlevel"]))
    mr_base = unscale_cn_stat(first_float(stat_bag, ["spellblock", "mr"]))
    mr_lvl = unscale_cn_stat(first_float(stat_bag, ["spellblockperlevel"]))
    move_speed = first_float(stat_bag, ["movespeed"], default=345.0)
    if move_speed > 10000:
        move_speed = unscale_cn_stat(move_speed)

    as_bonus_pct = unscale_cn_stat(first_float(stat_bag, ["attackspeed"]), divisor=100.0)
    as_lvl_pct = unscale_cn_stat(
        first_float(stat_bag, ["attackspeedperlevel"]), divisor=100.0
    )

    existing_as = (existing_override or {}).get("stats", {}).get("attackSpeed", {})
    as_base = float(existing_as.get("base", 0.658))
    as_ratio = float(existing_as.get("ratio", as_base))

    raw_range = first_float(stat_bag, ["attackrange", "range"], default=175.0)
    attack_range = unscale_cn_stat(raw_range) if raw_range > 10000 else raw_range

    roles = list_meta.get("roles", hero_obj.get("roles", []))
    is_ranged_guess = attack_range >= 300 or any(
        str(r).lower() in ("marksman", "mage", "support") for r in roles
    )
    is_ranged = (
        bool(existing_override["isRanged"])
        if existing_override and "isRanged" in existing_override
        else (
            existing_override.get("rangeType") == "ranged"
            if existing_override and "rangeType" in existing_override
            else is_ranged_guess
        )
    )

    alias = str(list_meta.get("alias", hero_obj.get("alias", ""))).strip()
    cn_name = str(hero_obj.get("name", list_meta.get("name", f"Hero {hero_id}"))).strip()
    cn_title = str(hero_obj.get("title", list_meta.get("title", ""))).strip()
    poster = str(hero_obj.get("poster", list_meta.get("poster", ""))).strip()
    poster_en = english_name_from_poster(poster, alias or f"{cn_name} ({hero_id})")

    english_name = (
        str(existing_override["name"])
        if existing_override and existing_override.get("name")
        else poster_en
    )
    champ_id = (
        str(existing_override["id"])
        if existing_override and existing_override.get("id")
        else slugify(poster_en, fallback=f"hero_{hero_id}")
    )

    return {
        "id": champ_id,
        "cnHeroId": hero_id,
        "name": english_name,
        "cnName": cn_name,
        "cnTitle": cn_title,
        "alias": alias,
        "isRanged": is_ranged,
        "moveSpeed": move_speed,
        "avatar": list_meta.get("avatar", hero_obj.get("avatar", "")),
        "roles": roles,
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
        "growthCurve": extract_growth_curve(stat_bag),
        **(
            {"englishVerified": bool(existing_override["englishVerified"])}
            if existing_override and "englishVerified" in existing_override
            else {}
        ),
        **(
            {"role": existing_override["role"]}
            if existing_override and existing_override.get("role")
            else {}
        ),
        **(
            {"archetype": existing_override["archetype"]}
            if existing_override and existing_override.get("archetype")
            else {}
        ),
        **(
            {"damageProfile": existing_override["damageProfile"]}
            if existing_override and existing_override.get("damageProfile")
            else {}
        ),
        **(
            {"rangeType": existing_override["rangeType"]}
            if existing_override and existing_override.get("rangeType")
            else {}
        ),
        **(
            {"passive": existing_override["passive"]}
            if existing_override and existing_override.get("passive")
            else {}
        ),
        **(
            {"kitPassive": existing_override["kitPassive"]}
            if existing_override and existing_override.get("kitPassive")
            else {}
        ),
        "abilities": (existing_override or {}).get("abilities", []),
        "rawSkills": extract_raw_skills(detail_payload),
        "cnVerified": True,
    }


async def fetch_single_hero(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    hero_id: str,
    use_cache: bool,
) -> tuple[str, dict[str, Any] | None]:
    dump_path = RAW_HERO_DIR / f"hero_{hero_id}.json"
    if use_cache and dump_path.exists():
        return hero_id, json.loads(dump_path.read_text(encoding="utf-8"))

    async with sem:
        try:
            resp = await client.get(
                HERO_DETAIL_URL.format(hero_id=hero_id), timeout=15.0
            )
            resp.raise_for_status()
            payload = parse_tencent_js(resp.text)
            dump_path.write_text(
                json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
            )
            return hero_id, payload
        except Exception as exc:
            print(f"[WARN] Failed hero {hero_id}: {exc}")
            return hero_id, None


async def run_parser(limit: int | None, use_cache: bool) -> None:
    RAW_HERO_DIR.mkdir(parents=True, exist_ok=True)
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)

    overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
    override_by_cn = {
        str(c.get("cnHeroId", "")): c for c in overrides.get("champions", [])
    }
    override_by_id = {
        str(c.get("id", "")): c for c in overrides.get("champions", []) if c.get("id")
    }
    override_by_id_compact = {
        str(c.get("id", "")).replace("_", ""): c
        for c in overrides.get("champions", [])
        if c.get("id")
    }

    async with httpx.AsyncClient(
        headers=TENCENT_HEADERS, follow_redirects=True
    ) as client:
        list_resp = await client.get(HERO_LIST_URL, timeout=15.0)
        list_resp.raise_for_status()
        parsed_list = parse_tencent_js(list_resp.text)
        raw_map = (
            parsed_list.get("heroList", parsed_list)
            if isinstance(parsed_list, dict)
            else parsed_list
        )

        hero_list_map: dict[str, dict[str, Any]] = {}
        if isinstance(raw_map, dict):
            hero_list_map = {str(k): v for k, v in raw_map.items() if isinstance(v, dict)}
        elif isinstance(raw_map, list):
            for entry in raw_map:
                if isinstance(entry, dict) and "heroId" in entry:
                    hero_list_map[str(entry["heroId"])] = entry

        hero_ids = sorted(hero_list_map.keys())
        if limit is not None:
            # Always include override champions first when using --limit
            priority = [hid for hid in override_by_cn if hid in hero_list_map]
            remaining = [hid for hid in hero_ids if hid not in priority]
            hero_ids = (priority + remaining)[:limit]

        print(f"[INFO] Fetching {len(hero_ids)} / {len(hero_list_map)} CN champions...")
        sem = asyncio.Semaphore(10)
        results = await asyncio.gather(
            *(fetch_single_hero(client, sem, hid, use_cache) for hid in hero_ids)
        )

    champions: list[dict[str, Any]] = []
    for hid, payload in results:
        if not payload:
            continue
        list_meta = hero_list_map.get(hid, {})
        hero_obj = payload.get("hero", payload)
        if not isinstance(hero_obj, dict):
            hero_obj = payload
        poster = str(hero_obj.get("poster", list_meta.get("poster", ""))).strip()
        alias = str(list_meta.get("alias", hero_obj.get("alias", ""))).strip()
        cn_name = str(hero_obj.get("name", list_meta.get("name", f"Hero {hid}"))).strip()
        poster_en = english_name_from_poster(poster, alias or f"{cn_name} ({hid})")
        slug_id = slugify(poster_en, fallback="")
        existing_override = (
            override_by_cn.get(hid)
            or override_by_id.get(slug_id)
            or override_by_id_compact.get(slug_id.replace("_", ""))
        )
        champions.append(
            normalize_champion(
                hid,
                list_meta,
                payload,
                existing_override,
            )
        )

    # Sort so hand-calibrated champions (with abilities) appear first, then alphabetically
    champions.sort(key=lambda c: (0 if c["abilities"] else 1, c["name"].lower()))

    out_path = GENERATED_DIR / "champions_full.json"
    out_path.write_text(
        json.dumps(champions, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"[OK] Parsed {len(champions)} champions -> {out_path}")

    sample = next((c for c in champions if c["cnHeroId"] == "10101"), champions[0] if champions else None)
    if sample:
        print(
            f"[SAMPLE] {sample['name']} (alias={sample['alias']}, skills={len(sample['rawSkills'])}, "
            f"growthCurve={sample['growthCurve'][:5]}...{sample['growthCurve'][-2:] if len(sample['growthCurve']) >= 2 else []})"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Parse all Wild Rift CN champions.")
    parser.add_argument("--limit", type=int, default=None, help="Optional cap on heroes to fetch")
    parser.add_argument("--cache", action="store_true", help="Reuse cached raw hero dumps")
    args = parser.parse_args()
    asyncio.run(run_parser(limit=args.limit, use_cache=args.cache))


if __name__ == "__main__":
    main()
