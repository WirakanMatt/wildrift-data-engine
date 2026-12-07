import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API_DIR = ROOT / "app" / "public" / "api" / "latest"
CHAMPS_PATH = API_DIR / "champions.json"
RANKS_PATH = API_DIR / "meta_ranks.json"
OUT_PATH = API_DIR / "matchups_wr.json"

LANES = ["Solo", "Jungle", "Mid", "Duo", "Support"]

# Mirrors app/src/engine/taxonomy.ts SUBCLASS_MATCHUP_RULES (-2 hard countered .. +2 hard counter)
SUBCLASS_RULES: dict[tuple[str, str], tuple[float, str]] = {
    # Battlemage
    ("Battlemage", "Artillery"): (2.2, "Battlemage > Artillery; sustained DPS & zone pressure walk down immobile poke"),
    ("Battlemage", "Vanguard"): (1.4, "Battlemage > Vanguard; sustained AoE and Liandry/Riftmaker shred frontline"),
    ("Battlemage", "Juggernaut"): (1.3, "Battlemage > Juggernaut; mid-range kiting & sustain outlast immobile bruisers"),
    ("Battlemage", "Assassin"): (-1.4, "Assassin > Battlemage; high burst gap-close bypasses ramp-up window"),
    ("Battlemage", "Diver"): (-1.2, "Diver > Battlemage; sticky target access interrupts sustained casting"),
    # Artillery
    ("Artillery", "Juggernaut"): (2.1, "Artillery > Juggernaut; long-range poke chunks low-mobility melee before engage"),
    ("Artillery", "Marksman"): (1.1, "Artillery > Marksman; outranges standard auto-attack trading windows"),
    ("Artillery", "Enchanter"): (1.2, "Artillery > Enchanter; long-range poke outpaces early mana/shield cooldowns"),
    ("Artillery", "Battlemage"): (-2.2, "Battlemage > Artillery; superior waveclear & mid-range sustain collapse poke"),
    ("Artillery", "Assassin"): (-2.4, "Assassin > Artillery; flank mobility & burst delete immobile backliners"),
    ("Artillery", "Diver"): (-2.2, "Diver > Artillery; hard dive closes screen-wide range gap on cooldown"),
    ("Artillery", "Catcher"): (-1.3, "Catcher > Artillery; hook/pick threat punishes stationary channeling"),
    # Skirmisher
    ("Skirmisher", "Vanguard"): (2.1, "Skirmisher > Vanguard; sustained true/%HP DPS melts low-damage engage tanks"),
    ("Skirmisher", "Juggernaut"): (1.3, "Skirmisher > Juggernaut; mobility & parry/dodge tools outplay telegraphed spells"),
    ("Skirmisher", "Artillery"): (1.4, "Skirmisher > Artillery; multi-dash mobility runs down long-range mages"),
    ("Skirmisher", "Warden"): (-2.1, "Warden > Skirmisher; disengage & anti-dash peel deny reset windows"),
    ("Skirmisher", "Catcher"): (-1.4, "Catcher > Skirmisher; point-and-click/hook lockdown halts squishy melee carries"),
    ("Skirmisher", "Burst"): (-1.2, "Burst > Skirmisher; front-loaded CC combo threatens melee before lifesteal ramps"),
    # Juggernaut
    ("Juggernaut", "Assassin"): (2.2, "Juggernaut > Assassin; high base HP/resists survive full burst and win extended trade"),
    ("Juggernaut", "Diver"): (1.4, "Juggernaut > Diver; superior stat-check brawling wins once diver commits"),
    ("Juggernaut", "Vanguard"): (1.3, "Juggernaut > Vanguard; sustained healing/shred wins prolonged melee clashes"),
    ("Juggernaut", "Marksman"): (-2.1, "Marksman > Juggernaut; ranged kiting & DPS melt low-gap-close frontliners"),
    ("Juggernaut", "Artillery"): (-2.1, "Artillery > Juggernaut; long-range poke chips down before melee range"),
    ("Juggernaut", "Battlemage"): (-1.3, "Battlemage > Juggernaut; zone control & sustain punish predictable walk-up"),
    ("Juggernaut", "Warden"): (-1.2, "Warden > Juggernaut; percent-HP trades & disengage deny all-in commits"),
    # Diver
    ("Diver", "Marksman"): (2.2, "Diver > Marksman; target access & lockdown delete immobile carries in 15-lvl tempo"),
    ("Diver", "Artillery"): (2.2, "Diver > Artillery; gap-close tools punish squishy long-range casters"),
    ("Diver", "Enchanter"): (1.3, "Diver > Enchanter; early river/lane dive pressures fragile enchanters pre-items"),
    ("Diver", "Warden"): (-2.2, "Warden > Diver; anti-dash & peel tools neutralize primary engage combo"),
    ("Diver", "Juggernaut"): (-1.4, "Juggernaut > Diver; loses extended stat-check after initial dash rotation"),
    ("Diver", "Catcher"): (-1.3, "Catcher > Diver; displacements interrupt mid-dash engage"),
    # Warden
    ("Warden", "Diver"): (2.2, "Warden > Diver; peel & anti-mobility tools shut down primary dive pattern"),
    ("Warden", "Assassin"): (2.1, "Warden > Assassin; defensive mitigation & CC deny backline assassination"),
    ("Warden", "Skirmisher"): (2.1, "Warden > Skirmisher; heavy peel & disengage starve melee carries of uptime"),
    ("Warden", "Artillery"): (-1.4, "Artillery > Warden; outranges defensive zone without needing to commit"),
    ("Warden", "Battlemage"): (-1.3, "Battlemage > Warden; sustained magic DPS burns through defensive cooldowns"),
    ("Warden", "Enchanter"): (-1.2, "Enchanter > Warden; free scaling lane with low kill pressure from defensive tank"),
    # Catcher
    ("Catcher", "Enchanter"): (2.1, "Catcher > Enchanter; hook/all-in threat punishes squishy enchanters early"),
    ("Catcher", "Artillery"): (1.4, "Catcher > Artillery; pick pressure punishes immobile casting animations"),
    ("Catcher", "Marksman"): (1.3, "Catcher > Marksman; displacement forces summoner spells on every hook window"),
    ("Catcher", "Vanguard"): (-1.4, "Vanguard > Catcher; hooking primary engage tank delivers free AoE CC into your team"),
    ("Catcher", "Warden"): (-1.3, "Warden > Catcher; counter-peel absorbs hook and turns the 2v2/5v5"),
    # Enchanter
    ("Enchanter", "Assassin"): (1.4, "Enchanter > Assassin; shields/heals/polymorph deny lethal burst thresholds"),
    ("Enchanter", "Burst"): (1.3, "Enchanter > Burst; reactive mitigation & sustain neutralize single-rotation burst"),
    ("Enchanter", "Warden"): (1.2, "Enchanter > Warden; uncontested scaling outvalues low-kill-threat tank lane"),
    ("Enchanter", "Catcher"): (-2.1, "Catcher > Enchanter; early all-in hooks exploit low base HP before support items"),
    ("Enchanter", "Artillery"): (-1.2, "Artillery > Enchanter; long-range poke drains mana pool before 2-item spike"),
    # Vanguard
    ("Vanguard", "Assassin"): (1.8, "Vanguard > Assassin; AoE lockdown & base armor shut down burst combos"),
    ("Vanguard", "Catcher"): (1.4, "Vanguard > Catcher; welcomes hooks as free engage onto enemy backline"),
    ("Vanguard", "Marksman"): (1.2, "Vanguard > Marksman; hard engage locks down immobile carries in skirmishes"),
    ("Vanguard", "Skirmisher"): (-2.1, "Skirmisher > Vanguard; true/%HP damage shreds tank stats in sustained fights"),
    ("Vanguard", "Battlemage"): (-1.4, "Battlemage > Vanguard; sustained AoE & %HP burn punish front-to-back engage"),
    ("Vanguard", "Juggernaut"): (-1.3, "Juggernaut > Vanguard; loses prolonged melee trades to bruiser sustain"),
    # Burst
    ("Burst", "Skirmisher"): (1.2, "Burst > Skirmisher; fast CC + front-loaded combo punishes squishy melee"),
    ("Burst", "Marksman"): (1.6, "Burst > Marksman; one-rotation lethal threat zones carries off waves"),
    ("Burst", "Enchanter"): (-1.3, "Enchanter > Burst; shields & exhaust/heal negate single-combo kill window"),
    ("Burst", "Juggernaut"): (-1.5, "Juggernaut > Burst; survives full spell rotation and runs mage down on CD"),
    ("Burst", "Warden"): (-1.4, "Warden > Burst; high MR & damage reduction absorb burst rotation"),
    # Marksman
    ("Marksman", "Juggernaut"): (2.1, "Marksman > Juggernaut; range & sustained DPS kite immobile melee frontliners"),
    ("Marksman", "Warden"): (1.3, "Marksman > Warden; free farm & sustained auto DPS chip down defensive tanks"),
    ("Marksman", "Diver"): (-2.2, "Diver > Marksman; gap-close lockdown deletes carries before peel reacts"),
    ("Marksman", "Assassin"): (-2.0, "Assassin > Marksman; high burst mobility punishes mispositioning instantly"),
    ("Marksman", "Burst"): (-1.6, "Burst > Marksman; fast spell combo out-trades early auto-attack DPS"),
}

SPECIALIST_PROFILE: dict[str, str] = {
    "gnar": "RangedSustained",
    "kayle": "Marksman",
    "kennen": "Diver",
    "chogath": "Vanguard",
    "singed": "Juggernaut",
    "teemo": "Artillery",
    "graves": "Skirmisher",
    "heimerdinger": "Battlemage",
    "fiddlesticks": "Diver",
    "nidalee": "Assassin",
    "zilean": "Enchanter",
}

# Wild Rift specific kit counter overrides (champ_a, champ_b) -> (delta_bonus, specific_reason)
KIT_OVERRIDES: dict[tuple[str, str], tuple[float, str]] = {
    ("poppy", "ambessa"): (2.6, "Steadfast Presence W grounds Ambessa's entire dash-passive chain"),
    ("poppy", "irelia"): (2.5, "W anti-dash blocks Bladesurge resets and shuts down all-in"),
    ("poppy", "yasuo"): (2.3, "W blocks Sweeping Blade mobility and E wall-stun wins short trades"),
    ("poppy", "lee_sin"): (2.2, "W interrupts Resonating Strike & Safeguard engages in river"),
    ("poppy", "renekton"): (2.0, "W stops Slice & Dice dash and W percentage-HP trades win melee"),
    ("vex", "yasuo"): (2.5, "Doom & Gloom passive punishes every dash reset with instant fear"),
    ("vex", "irelia"): (2.5, "Passive fear + W shield shut down Q reset chains in mid lane"),
    ("vex", "akali"): (2.3, "Instant fear interrupts Shroud/E2 dive and out-trades melee"),
    ("vex", "katarina"): (2.4, "Passive fear cancels Death Lotus and punishes Shunpo resets"),
    ("taliyah", "ambessa"): (2.2, "Unraveled Earth stuns repeated dashes; ranged poke zones early"),
    ("taliyah", "yasuo"): (2.1, "E minefield punishes dash chains and W/E burst zones wave"),
    ("malphite", "jax"): (2.3, "Ground Slam AS slow cripples Jax's passive/ult DPS; armor stacking walls AD"),
    ("malphite", "fiora"): (2.0, "AS slow + Comet poke disrupt vitals; armor spike blunts early trades"),
    ("malphite", "tryndamere"): (2.5, "Attack-speed slow + frozen armor stacking neutralize crit split-push"),
    ("rammus", "master_yi"): (2.8, "Defensive Ball Curl + Taunt reflect Yi's rapid on-hit autos"),
    ("rammus", "yasuo"): (2.4, "Taunt + Thornmail reflection punish crit melee DPS heavily"),
    ("rammus", "tryndamere"): (2.5, "Taunt + armor reflection hard-counter pure physical auto-attackers"),
    ("gwen", "ornn"): (2.5, "Thousand Cuts true/%HP damage shreds high-HP tank; W blocks ult"),
    ("gwen", "sion"): (2.5, "True damage %HP passive melts stacked Soul Furnace HP; E dodges Q"),
    ("gwen", "dr_mundo"): (2.4, "Percent-HP true damage cuts straight through Mundo's massive HP pool"),
    ("fiora", "ornn"): (2.4, "Riposte parries brittle/ult knockup into stun; %HP true damage melts tank"),
    ("fiora", "sion"): (2.4, "Riposte turns telegraphed Decimating Smash into a free stun"),
    ("fiora", "mordekaiser"): (2.1, "Riposte blocks Death's Grasp/ult and mobile vitals out-duel passive"),
    ("vayne", "dr_mundo"): (2.6, "Silver Bolts %max-HP true damage + Condemn kite demolish immobile HP tank"),
    ("vayne", "garen"): (2.4, "Tumble + Condemn prevent Garen from ever sticking in melee range"),
    ("mordekaiser", "shen"): (2.1, "Realm of Death cancels Stand United peel and wins sustained melee"),
    ("mordekaiser", "malphite"): (2.2, "Magic damage & passive shred bypass Malphite's armor stacking"),
    ("sylas", "malphite"): (2.5, "Hijacking Malphite's Unstoppable Force gives Sylas S-tier teamfight engage"),
    ("sylas", "alistar"): (2.2, "Hijacking Unbreakable Will grants massive damage reduction in skirmishes"),
    ("braum", "miss_fortune"): (2.4, "Unbreakable shield completely deletes Bullet Time wave in 2v2/5v5"),
    ("braum", "ezreal"): (2.0, "Unbreakable intercepts Mystic Shot poke and Concussive Blows punishes E"),
    ("yasuo", "lux"): (2.2, "Wind Wall blocks Q/E/R projectiles; infinite wave mobility runs down mage"),
    ("yasuo", "seraphine"): (2.2, "Wind Wall deletes Encore ult and E root in lane and teamfights"),
    ("renekton", "yasuo"): (2.3, "Empowered W breaks shield + stuns through Wind Wall; dominates early"),
    ("renekton", "riven"): (2.1, "Empowered W stun-lock & Q sustain out-trade Riven's early combo"),
    ("renekton", "kayle"): (2.5, "Double-dash dive & early tower-dive threat crush weak pre-level-10 lane"),
    ("darius", "sion"): (2.2, "Apprehend interrupts Q channel and Hemorrhage wins extended melee"),
    ("darius", "nasus"): (2.4, "Early freeze & 5-stack bleed zone Nasus off stacks from level 1"),
    ("kassadin", "zed"): (-2.4, "Physical lethality burst & early lane pressure punish weak pre-lvl-5 armor"),
    ("kassadin", "talon"): (-2.5, "Early physical roam & level-2 all-in exploit Kassadin's low base armor"),
    ("kassadin", "tristana"): (-2.4, "Ranged physical DPS & explosive tower plates punish melee scaling mage"),
    ("kayle", "irelia"): (-2.5, "Repeated Bladesurge dives punish Kayle's weak pre-level-10 survivability"),
    ("kayle", "jax"): (-2.3, "Leap Strike + Counter Strike deny farm and snowballs 15-level tempo"),
    ("kayle", "tryndamere"): (-2.3, "Ghost/spin tower-dives out-tempo Kayle before ranged/ult spikes"),
}

EARLY_WEAK_SCALERS = {"kayle", "kassadin", "smolder", "nasus", "veigar", "aurelion_sol", "vladimir", "sona"}
EARLY_SNOWBALLERS = {"renekton", "darius", "pantheon", "lee_sin", "xin_zhao", "draven", "lucian", "zed", "talon", "ambessa", "olaf"}


def effective_subclass(champ: dict) -> str:
    sub = champ.get("subclass") or champ.get("championClass") or "Fighter"
    if sub == "Specialist":
        return SPECIALIST_PROFILE.get(champ["id"], "Battlemage")
    return sub


def score_matchup(user: dict, opp: dict, lane: str) -> tuple[float, str]:
    uid, oid = user["id"], opp["id"]
    if (uid, oid) in KIT_OVERRIDES:
        bonus, reason = KIT_OVERRIDES[(uid, oid)]
        return bonus, reason
    if (oid, uid) in KIT_OVERRIDES:
        bonus, rev_reason = KIT_OVERRIDES[(oid, uid)]
        return -bonus, f"Countered by {opp['name']}: {rev_reason[0].lower() + rev_reason[1:]}"

    u_sub = effective_subclass(user)
    o_sub = effective_subclass(opp)

    if (u_sub, o_sub) in SUBCLASS_RULES:
        score, reason = SUBCLASS_RULES[(u_sub, o_sub)]
    elif (o_sub, u_sub) in SUBCLASS_RULES:
        rev_score, rev_reason = SUBCLASS_RULES[(o_sub, u_sub)]
        score = -rev_score
        reason = f"Disadvantaged ({o_sub} > {u_sub}); {rev_reason.split('; ', 1)[-1]}"
    else:
        score = 0.0
        reason = f"Even {u_sub} vs. {o_sub} skill matchup decided by wave control & cooldowns"

    # Range vs melee lane pressure adjustment (especially Solo / Mid)
    if lane in ("Solo", "Mid") and user.get("isRanged") and not opp.get("isRanged") and u_sub not in ("Enchanter",):
        score += 0.55
        if abs(score) < 1.2:
            reason = f"Range advantage ({user['name']} vs. melee {opp['name']}) pressures early CS & plates"
    elif lane in ("Solo", "Mid") and not user.get("isRanged") and opp.get("isRanged") and o_sub not in ("Enchanter",):
        score -= 0.55

    # Wild Rift 15-level compressed tempo adjustment
    if uid in EARLY_WEAK_SCALERS and oid in EARLY_SNOWBALLERS:
        score -= 0.95
        reason = f"WR 15-level tempo mismatch; {opp['name']} snowballs early river/plates before {user['name']} scales"
    elif uid in EARLY_SNOWBALLERS and oid in EARLY_WEAK_SCALERS:
        score += 0.95
        reason = f"WR 15-level tempo advantage; {user['name']} punishes weak early lane before {opp['name']} spikes"

    # Subtle meta strength calibration (clamped to +-0.45 so kit logic dominates)
    u_wr = float(user.get("_lane_wr", 50.0))
    o_wr = float(opp.get("_lane_wr", 50.0))
    score += max(-0.45, min(0.45, (u_wr - o_wr) * 0.12))

    return score, reason


def main() -> None:
    champs_raw = json.load(open(CHAMPS_PATH, encoding="utf-8"))
    ranks_payload = json.load(open(RANKS_PATH, encoding="utf-8"))
    patch = ranks_payload.get("patch", "7.3g")
    rows = ranks_payload.get("rows", [])

    champ_by_id = {c["id"]: c for c in champs_raw}

    missing_ids = {champion_id for pair in KIT_OVERRIDES for champion_id in pair} - champ_by_id.keys()
    assert not missing_ids, f"Unknown champion IDs in KIT_OVERRIDES: {sorted(missing_ids)}"

    # Build lane pools + average CN winrate per champion-lane
    lane_wrs: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    for r in rows:
        lane = r.get("lane")
        cid = r.get("championId")
        if lane in LANES and cid in champ_by_id:
            wr = float(r.get("winRate", 50.0))
            if 35.0 <= wr <= 65.0:
                lane_wrs[lane][cid].append(wr)
            else:
                lane_wrs[lane][cid].append(50.0)

    export_roles: dict[str, dict[str, dict]] = {}
    total_profiles = 0
    total_matchups = 0

    for lane in LANES:
        pool_ids = sorted(lane_wrs[lane].keys())
        pool = []
        for cid in pool_ids:
            c = dict(champ_by_id[cid])
            wrs = lane_wrs[lane][cid]
            c["_lane_wr"] = sum(wrs) / len(wrs) if wrs else 50.0
            pool.append(c)

        export_roles[lane] = {}
        for user in pool:
            scored = []
            for opp in pool:
                if opp["id"] == user["id"]:
                    continue
                raw_score, reason = score_matchup(user, opp, lane)
                # Scale the heuristic score for consumers of the legacy winRateDelta field.
                wr_delta = round(max(-6.8, min(6.8, raw_score * 2.15)), 2)
                scored.append((raw_score, wr_delta, opp, reason))

            # Sort from hardest counter (lowest score) to easiest matchup (highest score)
            scored.sort(key=lambda x: (x[0], x[2]["id"]))

            hard_counters = scored[:5]
            advantageous = list(reversed(scored[-5:]))

            used_ids = {x[2]["id"] for x in hard_counters} | {x[2]["id"] for x in advantageous}
            middle_candidates = [x for x in scored if x[2]["id"] not in used_ids]
            # Pick 5 closest to 0.0 delta for even matchups
            middle_candidates.sort(key=lambda x: (abs(x[0]), x[2]["id"]))
            even_matchups = middle_candidates[:5]

            def fmt(items: list[tuple[float, float, dict, str]], bucket: str) -> list[dict]:
                out = []
                for _, delta, opp_c, rsn in items:
                    if bucket == "even" and "Even " not in rsn:
                        rsn = f"Skill matchup ({user['name']} vs. {opp_c['name']}) — {rsn[0].lower() + rsn[1:]}"
                    out.append({
                        "championId": opp_c["id"],
                        "name": opp_c["name"],
                        "subclass": opp_c.get("subclass") or opp_c.get("championClass"),
                        "winRateDelta": delta,
                        "reason": rsn,
                    })
                return out

            export_roles[lane][user["id"]] = {
                "championId": user["id"],
                "name": user["name"],
                "lane": lane,
                "championClass": user.get("championClass"),
                "subclass": user.get("subclass"),
                "hardCounters": fmt(hard_counters, "hard"),
                "evenMatchups": fmt(even_matchups, "even"),
                "advantageousMatchups": fmt(advantageous, "adv"),
            }
            total_profiles += 1
            total_matchups += 15

    payload = {
        "game": "wild_rift",
        "patch": patch,
        "totalChampions": len(champ_by_id),
        "totalRoleProfiles": total_profiles,
        "totalMatchupEntries": total_matchups,
        "roles": export_roles,
    }

    OUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[OK] Exported consolidated Wild Rift matchups -> {OUT_PATH}")
    print(f"     Patch: {patch} | Role Profiles: {total_profiles} | Total Matchups: {total_matchups}")
    for lane in LANES:
        print(f"     - {lane:8s}: {len(export_roles[lane])} champions x 15 matchups")


if __name__ == "__main__":
    main()
