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

# Official Riot 7-Class / 13-Subclass taxonomy strictly scoped to the 143 playable Wild Rift champions.
WILD_RIFT_TAXONOMY: dict[str, dict[str, Any]] = {
    "taliyah": {"championClass": "Mage", "subclass": "Battlemage"},
    # Fighter — Juggernaut (11)
    "aatrox": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "darius": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "drmundo": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "garen": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "mordekaiser": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "nasus": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "sett": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "shyvana": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "skarner": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "urgot": {"championClass": "Fighter", "subclass": "Juggernaut"},
    "volibear": {"championClass": "Fighter", "subclass": "Juggernaut"},
    # Fighter — Diver (15 + Rek'Sai upcoming Dec 4, 2026)
    "ambessa": {"championClass": "Fighter", "subclass": "Diver"},
    "camille": {"championClass": "Fighter", "subclass": "Diver"},
    "diana": {"championClass": "Fighter", "subclass": "Diver"},
    "hecarim": {"championClass": "Fighter", "subclass": "Diver"},
    "irelia": {"championClass": "Fighter", "subclass": "Diver"},
    "jarvaniv": {"championClass": "Fighter", "subclass": "Diver"},
    "leesin": {"championClass": "Fighter", "subclass": "Diver"},
    "olaf": {"championClass": "Fighter", "subclass": "Diver"},
    "pantheon": {"championClass": "Fighter", "subclass": "Diver"},
    "reksai": {"championClass": "Fighter", "subclass": "Diver", "upcoming": True},
    "rengar": {"championClass": "Fighter", "subclass": "Diver"},
    "renekton": {"championClass": "Fighter", "subclass": "Diver"},
    "vi": {"championClass": "Fighter", "subclass": "Diver"},
    "warwick": {"championClass": "Fighter", "subclass": "Diver"},
    "wukong": {"championClass": "Fighter", "subclass": "Diver"},
    "xinzhao": {"championClass": "Fighter", "subclass": "Diver"},
    # Slayer — Skirmisher (12)
    "fiora": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "gwen": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "jax": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "kayn": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "kaynshadow": {"championClass": "Slayer", "subclass": "Assassin"},
    "kaynrhaast": {"championClass": "Fighter", "subclass": "Diver"},
    "lillia": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "masteryi": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "nilah": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "riven": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "tryndamere": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "viego": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "yasuo": {"championClass": "Slayer", "subclass": "Skirmisher"},
    "yone": {"championClass": "Slayer", "subclass": "Skirmisher"},
    # Slayer — Assassin (12)
    "akali": {"championClass": "Slayer", "subclass": "Assassin"},
    "akshan": {"championClass": "Slayer", "subclass": "Assassin"},
    "ekko": {"championClass": "Slayer", "subclass": "Assassin"},
    "evelynn": {"championClass": "Slayer", "subclass": "Assassin"},
    "fizz": {"championClass": "Slayer", "subclass": "Assassin"},
    "kassadin": {"championClass": "Slayer", "subclass": "Assassin"},
    "katarina": {"championClass": "Slayer", "subclass": "Assassin"},
    "khazix": {"championClass": "Slayer", "subclass": "Assassin"},
    "nocturne": {"championClass": "Slayer", "subclass": "Assassin"},
    "pyke": {"championClass": "Slayer", "subclass": "Assassin"},
    "talon": {"championClass": "Slayer", "subclass": "Assassin"},
    "zed": {"championClass": "Slayer", "subclass": "Assassin"},
    # Tank — Vanguard (12)
    "alistar": {"championClass": "Tank", "subclass": "Vanguard"},
    "amumu": {"championClass": "Tank", "subclass": "Vanguard"},
    "gragas": {"championClass": "Tank", "subclass": "Vanguard"},
    "leona": {"championClass": "Tank", "subclass": "Vanguard"},
    "malphite": {"championClass": "Tank", "subclass": "Vanguard"},
    "maokai": {"championClass": "Tank", "subclass": "Vanguard"},
    "nautilus": {"championClass": "Tank", "subclass": "Vanguard"},
    "nunu": {"championClass": "Tank", "subclass": "Vanguard"},
    "ornn": {"championClass": "Tank", "subclass": "Vanguard"},
    "rammus": {"championClass": "Tank", "subclass": "Vanguard"},
    "rell": {"championClass": "Tank", "subclass": "Vanguard"},
    "sion": {"championClass": "Tank", "subclass": "Vanguard"},
    # Tank — Warden (5)
    "braum": {"championClass": "Tank", "subclass": "Warden"},
    "galio": {"championClass": "Tank", "subclass": "Warden"},
    "ksante": {"championClass": "Tank", "subclass": "Warden"},
    "poppy": {"championClass": "Tank", "subclass": "Warden"},
    "shen": {"championClass": "Tank", "subclass": "Warden"},
    # Mage — Burst (16)
    "ahri": {"championClass": "Mage", "subclass": "Burst"},
    "annie": {"championClass": "Mage", "subclass": "Burst"},
    "aurora": {"championClass": "Mage", "subclass": "Burst"},
    "brand": {"championClass": "Mage", "subclass": "Burst"},
    "karma": {"championClass": "Mage", "subclass": "Burst"},
    "lissandra": {"championClass": "Mage", "subclass": "Burst"},
    "lux": {"championClass": "Mage", "subclass": "Burst"},
    "norra": {"championClass": "Mage", "subclass": "Burst"},
    "orianna": {"championClass": "Mage", "subclass": "Burst"},
    "seraphine": {"championClass": "Mage", "subclass": "Burst"},
    "sylas": {"championClass": "Mage", "subclass": "Burst"},
    "syndra": {"championClass": "Mage", "subclass": "Burst"},
    "twistedfate": {"championClass": "Mage", "subclass": "Burst"},
    "veigar": {"championClass": "Mage", "subclass": "Burst"},
    "vex": {"championClass": "Mage", "subclass": "Burst"},
    "zoe": {"championClass": "Mage", "subclass": "Burst"},
    # Mage — Battlemage (7)
    "aurelionsol": {"championClass": "Mage", "subclass": "Battlemage"},
    "morgana": {"championClass": "Mage", "subclass": "Battlemage"},
    "rumble": {"championClass": "Mage", "subclass": "Battlemage"},
    "ryze": {"championClass": "Mage", "subclass": "Battlemage"},
    "swain": {"championClass": "Mage", "subclass": "Battlemage"},
    "viktor": {"championClass": "Mage", "subclass": "Battlemage"},
    "vladimir": {"championClass": "Mage", "subclass": "Battlemage"},
    # Mage — Artillery (4) + Jayce (Fighter — Artillery)
    "hwei": {"championClass": "Mage", "subclass": "Artillery"},
    "jayce": {"championClass": "Fighter", "subclass": "Artillery"},
    "mel": {"championClass": "Mage", "subclass": "Artillery"},
    "velkoz": {"championClass": "Mage", "subclass": "Artillery"},
    "ziggs": {"championClass": "Mage", "subclass": "Artillery"},
    # Controller — Enchanter (8)
    "janna": {"championClass": "Controller", "subclass": "Enchanter"},
    "lulu": {"championClass": "Controller", "subclass": "Enchanter"},
    "milio": {"championClass": "Controller", "subclass": "Enchanter"},
    "nami": {"championClass": "Controller", "subclass": "Enchanter"},
    "senna": {"championClass": "Controller", "subclass": "Enchanter"},
    "sona": {"championClass": "Controller", "subclass": "Enchanter"},
    "soraka": {"championClass": "Controller", "subclass": "Enchanter"},
    "yuumi": {"championClass": "Controller", "subclass": "Enchanter"},
    # Controller — Catcher (5)
    "bard": {"championClass": "Controller", "subclass": "Catcher"},
    "blitzcrank": {"championClass": "Controller", "subclass": "Catcher"},
    "rakan": {"championClass": "Controller", "subclass": "Catcher"},
    "thresh": {"championClass": "Controller", "subclass": "Catcher"},
    "zyra": {"championClass": "Controller", "subclass": "Catcher"},
    # Marksman — Marksman (23)
    "ashe": {"championClass": "Marksman", "subclass": "Marksman"},
    "caitlyn": {"championClass": "Marksman", "subclass": "Marksman"},
    "corki": {"championClass": "Marksman", "subclass": "Marksman"},
    "draven": {"championClass": "Marksman", "subclass": "Marksman"},
    "ezreal": {"championClass": "Marksman", "subclass": "Marksman"},
    "jhin": {"championClass": "Marksman", "subclass": "Marksman"},
    "jinx": {"championClass": "Marksman", "subclass": "Marksman"},
    "kaisa": {"championClass": "Marksman", "subclass": "Marksman"},
    "kalista": {"championClass": "Marksman", "subclass": "Marksman"},
    "kindred": {"championClass": "Marksman", "subclass": "Marksman"},
    "kogmaw": {"championClass": "Marksman", "subclass": "Marksman"},
    "lucian": {"championClass": "Marksman", "subclass": "Marksman"},
    "missfortune": {"championClass": "Marksman", "subclass": "Marksman"},
    "samira": {"championClass": "Marksman", "subclass": "Marksman"},
    "sivir": {"championClass": "Marksman", "subclass": "Marksman"},
    "smolder": {"championClass": "Marksman", "subclass": "Marksman"},
    "tristana": {"championClass": "Marksman", "subclass": "Marksman"},
    "twitch": {"championClass": "Marksman", "subclass": "Marksman"},
    "varus": {"championClass": "Marksman", "subclass": "Marksman"},
    "vayne": {"championClass": "Marksman", "subclass": "Marksman"},
    "xayah": {"championClass": "Marksman", "subclass": "Marksman"},
    "yunara": {"championClass": "Marksman", "subclass": "Marksman"},
    "zeri": {"championClass": "Marksman", "subclass": "Marksman"},
    # Specialist — Specialist (11)
    "chogath": {"championClass": "Specialist", "subclass": "Specialist"},
    "fiddlesticks": {"championClass": "Specialist", "subclass": "Specialist"},
    "gnar": {"championClass": "Specialist", "subclass": "Specialist"},
    "graves": {"championClass": "Specialist", "subclass": "Specialist"},
    "heimerdinger": {"championClass": "Specialist", "subclass": "Specialist"},
    "kayle": {"championClass": "Specialist", "subclass": "Specialist"},
    "kennen": {"championClass": "Specialist", "subclass": "Specialist"},
    "nidalee": {"championClass": "Specialist", "subclass": "Specialist"},
    "singed": {"championClass": "Specialist", "subclass": "Specialist"},
    "teemo": {"championClass": "Specialist", "subclass": "Specialist"},
    "zilean": {"championClass": "Specialist", "subclass": "Specialist"},
}

TAXONOMY_ALIASES: dict[str, str] = {
    "nunuwillump": "nunu",
    "monkeyking": "wukong",
}


def lookup_taxonomy(champ_id: str) -> dict[str, Any] | None:
    compact = champ_id.lower().replace("_", "")
    compact = TAXONOMY_ALIASES.get(compact, compact)
    return WILD_RIFT_TAXONOMY.get(compact)


def derive_archetype(
    champion_class: str,
    subclass: str,
    damage_profile: dict[str, float] | None,
    existing_archetype: str | None = None,
) -> str:
    if existing_archetype and existing_archetype != "Hybrid":
        return existing_archetype
    magic_share = float((damage_profile or {}).get("magic", 0.0))
    if subclass == "Enchanter":
        return "Enchanter"
    if champion_class == "Tank" or subclass in ("Vanguard", "Warden"):
        return "VanguardTank"
    if subclass == "Catcher":
        return "VanguardTank"
    if champion_class == "Marksman" or subclass == "Marksman":
        return "CritMarksman"
    if subclass == "Assassin":
        return "APMage" if magic_share >= 0.6 else "ADAssassin"
    if subclass in ("Juggernaut", "Diver", "Skirmisher"):
        return "APBruiser" if magic_share >= 0.6 else "ADFighter"
    if champion_class == "Fighter":
        return "APBruiser" if magic_share >= 0.6 else "ADFighter"
    if champion_class == "Mage":
        return "APBruiser" if subclass == "Battlemage" and magic_share >= 0.6 else "APMage"
    return "APMage" if magic_share >= 0.6 else "ADFighter"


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
    taxonomy = lookup_taxonomy(champ_id) or {}
    champion_class = (
        existing_override.get("championClass")
        if existing_override and existing_override.get("championClass")
        else taxonomy.get("championClass")
    )
    subclass = (
        existing_override.get("subclass")
        if existing_override and existing_override.get("subclass")
        else taxonomy.get("subclass")
    )
    is_upcoming = bool(
        (existing_override and existing_override.get("upcoming"))
        or taxonomy.get("upcoming")
    )
    damage_profile = (
        existing_override.get("damageProfile") if existing_override else None
    )
    derived_archetype = (
        derive_archetype(
            champion_class,
            subclass,
            damage_profile,
            existing_override.get("archetype") if existing_override else None,
        )
        if champion_class and subclass
        else (existing_override.get("archetype") if existing_override else None)
    )

    raw_skills = extract_raw_skills(detail_payload)
    passive_skill = next(
        (
            sk
            for sk in raw_skills
            if str(sk.get("spellKey", "")).strip().lower() in ("p", "passive")
        ),
        raw_skills[0] if raw_skills else None,
    )
    cn_passive_icon = (
        str(passive_skill.get("icon", "")).strip() if passive_skill else ""
    )
    passive_data: dict[str, Any] = {
        "id": f"{champ_id}_passive",
        "name": (
            str(passive_skill.get("name", "")).strip() if passive_skill else ""
        )
        or "Innate Passive",
        "icon": cn_passive_icon,
        "description": (
            str(passive_skill.get("description", "")).strip() if passive_skill else ""
        ),
    }
    override_passive = existing_override.get("passive") if existing_override else None
    if isinstance(override_passive, dict):
        merged_passive = {**passive_data, **override_passive}
        for key in ("name", "description", "scalingSummary", "mechanics"):
            if key in override_passive:
                merged_passive[key] = override_passive[key]
        if not override_passive.get("icon") and cn_passive_icon:
            merged_passive["icon"] = cn_passive_icon
        if not merged_passive.get("id"):
            merged_passive["id"] = f"{champ_id}_passive"
        passive_data = merged_passive

    cjk_re = re.compile(r"[\u4e00-\u9fff]")
    p_name = str(passive_data.get("name", "")).strip()
    p_desc = str(passive_data.get("description", "")).strip()
    if not p_name or cjk_re.search(p_name):
        passive_data["name"] = f"{english_name} — Innate Passive"
    if not p_desc or cjk_re.search(p_desc):
        passive_data["description"] = (
            "Innate champion passive (base stats and scaling curves synced from Patch 7.3g; full English tooltip pending calibration)."
        )
    if passive_data.get("scalingSummary") and cjk_re.search(
        str(passive_data["scalingSummary"])
    ):
        passive_data.pop("scalingSummary", None)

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
        **({"championClass": champion_class} if champion_class else {}),
        **({"subclass": subclass} if subclass else {}),
        **({"upcoming": True} if is_upcoming else {}),
        **({"archetype": derived_archetype} if derived_archetype else {}),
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
        **({"passive": passive_data} if passive_data else {}),
        **(
            {"kitPassive": existing_override["kitPassive"]}
            if existing_override and existing_override.get("kitPassive")
            else {}
        ),
        "abilities": (existing_override or {}).get("abilities", []),
        "rawSkills": raw_skills,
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
    overrides_by_cn: dict[str, list[dict[str, Any]]] = {}
    for c in overrides.get("champions", []):
        cn_id = str(c.get("cnHeroId", ""))
        if cn_id:
            overrides_by_cn.setdefault(cn_id, []).append(c)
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
            priority = [hid for hid in overrides_by_cn if hid in hero_list_map]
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
        matched_overrides: list[dict[str, Any] | None] = list(
            overrides_by_cn.get(hid, [])
        )
        if not matched_overrides:
            fallback_override = override_by_id.get(slug_id) or override_by_id_compact.get(
                slug_id.replace("_", "")
            )
            matched_overrides = [fallback_override]
        for existing_override in matched_overrides:
            effective_id = (
                str(existing_override["id"])
                if existing_override and existing_override.get("id")
                else slug_id
            )
            if lookup_taxonomy(effective_id) is None:
                print(
                    f"[SKIP] Ignoring non-Wild-Rift / PC-only champion: {effective_id} ({hid})"
                )
                continue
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
    # Fill non-hand-calibrated kits from the cached CN 7.3 tooltips (never overwrites overrides).
    from parse_cn_abilities import TARGETS, apply as apply_cn_abilities
    apply_cn_abilities(TARGETS[:1])
    # Global 7.3 in-game verified values (Measured) win over CN and hand kits.
    from apply_global_verified import TARGETS as GLOBAL_TARGETS, apply as apply_global_verified
    apply_global_verified(GLOBAL_TARGETS[:1])


if __name__ == "__main__":
    main()
