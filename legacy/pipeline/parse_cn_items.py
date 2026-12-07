from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import httpx

from cn_en_dictionary import (
    CN_ITEM_TRANSLATIONS,
    ITEM_ENGLISH_DESCRIPTIONS,
    SUPPORT_AND_TANK_ITEM_OVERRIDES,
)
from cn_utils import (
    TENCENT_HEADERS,
    extract_stats_from_cn_text,
    first_float,
    parse_tencent_js,
    slugify,
    strip_html,
)

EQUIP_URL = "https://game.gtimg.cn/images/lgamem/act/lrlib/js/equip/equip.js"

ROOT_DIR = Path(__file__).resolve().parent.parent
OVERRIDES_PATH = ROOT_DIR / "pipeline" / "overrides.json"
RAW_DUMP_DIR = ROOT_DIR / "pipeline" / "raw_cn_dump"
GENERATED_DIR = ROOT_DIR / "pipeline" / "generated"

OVERRIDE_CATEGORY_MAP: dict[str, str] = {
    "youmuus_ghostblade": "Lethality",
    "eclipse": "AD / Fighter",
    "the_collector": "Crit / Marksman",
    "infinity_edge": "Crit / Marksman",
    "seryldas_grudge": "Lethality",
    "lord_dominiks_regards": "Crit / Marksman",
    "mortal_reminder": "Crit / Marksman",
    "black_cleaver": "AD / Fighter",
    "muramana": "AD / Fighter",
    "riftmaker": "AP / Mage",
    "boots_of_dynamism": "Boots",
    "armorcrusher_boots": "Boots",
    "chainlaced_crushers": "Boots",
    "armored_advance": "Boots",
    "gunmetal_greaves": "Boots",
    "immortal_treads": "Boots",
    "crimson_lucidity": "Boots",
    "spellslingers_shoes": "Boots",
    "ionian_boots": "Boots",
    "essence_reaver": "Crit / Marksman",
    "bloodthirster": "Crit / Marksman",
    "sundered_sky": "AD / Fighter",
    "divine_sunderer": "AD / Fighter",
    "serpents_fang": "Lethality",
    "edge_of_night": "Lethality",
    "duskblade_of_draktharr": "Lethality",
    "hullbreaker": "AD / Fighter",
    "guardian_angel": "AD / Fighter",
    "dusk_and_dawn": "AP / Mage",
    "amaranths_twinguard": "Tank / Survival",
    "rabadons_deathcap": "AP / Mage",
    "infinity_orb": "AP / Mage",
    "crown_of_the_shattered_queen_alt_banshee": "Tank / Survival",
    "mercurys_treads": "Boots",
    "boots_of_mana": "Boots",
    "plated_steelcaps": "Boots",
    "whispering_circlet": "Support",
    "diadem_of_songs": "Support",
    "echoes_of_helia": "Support",
    "harmonic_echo": "Support",
    "ardent_censer": "Support",
    "staff_of_flowing_waters": "Support",
    "imperial_mandate": "Support",
    "redemption": "Support",
    "locket_of_the_iron_solari": "Support",
    "zekes_convergence": "Support",
    "abyssal_mask": "Tank / Survival",
    "frozen_heart": "Tank / Survival",
    "iceborn_gauntlet": "Tank / Survival",
    "thornmail": "Tank / Survival",
    "randuins_omen": "Tank / Survival",
    "heartsteel": "Tank / Survival",
    "sunfire_aegis": "Tank / Survival",
    "hollow_radiance": "Tank / Survival",
    "unending_despair": "Tank / Survival",
    "liandrys_torment": "AP / Mage",
    "blackfire_torch": "AP / Mage",
    "malignance": "AP / Mage",
    "dawnshroud": "Tank / Survival",
    "gargoyle_stoneplate": "Tank / Survival",
    "warmogs_armor": "Tank / Survival",
    "quicksilver_enchant": "Boots",
    "stasis_enchant": "Boots",
    "protobelt_enchant": "Boots",
    "glorious_enchant": "Boots",
    "repulsor_enchant": "Boots",
    "magnetron_enchant": "Boots",
    "veil_enchant": "Boots",
    "dream_maker": "Support",
    "ravenous_hydra": "AD / Fighter",
    "stridebreaker": "AD / Fighter",
    "goredrinker": "AD / Fighter",
}


T2_BOOT_EQUIP_IDS: set[str] = {"2403", "2405", "2406", "2407", "2408", "2409", "2410"}
T3_BOOT_BY_T2_PARENT: dict[str, str] = {
    "2403": "gunmetal_greaves",
    "2405": "chainlaced_crushers",
    "2406": "armored_advance",
    "2407": "crimson_lucidity",
    "2408": "immortal_treads",
    "2409": "spellslingers_shoes",
    "2410": "armorcrusher_boots",
}


CN_ICON_FALLBACK_NAMES: dict[str, list[str]] = {
    "crown_of_the_shattered_queen_alt_banshee": ["自然之力", "女妖面纱"],
    "armorcrusher_boots": ["碎甲者之靴", "破甲之靴"],
    "chainlaced_crushers": ["带链碾碎者", "链带碾压者", "锁链碾压者"],
    "armored_advance": ["装甲战靴", "装甲先锋"],
    "gunmetal_greaves": ["炮铜胫甲", "枪械金属胫甲"],
    "immortal_treads": ["不朽战靴", "不朽胫甲", "不朽之靴"],
    "crimson_lucidity": ["猩红明朗", "猩红明朗之靴"],
    "spellslingers_shoes": ["灵能使之靴", "法术投掷者之鞋"],
}


def infer_override_category(ov: dict[str, Any]) -> str:
    if ov.get("category"):
        return str(ov["category"])
    if ov["id"] in OVERRIDE_CATEGORY_MAP:
        return OVERRIDE_CATEGORY_MAP[ov["id"]]
    if "boots" in ov.get("uniqueGroups", []):
        return "Boots"
    stats = ov.get("stats", {})
    if stats.get("ap", 0) > 0:
        return "AP / Mage"
    if stats.get("critChance", 0) > 0:
        return "Crit / Marksman"
    if stats.get("flatArmorPen", 0) > 0:
        return "Lethality"
    if stats.get("armor", 0) > 0 or stats.get("mr", 0) > 0:
        return "Tank / Survival"
    return "AD / Fighter"


def unscale_equip_flat(val: float) -> float:
    """Tencent equip.js scales flat stats (ad, magicAttack, hp, mp, armor, etc.) by 10,000."""
    if val <= 0:
        return 0.0
    if val >= 1000.0:
        return round(val / 10000.0, 4)
    return round(val, 4)


def normalize_decimal_rate(val: float) -> float:
    """Normalize percentage rates (critRate, armorPeneRate, ductRate, vamp) to 0.0-1.0."""
    if val <= 0:
        return 0.0
    if val <= 1.0:
        return round(val, 4)
    if val <= 100.0:
        return round(val / 100.0, 4)
    return round(val / 10000.0, 4)


def normalize_pct_points(val: float) -> float:
    """Normalize attackSpeed to percentage points (e.g. 35.0 for 35% AS)."""
    if val <= 0:
        return 0.0
    if val <= 1.0:
        return round(val * 100.0, 2)
    if val <= 200.0:
        return round(val, 2)
    return round(val / 100.0, 2)


VOID_PEN_IDS = {"void_staff", "cryptbloom", "bloodletters_curse"}
LAST_WHISPER_IDS = {
    "black_cleaver",
    "seryldas_grudge",
    "lord_dominiks_regards",
    "mortal_reminder",
    "terminus",
}
RANGED_ONLY_IDS = {"runaans_hurricane"}
IMMOLATE_IDS = {"sunfire_aegis", "hollow_radiance"}
PATCH_73G_DOT_AURA_IDS = {
    "liandrys_torment",
    "blackfire_torch",
    "malignance",
    "sunfire_aegis",
    "hollow_radiance",
    "unending_despair",
}

PATCH_73G_ITEM_DATA: dict[str, dict[str, Any]] = {
    "statikk_shiv": {
        "stats": {"ad": 40, "ap": 40, "attackSpeedPct": 30, "moveSpeedPct": 4},
        "englishDescription": "Energized & ElectroShock: Moving and attacking builds Energized stacks (+7 bonus stacks per attack). Electrospark: Energized attacks fire chain lightning to 3/4/5/6 targets (Lv 1/5/9/13) for 60 magic damage (90 to minions/monsters) and apply on-hit effects to secondary bounce targets.",
    },
    "nashors_tooth": {
        "stats": {"ap": 80, "attackSpeedPct": 50, "abilityHaste": 15},
        "passives": [{"type": "onHitMagic", "flat": 15, "apRatio": 0.25}],
        "englishDescription": "Gnaw: Basic attacks deal 15 (+25% AP) bonus magic damage on-hit.",
    },
    "hexoptics_c44": {"englishDescription": "C44 Calibration: Critical attacks and champion takedowns grant adaptive targeting data, improving follow-up ranged damage and attack cadence."},
    "fiendhunter_bolts": {"englishDescription": "Fiendhunter: Attacks against marked or wounded champions gain bonus physical damage and improve the next critical strike window."},
    "yun_tal_wildarrows": {"englishDescription": "Yun Tal: Critical attacks cause a short bleed and grant attack momentum; the bleed scales with attack damage and can critically strike."},
    "whispering_circlet": {"englishDescription": "Mana Resonance: Grants Heal & Shield Power and converts maximum mana into additional healing and shielding for allies."},
    "diadem_of_songs": {"englishDescription": "Triumph: Evolves from Whispering Circlet, granting bonus mana and an aura that heals nearby allies based on your maximum mana."},
    "dusk_and_dawn": {"englishDescription": "Spellblade: After using an ability, your next attack deals bonus magic damage and heals you; the effect is amplified by ability weaving."},
    "blackfire_torch": {"englishDescription": "Baleful Blaze: Ability damage burns enemies and grants stacking Ability Power while champions remain afflicted."},
    "bloodletters_curse": {"englishDescription": "Vile Decay: Dealing magic damage shreds the target's Magic Resist per stack, up to 30% reduction for your team."},
    "bulwark_of_the_mountain": {"englishDescription": "Soulcast: Gain support income over time; consuming ally charges heals or shields your best partner and empowers the next support trade."},
    "black_mist_scythe": {"englishDescription": "Soulcast: Gain support income over time; adaptive poke and Spellthief charges reward repeated ranged harassment and ward control."},
    "talisman_of_ascension": {"englishDescription": "Soulcast: Gain support income over time; coin pickups and healing or shielding improve ally sustain and team movement windows."},
}


def apply_patch_73g_item_data(item: dict[str, Any]) -> dict[str, Any]:
    patch = PATCH_73G_ITEM_DATA.get(item.get("id"))
    if not patch:
        return item
    merged = {**item, **patch}
    if "stats" in patch:
        merged["stats"] = {**item.get("stats", {}), **patch["stats"]}
    return merged
REMOVED_ITEM_IDS = {"searing_crown", "searing_crown_alt"}
REMOVED_CN_ITEM_NAMES = {"灼热王冠"}


def infer_unique_groups(
    name: str, desc: str, stats: dict[str, float], item_id: str = ""
) -> list[str]:
    groups: list[str] = []
    combined = f"{name} {desc}".lower()
    if any(k in combined for k in ("咒刃", "spellblade", "耀光")):
        groups.append("spellblade")
    if (
        item_id in LAST_WHISPER_IDS
        or any(k in combined for k in ("最后的轻语", "last whisper", "穿甲弓"))
        or (
            stats.get("percentArmorPen", 0) >= 0.25
            and "靴" not in combined
            and "鞋" not in combined
        )
    ):
        groups.append("last_whisper")
    if (
        item_id in VOID_PEN_IDS
        or item_id == "terminus"
        or any(k in combined for k in ("虚空之杖", "蜕生", "血书的诅咒", "枯萎"))
        or (
            stats.get("percentMagicPen", 0) >= 0.25
            and "靴" not in combined
            and "鞋" not in combined
        )
    ):
        groups.append("void_pen")
    if any(k in combined for k in ("靴", "鞋", "胫甲", "boots", "greaves", "treads")):
        groups.append("boots")
    if any(k in combined for k in ("救主灵刃", "lifeline")):
        groups.append("lifeline")
    if any(k in combined for k in ("魔宗", "魔切", "大天使", "炽天使", "凛冬")):
        groups.append("tear")
    if item_id in IMMOLATE_IDS or any(k in combined for k in ("献祭", "immolate")):
        groups.append("immolate")
    return sorted(set(groups))


def infer_utility_tags(name: str, desc: str, stats: dict[str, float]) -> list[str]:
    tags: list[str] = []
    combined = f"{name} {desc}".lower()
    if stats.get("tenacity", 0) > 0 or any(k in combined for k in ("韧性", "tenacity")):
        tags.append("Tenacity")
    if stats.get("vamp", 0) > 0 or any(
        k in combined for k in ("全能吸血", "物理吸血", "法术吸血", "生命偷取", "omnivamp", "lifesteal")
    ):
        tags.append("Sustain")
    if any(k in combined for k in ("减速", "slow", "冰霜", "冰杖")):
        tags.append("Slow / Peel")
    if any(k in combined for k in ("重伤", "grievous")):
        tags.append("Anti-Heal")
    if any(k in combined for k in ("护盾削减", "降低其护盾", "巨蛇之牙", "anti-shield")):
        tags.append("Anti-Shield")
    if any(k in combined for k in ("法术护盾", "抵挡下一次敌方技能", "spellshield")):
        tags.append("Spellshield")
    if any(k in combined for k in ("削减护甲", "降低护甲", "降低魔法抗性", "魔法抗性削减", "切割", "shred")):
        tags.append("Team Shred")
    if any(k in combined for k in ("复活", "凝滞", "无法被选取", "守护天使", "stasis", "revive")):
        tags.append("Anti-Burst / Stasis")
    if any(k in combined for k in ("提供护盾", "获得护盾", "救主灵刃", "shield")):
        tags.append("Self-Shield")
    return sorted(set(tags))


def extract_passives_from_cn_text(
    cn_name: str, full_desc: str, stats: dict[str, float]
) -> tuple[list[dict[str, Any]], list[str]]:
    """Auto-parse structured combat passives and utility tags from CN tooltip text."""
    passives: list[dict[str, Any]] = []
    tags: list[str] = []
    combined = f"{cn_name} {full_desc}"

    if "咒刃" in combined:
        passives.append({"type": "spellbladeAp", "baseAdMult": 1.0, "apRatio": 0.25})
    if "目标当前生命值" in combined or "目标最大生命值" in combined:
        passives.append(
            {
                "type": "onHitTargetCurrentHpPhysical",
                "meleePct": 0.06,
                "rangedPct": 0.04,
            }
        )
    if "重手" in combined and "基础攻击力" in combined:  # Sterak's Gage Might: bonus AD = 50% of base AD (CN tooltip)
        passives.append({"type": "bonusAdPctOfBaseAd", "pct": 0.5})
    if "额外魔法伤害" in combined and "普攻" in combined:
        passives.append({"type": "onHitMagic", "flat": 35, "apRatio": 0.15})

    if "重伤" in combined:
        tags.append("Anti-Heal")
    if "护盾削减" in combined or "降低其护盾" in combined:
        tags.append("Anti-Shield")
    if "减速" in combined:
        tags.append("Slow / Peel")
    if any(k in combined for k in ("削减护甲", "降低护甲", "降低魔法抗性", "魔法抗性削减")):
        tags.append("Team Shred")

    return passives, sorted(set(tags))


def extract_structured_stats(raw: dict[str, Any], full_desc: str) -> dict[str, float]:
    stats: dict[str, float] = {}

    scaled_flat_fields: list[tuple[str, str]] = [
        ("ad", "ad"),
        ("ap", "magicAttack"),
        ("hp", "hp"),
        ("mana", "mp"),
        ("armor", "armor"),
        ("mr", "magicBlock"),
        ("flatArmorPen", "armorPene"),
        ("flatMagicPen", "magicPene"),
    ]
    for target_key, cn_key in scaled_flat_fields:
        val = unscale_equip_flat(first_float(raw, [cn_key], default=0.0))
        if val > 0:
            stats[target_key] = val

    cd_val = first_float(raw, ["cd"], default=0.0)
    if cd_val > 0:
        stats["abilityHaste"] = unscale_equip_flat(cd_val)

    as_val = normalize_pct_points(first_float(raw, ["attackSpeed"], default=0.0))
    if as_val > 0:
        stats["attackSpeedPct"] = as_val

    rate_fields: list[tuple[str, str]] = [
        ("critChance", "critRate"),
        ("bonusCritMultiplier", "critDamage"),
        ("percentArmorPen", "armorPeneRate"),
        ("percentMagicPen", "magicPeneRate"),
        ("tenacity", "ductRate"),
    ]
    for target_key, cn_key in rate_fields:
        val = normalize_decimal_rate(first_float(raw, [cn_key], default=0.0))
        if val > 0:
            stats[target_key] = val

    vamp_phys = normalize_decimal_rate(first_float(raw, ["healthPerAttack"], default=0.0))
    vamp_magic = normalize_decimal_rate(first_float(raw, ["healthPerMagic"], default=0.0))
    vamp_total = round(max(vamp_phys, vamp_magic), 4)
    if vamp_total > 0:
        stats["vamp"] = vamp_total

    text_stats = extract_stats_from_cn_text(full_desc)
    for k, v in text_stats.items():
        if k not in stats and v > 0:
            stats[k] = v

    return stats


def build_english_item_description(
    item_id: str, stats: dict[str, float], utility_tags: list[str]
) -> str:
    if item_id in ITEM_ENGLISH_DESCRIPTIONS:
        return ITEM_ENGLISH_DESCRIPTIONS[item_id]

    stat_labels: list[tuple[str, str, float]] = [
        ("ad", "AD", 1),
        ("ap", "AP", 1),
        ("hp", "HP", 1),
        ("mana", "Mana", 1),
        ("armor", "Armor", 1),
        ("mr", "MR", 1),
        ("attackSpeedPct", "% AS", 1),
        ("abilityHaste", "Ability Haste", 1),
        ("critChance", "% Crit", 100),
        ("flatArmorPen", "Flat Armor Pen", 1),
        ("percentArmorPen", "% Armor Pen", 100),
        ("percentArmorReduction", "% Armor Shred", 100),
        ("flatMagicPen", "Flat Magic Pen", 1),
        ("percentMagicPen", "% Magic Pen", 100),
        ("healShieldPower", "% Heal/Shield Power", 100),
        ("tenacity", "% Tenacity", 100),
        ("vamp", "% Vamp", 100),
    ]
    parts: list[str] = []
    for key, label, mult in stat_labels:
        val = stats.get(key, 0)
        if val > 0:
            num = round(val * mult, 1)
            formatted = str(int(num)) if num == int(num) else str(num)
            parts.append(f"+{formatted}{' ' if not label.startswith('%') else ''}{label}")

    summary = f"Core stats item providing {', '.join(parts)}." if parts else "Patch 7.3g utility/combat item."
    if utility_tags:
        summary += f" Utility: {', '.join(utility_tags)}."
    return summary


def parse_cn_items() -> None:
    RAW_DUMP_DIR.mkdir(parents=True, exist_ok=True)
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)

    overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
    override_by_id: dict[str, dict[str, Any]] = {
        it["id"]: dict(it) for it in overrides.get("items", [])
    }
    support_tank_ids: set[str] = set()
    for ov in SUPPORT_AND_TANK_ITEM_OVERRIDES:
        support_tank_ids.add(ov["id"])
        existing = override_by_id.get(ov["id"], {})
        merged = {**ov, **existing}
        if "passives" in existing:
            merged["passives"] = existing["passives"]
        override_by_id[ov["id"]] = merged
    override_items: list[dict[str, Any]] = list(override_by_id.values())
    override_by_cn_id = {
        str(it["cnEquipId"]): it for it in override_items if it.get("cnEquipId")
    }

    with httpx.Client(headers=TENCENT_HEADERS, follow_redirects=True, timeout=20.0) as client:
        resp = client.get(EQUIP_URL)
        resp.raise_for_status()
        payload = parse_tencent_js(resp.text)

    (RAW_DUMP_DIR / "equip.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    raw_items = payload.get("equipList", []) if isinstance(payload, dict) else []
    print(f"[INFO] Found {len(raw_items)} raw entries in equip.js (version={payload.get('version', 'unknown')})")

    raw_icon_by_cn_name: dict[str, str] = {}
    raw_icon_by_norm_stem: dict[str, str] = {}
    for raw in raw_items:
        if not isinstance(raw, dict):
            continue
        icon_url = str(raw.get("iconPath", "")).strip()
        if not icon_url:
            continue
        cname = str(raw.get("name", "")).strip()
        if cname and cname not in raw_icon_by_cn_name:
            raw_icon_by_cn_name[cname] = icon_url
        stem_norm = re.sub(r"[^a-z0-9]", "", Path(icon_url).stem.lower())
        if stem_norm and stem_norm not in raw_icon_by_norm_stem:
            raw_icon_by_norm_stem[stem_norm] = icon_url

    def fallback_icon_for(item_id: str) -> str:
        for alt_cn in CN_ICON_FALLBACK_NAMES.get(item_id, []):
            if alt_cn in raw_icon_by_cn_name:
                return raw_icon_by_cn_name[alt_cn]
        id_norm = re.sub(r"[^a-z0-9]", "", item_id.lower())
        if id_norm in raw_icon_by_norm_stem:
            return raw_icon_by_norm_stem[id_norm]
        for stem_norm, url in raw_icon_by_norm_stem.items():
            if len(stem_norm) >= 5 and (stem_norm in id_norm or id_norm in stem_norm):
                return url
        return ""

    matched_overrides: list[dict[str, Any]] = []
    translated_cn: list[dict[str, Any]] = []
    untranslated_cn: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    matched_override_ids: set[str] = set()

    for raw in raw_items:
        if not isinstance(raw, dict):
            continue
        eid = str(raw.get("equipId", "")).strip()
        if not eid:
            continue

        cn_name = str(raw.get("name", "")).strip()
        price = int(first_float(raw, ["price"], default=0))
        raw_desc = raw.get("description", [])
        full_desc = strip_html(
            " ".join(str(x) for x in raw_desc) if isinstance(raw_desc, list) else str(raw_desc)
        )
        stats = extract_structured_stats(raw, full_desc)
        utility_tags = infer_utility_tags(cn_name, full_desc, stats)

        level_label = str(raw.get("level", "")).strip()
        into_list = raw.get("into", []) or []
        from_list = raw.get("from", []) or []
        item_type = str(raw.get("type", "")).strip()

        is_t3_boot = (
            2000 <= price <= 2200
            and any(str(f) in T2_BOOT_EQUIP_IDS for f in from_list)
        )
        is_enchant = (
            not is_t3_boot
            and 500 <= price <= 1200
            and (
                "附魔" in cn_name
                or "饰带" in cn_name
                or any(str(f) in T2_BOOT_EQUIP_IDS for f in from_list)
            )
        )
        is_boots = (
            is_t3_boot
            or item_type.lower() == "boots"
            or (not is_enchant and any(k in cn_name for k in ("靴", "鞋", "胫甲")) and "碎甲者" in cn_name or any(k in cn_name for k in ("靴", "鞋", "胫甲", "碾碎者", "明朗")))
        )
        if is_enchant:
            tier = "enchant"
        elif is_boots:
            tier = "boots"
        elif item_type.lower() == "recommend" and price < 500:
            tier = "component"
        elif level_label in ("高级", "成装") or (price >= 2400 and not into_list):
            tier = "completed"
        else:
            tier = "component"

        translation = CN_ITEM_TRANSLATIONS.get(cn_name)
        if translation is None and is_t3_boot:
            for parent_id in from_list:
                mapped_t3_id = T3_BOOT_BY_T2_PARENT.get(str(parent_id))
                if mapped_t3_id:
                    translation = (mapped_t3_id, mapped_t3_id.replace("_", " ").title() + " (T3)", "Boots")
                    break

        auto_passives, auto_tags = extract_passives_from_cn_text(cn_name, full_desc, stats)
        utility_tags = sorted(set(utility_tags + auto_tags))

        ov = override_by_cn_id.get(eid)
        if ov is None and translation is not None:
            ov = override_by_id.get(translation[0])

        # Exclude items removed in Patch 7.3 (e.g. Searing Crown)
        if (
            cn_name in REMOVED_CN_ITEM_NAMES
            or (ov is not None and ov["id"] in REMOVED_ITEM_IDS)
            or (translation is not None and translation[0] in REMOVED_ITEM_IDS)
        ):
            continue

        if ov is not None and ov["id"] not in seen_ids:
            seen_ids.add(ov["id"])
            matched_override_ids.add(ov["id"])
            combined_tags = sorted(set(ov.get("utilityTags", []) + utility_tags))
            category = str(ov.get("category") or (translation[2] if translation else infer_override_category(ov)))
            preserve_override_cost = (
                ov["id"] in support_tank_ids or ov["id"] in PATCH_73G_DOT_AURA_IDS
            )
            item_cost = ov["cost"] if preserve_override_cost else (price if price > 0 else ov["cost"])
            # Merge inferred unique groups with override unique groups
            inferred_groups = infer_unique_groups(cn_name, full_desc, stats, item_id=ov["id"])
            if is_t3_boot and "boots" not in inferred_groups:
                inferred_groups = sorted(set(inferred_groups + ["boots"]))
            merged_groups = sorted(set(ov.get("uniqueGroups", []) + inferred_groups))
            raw_icon = str(raw.get("iconPath", "")).strip()
            entry: dict[str, Any] = {
                **ov,
                "cnEquipId": eid,
                "cnName": cn_name,
                "cost": item_cost,
                "category": category,
                "englishVerified": True,
                "icon": raw_icon or fallback_icon_for(ov["id"]),
                "description": full_desc,
                "englishDescription": build_english_item_description(
                    ov["id"], ov.get("stats", stats), combined_tags
                ),
                "uniqueGroups": merged_groups,
                "utilityTags": combined_tags,
                "tier": tier,
                "cnLiveStats": stats,
            }
            if "passives" in ov:
                entry["passives"] = ov["passives"]
            elif auto_passives:
                entry["passives"] = auto_passives
            if ov["id"] in RANGED_ONLY_IDS or ov.get("rangedOnly"):
                entry["rangedOnly"] = True
            matched_overrides.append(entry)
            continue

        if translation is not None:
            tr_id, tr_name, tr_category = translation
            if tr_id in seen_ids:
                # Skip duplicate arena/variant equip.js rows that map to an already-seen ID
                continue
            seen_ids.add(tr_id)
            tr_groups = infer_unique_groups(cn_name, full_desc, stats, item_id=tr_id)
            if is_t3_boot and "boots" not in tr_groups:
                tr_groups = sorted(set(tr_groups + ["boots"]))
            tr_entry: dict[str, Any] = {
                "id": tr_id,
                "cnEquipId": eid,
                "name": tr_name,
                "cnName": cn_name,
                "cost": price,
                "category": tr_category,
                "englishVerified": True,
                "uniqueGroups": tr_groups,
                "stats": stats,
                "utilityTags": utility_tags,
                "icon": raw.get("iconPath", ""),
                "description": full_desc,
                "englishDescription": build_english_item_description(
                    tr_id, stats, utility_tags
                ),
                "from": from_list,
                "into": into_list,
                "tags": raw.get("tags", ""),
                "itemType": item_type,
                "tier": tier,
            }
            if auto_passives:
                tr_entry["passives"] = auto_passives
            if tr_id in RANGED_ONLY_IDS:
                tr_entry["rangedOnly"] = True
            translated_cn.append(tr_entry)
            continue

        raw_id = slugify(str(raw.get("unName", "")), fallback=f"cn_item_{eid}")
        if raw_id in seen_ids:
            raw_id = f"{raw_id}_{eid}"
        seen_ids.add(raw_id)
        untranslated_cn.append(
            {
                "id": raw_id,
                "cnEquipId": eid,
                "name": f"{cn_name} [{eid}]" if cn_name else f"Item {eid}",
                "cnName": cn_name,
                "cost": price,
                "category": "Untranslated CN",
                "englishVerified": False,
                "uniqueGroups": infer_unique_groups(cn_name, full_desc, stats, item_id=raw_id),
                "stats": stats,
                "utilityTags": utility_tags,
                "icon": raw.get("iconPath", ""),
                "description": full_desc,
                "englishDescription": build_english_item_description(
                    raw_id, stats, utility_tags
                ),
                "from": from_list,
                "into": into_list,
                "tags": raw.get("tags", ""),
                "itemType": item_type,
                "tier": tier,
            }
        )

    manual_only_overrides: list[dict[str, Any]] = []
    for ov in override_items:
        if ov["id"] in REMOVED_ITEM_IDS:
            continue
        if ov["id"] not in matched_override_ids and ov["id"] not in seen_ids:
            seen_ids.add(ov["id"])
            ov_tags = ov.get("utilityTags", [])
            manual_only_overrides.append(
                {
                    **ov,
                    "category": infer_override_category(ov),
                    "englishVerified": True,
                    "icon": str(ov.get("icon", "")).strip() or fallback_icon_for(ov["id"]),
                    "utilityTags": ov_tags,
                    "englishDescription": build_english_item_description(
                        ov["id"], ov.get("stats", {}), ov_tags
                    ),
                    "tier": "boots" if "boots" in ov.get("uniqueGroups", []) else "completed",
                }
            )

    final_items = [
        apply_patch_73g_item_data(item)
        for item in matched_overrides + manual_only_overrides + translated_cn + untranslated_cn
    ]

    out_path = GENERATED_DIR / "items_full.json"
    out_path.write_text(
        json.dumps(final_items, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    en_count = len(matched_overrides) + len(manual_only_overrides) + len(translated_cn)
    print(
        f"[OK] Saved {len(final_items)} items ({en_count} English-verified: "
        f"{len(matched_overrides)} CN-linked overrides, {len(manual_only_overrides)} manual overrides, "
        f"{len(translated_cn)} CN dictionary | {len(untranslated_cn)} untranslated CN) -> {out_path}"
    )


if __name__ == "__main__":
    parse_cn_items()
