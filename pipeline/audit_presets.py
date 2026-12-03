"""Validate and repair external benchmark presets across all 144 champions."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

API_DIR = Path(__file__).resolve().parent.parent / "app" / "public" / "api" / "latest"

SUPPORT_QUEST_IDS = {
    "relic_shield", "bulwark_of_the_mountain",
    "spectral_sickle", "black_mist_scythe",
    "ancient_coin", "talisman_of_ascension",
}

PURE_SUPPORTS = {
    "alistar", "bard", "blitzcrank", "braum", "janna", "leona", "lulu",
    "milio", "nami", "rakan", "renata", "senna", "seraphine", "sona",
    "soraka", "thresh", "yuumi", "zilean",
}

T3_BOOTS = [
    "armored_advance", "chainlaced_crushers", "crimson_lucidity",
    "immortal_treads", "spellslingers_shoes", "gunmetal_greaves", "armorcrusher_boots",
]
T3_BOOT_SET = set(T3_BOOTS)

T2_TO_T3_BOOT = {
    "plated_steelcaps": "armored_advance",
    "mercurys_treads": "chainlaced_crushers",
    "ionian_boots_of_lucidity": "crimson_lucidity",
    "gluttonous_greaves": "immortal_treads",
    "boots_of_mana": "spellslingers_shoes",
    "berserkers_greaves": "gunmetal_greaves",
    "boots_of_dynamism": "armorcrusher_boots",
}

AP_CHAMP_IDS = {
    "ahri", "akali", "annie", "aurelion_sol", "aurora", "azir", "brand",
    "cassiopeia", "diana", "ekko", "elise", "evelynn", "fiddlesticks", "fizz",
    "galio", "gragas", "gwen", "heimerdinger", "karma", "karthus", "kassadin",
    "katarina", "kayle", "kennen", "leblanc", "lillia", "lissandra", "lux",
    "malzahar", "mel", "mordekaiser", "morgana", "neeko", "nidalee", "orianna",
    "rumble", "ryze", "seraphine", "shyvana", "singed", "swain", "sylas",
    "syndra", "taliyah", "teemo", "twisted_fate", "veigar", "velkoz", "vex",
    "viktor", "vladimir", "xerath", "ziggs", "zoe", "zyra",
}

MARKSMAN_CHAMP_IDS = {
    "akshan", "ashe", "caitlyn", "corki", "draven", "ezreal", "graves",
    "jhin", "jinx", "kaisa", "kalista", "kindred", "kogmaw", "lucian",
    "miss_fortune", "nilah", "samira", "sivir", "smolder", "tristana",
    "twitch", "varus", "vayne", "xayah", "zeri",
}

TANK_CHAMP_IDS = {
    "ornn", "shen", "sion", "malphite", "maokai", "nautilus",
    "cho_gath", "chogath", "zac", "amumu", "rammus", "mundo", "dr_mundo",
    "volibear", "skarner", "sejuani", "poppy",
}

AD_ONLY_ITEMS = {
    "black_cleaver", "deaths_dance", "steraks_gage", "sundered_sky",
    "spear_of_shojin", "eclipse", "youmuus_ghostblade", "duskblade_of_draktharr",
    "seryldas_grudge", "mortal_reminder", "lord_dominiks_regards",
    "infinity_edge", "bloodthirster", "phantom_dancer", "the_collector",
}

AP_ONLY_ITEMS = {
    "rabadons_deathcap", "infinity_orb", "liandrys_torment", "riftmaker",
    "cosmic_drive", "crown_of_the_shattered_queen", "ludens_echo",
    "malignance", "horizon_focus", "awakened_soulstealer", "lich_bane",
}

TANK_POOL = ["sunfire_aegis", "amaranths_twinguard", "heartsteel", "kaenic_rookern", "randuins_omen", "frozen_heart"]
FIGHTER_POOL = ["black_cleaver", "deaths_dance", "steraks_gage", "sundered_sky", "spear_of_shojin", "guardian_angel"]
AP_POOL = ["infinity_orb", "rabadons_deathcap", "liandrys_torment", "riftmaker", "cosmic_drive", "crown_of_the_shattered_queen"]
AD_CRIT_POOL = ["infinity_edge", "phantom_dancer", "bloodthirster", "mortal_reminder", "magnetic_blaster", "guardian_angel"]


def _archetype_pool_and_boot(champ: dict[str, Any]) -> tuple[list[str], str, str]:
    cid = str(champ.get("id", ""))
    roles = set(champ.get("roles", []))
    tags = set(champ.get("tags", []))
    if cid in PURE_SUPPORTS:
        return TANK_POOL + AP_POOL, "crimson_lucidity", "Support"
    if cid in AP_CHAMP_IDS or "Mage" in roles or "法师" in roles or "AP" in tags:
        return AP_POOL, "spellslingers_shoes", "AP"
    if cid in TANK_CHAMP_IDS or "Tank" in roles or "坦克" in roles:
        return TANK_POOL + FIGHTER_POOL, "armored_advance", "Tank"
    if cid in MARKSMAN_CHAMP_IDS or "Marksman" in roles or "射手" in roles:
        return AD_CRIT_POOL, "gunmetal_greaves", "Marksman"
    return FIGHTER_POOL + TANK_POOL, "armored_advance", "Fighter"


def audit_and_repair_presets(api_dir: Path = API_DIR) -> dict[str, int]:
    champions = {c["id"]: c for c in json.loads((api_dir / "champions.json").read_text(encoding="utf-8"))}
    items = {i["id"]: i for i in json.loads((api_dir / "items.json").read_text(encoding="utf-8"))}
    runes = json.loads((api_dir / "runes.json").read_text(encoding="utf-8"))
    presets_path = api_dir / "presets.json"
    presets = json.loads(presets_path.read_text(encoding="utf-8"))

    valid_keystones = {
        r["id"] for r in runes if r.get("slotType") == "keystone" or r.get("isKeystone") or r.get("tier") == 0
    } or {r["id"] for r in runes}

    repaired = 0
    for p in presets:
        cid = str(p.get("championId", ""))
        b = p.get("build", {})
        raw_ids = list(b.get("itemIds", []))
        pool, default_boot, archetype = _archetype_pool_and_boot(champions.get(cid, {"id": cid}))

        seen_ids: set[str] = set()
        seen_groups: set[str] = set()
        non_boots: list[str] = []
        chosen_boot: str | None = None
        changed = False

        for iid in raw_ids:
            mapped = T2_TO_T3_BOOT.get(iid, iid)
            if mapped != iid:
                changed = True
            if mapped in SUPPORT_QUEST_IDS and cid not in PURE_SUPPORTS:
                changed = True
                continue
            # Strip wrong-damage items injected by earlier generic padding
            if archetype == "AP" and mapped in AD_ONLY_ITEMS:
                changed = True
                continue
            if archetype in {"Fighter", "Marksman"} and mapped in AP_ONLY_ITEMS:
                changed = True
                continue

            it = items.get(mapped)
            if not it:
                changed = True
                continue
            groups = set(it.get("uniqueGroups", []))
            if mapped in T3_BOOT_SET or it.get("slotType") == "boot":
                if not chosen_boot and not (groups & seen_groups):
                    chosen_boot = mapped
                    seen_ids.add(mapped)
                    seen_groups |= groups
                else:
                    changed = True
                continue
            if mapped in seen_ids or (groups & seen_groups):
                changed = True
                continue
            non_boots.append(mapped)
            seen_ids.add(mapped)
            seen_groups |= groups

        # Pad strictly from the champion's own archetype pool first
        for cand_id in pool + ["guardian_angel", "amaranths_twinguard"]:
            if len(non_boots) >= 5:
                break
            cand = items.get(cand_id)
            if not cand or cand_id in seen_ids or cand_id in T3_BOOT_SET or cand.get("slotType") == "boot":
                continue
            c_groups = set(cand.get("uniqueGroups", []))
            if not (c_groups & seen_groups):
                non_boots.append(cand_id)
                seen_ids.add(cand_id)
                seen_groups |= c_groups
                changed = True

        if not chosen_boot:
            for b_cand in [default_boot, *T3_BOOTS]:
                b_it = items.get(b_cand)
                if b_it and b_cand not in seen_ids and not (set(b_it.get("uniqueGroups", [])) & seen_groups):
                    chosen_boot = b_cand
                    changed = True
                    break

        final_ids = (non_boots[:5] + ([chosen_boot] if chosen_boot else []))[:6]
        if final_ids != raw_ids:
            changed = True
        b["itemIds"] = final_ids

        if b.get("keystoneId") not in valid_keystones:
            b["keystoneId"] = "grasp_of_the_undying" if cid in TANK_CHAMP_IDS else ("arcane_comet" if archetype == "AP" else "conqueror")
            changed = True

        p["build"] = b

        if cid not in PURE_SUPPORTS and "Support" in str(p.get("label", "")):
            p["label"] = str(p["label"]).replace("Support", "Solo")
            changed = True

        if changed:
            repaired += 1

    presets_path.write_text(json.dumps(presets, indent=2), encoding="utf-8")
    return {"total": len(presets), "repaired": repaired}


if __name__ == "__main__":
    stats = audit_and_repair_presets()
    print(f"[OK] Audited {stats['total']} presets (repaired={stats['repaired']})")
