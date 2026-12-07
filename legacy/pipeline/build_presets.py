"""Build a legal engine benchmark baseline for the complete WR roster.

Hand-curated engine baselines in presets.json are preserved. Missing
champion baselines are generated from the current catalog and meta snapshot.
"""
from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "app" / "public" / "api" / "latest"
OUTPUT = API / "presets.json"
SOURCES = ("Engine baseline",)
MANALess = {"aatrox", "akali", "ambessa", "dr_mundo", "garen", "gnar", "katarina", "kennen", "lee_sin", "mordekaiser", "renekton", "rengar", "riven", "rumble", "sett", "shen", "shyvana", "tryndamere", "viego", "vladimir", "yasuo", "yone", "zed"}

SITE_ROTATIONS = {
    "Engine baseline": ("trinity_force", "black_cleaver", "sundered_sky", "blade_of_the_ruined_king", "steraks_gage"),
}
BOOTS = ("armorcrusher_boots", "spellslingers_shoes", "immortal_treads", "gunmetal_greaves", "plated_steelcaps", "mercurys_treads", "boots_of_dynamism", "boots_of_mana", "berserker_greaves", "ionian_boots")
SUPPORT_QUESTS = ("bulwark_of_the_mountain", "talisman_of_ascension", "black_mist_scythe")
FALLBACKS = ("long_sword", "amplifying_tome", "health_crystal", "chain_vest", "null_magic_mantle", "glowing_mote", "ruby_crystal")
KEYSTONES = {"ad": ("conqueror", "lethal_tempo", "first_strike"), "ap": ("first_strike", "conqueror", "summon_aery"), "tank": ("grasp_of_the_undying", "conqueror", "ice_overlord"), "support": ("summon_aery", "first_strike", "guardian"), "hybrid": ("conqueror", "first_strike", "lethal_tempo")}


def load(name: str):
    with (API / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def role_for(champion: dict, meta_rows: list[dict]) -> str:
    rows = [row for row in (meta_rows.get('rows', []) if isinstance(meta_rows, dict) else meta_rows) if isinstance(row, dict) and row.get("championId") == champion.get("id")]
    if rows:
        return max(rows, key=lambda row: row.get("pickRate", 0)).get("lane", "Solo")
    roles = " ".join(champion.get("roles", [])).lower()
    if "support" in roles or "辅助" in roles:
        return "Support"
    if "jungle" in roles or "打野" in roles:
        return "Jungle"
    if "mage" in roles or "法师" in roles:
        return "Mid"
    return "Solo"


def profile_for(champion: dict) -> str:
    if champion.get("championClass") == "Tank" or champion.get("subclass") in {"Vanguard", "Warden"}:
        return "tank"
    if champion.get("subclass") == "Enchanter" or champion.get("championClass") == "Controller":
        return "support"
    damage = champion.get("damageProfile") or {}
    if damage.get("magic", 0) >= 0.6:
        return "ap"
    if damage.get("physical", 0) >= 0.7:
        return "ad"
    return "hybrid"


def legal_build(champion: dict, source: str, index: int, items_by_id: dict, runes_by_id: dict, meta_rows: list[dict]) -> dict:
    cid = champion["id"].lower()
    profile = profile_for(champion)
    role = role_for(champion, meta_rows)
    candidates = list(SITE_ROTATIONS[source])
    if profile == "ap":
        candidates = ["riftmaker", "liandrys_torment", "rabadons_deathcap", "infinity_orb", "void_staff", "morellonomicon"]
    elif profile == "tank":
        candidates = ["iceborn_gauntlet", "amaranths_twinguard", "steraks_gage", "randuins_omen", "force_of_nature", "unending_despair"]
    elif profile == "support":
        candidates = ["harmonic_echo", "staff_of_flowing_waters", "ardent_censer", "imperial_mandate", "crystalline_reflector", "redemption"]
    if role == "Support":
        quest = next((item_id for item_id in SUPPORT_QUESTS if item_id in items_by_id), None)
        candidates = ([quest] if quest else []) + candidates
    chosen: list[str] = []
    groups: set[str] = set()
    for item_id in candidates + list(FALLBACKS):
        item = items_by_id.get(item_id)
        if not item or item_id in chosen:
            continue
        if cid in MANALess and (item.get("stats", {}).get("mana", 0) or item_id in {"muramana", "manamune"}):
            continue
        if not champion.get("isRanged") and item_id == "runaans_hurricane":
            continue
        item_groups = set(item.get("uniqueGroups", []))
        if item_groups & groups:
            continue
        if item.get("category") == "Boots" or "boots" in item_groups:
            continue
        chosen.append(item_id)
        groups.update(item_groups)
        if len(chosen) == 5:
            break
    boot = next((item_id for item_id in BOOTS if item_id in items_by_id and not (set(items_by_id[item_id].get("uniqueGroups", [])) & groups)), None)
    if boot:
        chosen.append(boot)
    while len(chosen) < 6:
        fallback = next((item_id for item_id, item in items_by_id.items() if item_id not in chosen and item.get("category") != "Boots" and not (set(item.get("uniqueGroups", [])) & groups)), None)
        if not fallback:
            break
        chosen.append(fallback)
    keystone_candidates = [item_id for item_id in KEYSTONES[profile] if item_id in runes_by_id]
    keystone = keystone_candidates[index % len(keystone_candidates)] if keystone_candidates else next(iter(runes_by_id))
    return {"itemIds": chosen[:6], "keystoneId": keystone, "keystoneStacks": runes_by_id[keystone].get("maxStacks", 0)}


def main() -> None:
    champions = load("champions.json")
    items = load("items.json")
    runes = load("runes.json")
    meta_rows = load("meta_ranks.json") if (API / "meta_ranks.json").exists() else []
    existing_rows = load("presets.json") if OUTPUT.exists() else []
    # Generated rows are disposable; only hand-curated rows are preserved.
    existing = [row for row in existing_rows if row.get("source") in SOURCES and not str(row.get("id", "")).endswith("_generated")]
    items_by_id = {item["id"]: item for item in items}
    runes_by_id = {rune["id"]: rune for rune in runes}
    covered = {(preset.get("championId"), preset.get("source")) for preset in existing}
    generated = list(existing)
    for champion in champions:
        for index, source in enumerate(SOURCES):
            if (champion["id"], source) in covered:
                continue
            generated.append({"id": f"{champion['id']}_{source.lower().replace('-', '').replace(' ', '_')}_generated", "championId": champion["id"], "source": source, "label": f"{role_for(champion, meta_rows)} {source} baseline", "patch": "7.3g", "build": legal_build(champion, source, index, items_by_id, runes_by_id, meta_rows)})
    with OUTPUT.open("w", encoding="utf-8") as handle:
        json.dump(generated, handle, indent=2, ensure_ascii=False)
        handle.write("\n")


if __name__ == "__main__":
    main()
