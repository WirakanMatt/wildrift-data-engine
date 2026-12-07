import type { Champion, ChampionArchetype, ChampionKitAnalysis } from "../types";
import { inferChampionArchetype } from "./archetype";
import { AP_BURST_ASSASSIN_IDS } from "./championSets";
import { isHybridChampion } from "./hybrid";
import { AD_COMBO_CASTER_DIVER_IDS, BURN_DOT_SPECIALIST_IDS, CRIT_SKIRMISHER_CALC_IDS, HP_SCALING_BRUISER_TANK_IDS, MELEE_AURA_TANK_IDS, ON_HIT_MARKSMAN_IDS, RESIST_WARDEN_IDS, SPELL_WEAVING_CRIT_CASTER_IDS } from "./kitSets";
import { synthesizeArchetypeAbilities } from "./synthesizeAbilities";

export function computeBurnAffinity(
  champion: Champion,
  resolvedArchetype?: ChampionArchetype
): number {
  const cid = champion.id.toLowerCase();
  if (BURN_DOT_SPECIALIST_IDS.has(cid)) return 0.9;
  if (MELEE_AURA_TANK_IDS.has(cid)) return 0.62;
  const archetype = resolvedArchetype ?? inferChampionArchetype(champion);
  const sub = champion.subclass;
  if (
    archetype === "ADAssassin" ||
    archetype === "CritMarksman" ||
    sub === "Assassin" ||
    sub === "Marksman"
  ) {
    return 0.15;
  }
  if (archetype === "VanguardTank" && !champion.isRanged) {
    return 0.58;
  }
  if (sub === "Battlemage" || archetype === "APBruiser") {
    return 0.5;
  }
  if (archetype === "APMage") {
    return 0.35;
  }
  return 0.25;
}

function appendBurnSynergyTag(tags: string[], burnAffinity: number): string[] {
  if (burnAffinity >= 0.75 && !tags.includes("Burn / DoT Specialist")) {
    return [...tags, "Burn / DoT Specialist"];
  }
  return tags;
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

export function analyzeChampionKit(champion: Champion): ChampionKitAnalysis {
  const cid = champion.id.toLowerCase();
  const mech = champion.passive?.mechanics;
  const sub = champion.subclass;
  const archetype = inferChampionArchetype(champion);
  const burnAffinity = computeBurnAffinity(champion, archetype);
  const hasCalibrated = champion.abilities.length > 0;
  const abilities = hasCalibrated
    ? champion.abilities
    : synthesizeArchetypeAbilities(champion);

  let totalBonusAdRatio = 0;
  let totalAdRatio = 0;
  let totalApRatio = 0;
  let totalBonusHpRatio = 0;
  let totalMaxHpRatio = 0;
  let totalBonusArmorRatio = 0;
  let totalBonusMrRatio = 0;
  let minBasicCd = 12;

  for (const ab of abilities) {
    totalBonusAdRatio += ab.scaling.bonusAD ?? 0;
    totalAdRatio += ab.scaling.totalAD ?? 0;
    totalApRatio += ab.scaling.ap ?? 0;
    totalBonusHpRatio += ab.scaling.bonusHP ?? 0;
    totalMaxHpRatio += ab.scaling.maxHP ?? 0;
    totalBonusArmorRatio += ab.scaling.bonusArmor ?? 0;
    totalBonusMrRatio += ab.scaling.bonusMR ?? 0;
    if (!ab.id.includes("_r") && !ab.id.includes("ult") && ab.cooldown.length > 0) {
      const rank4Cd = ab.cooldown[ab.cooldown.length - 1] ?? 8;
      if (rank4Cd > 0) {
        minBasicCd = Math.min(minBasicCd, rank4Cd);
      }
    }
  }

  const hasCritAbility = abilities.some((a) => a.canCrit);
  const hasOnHitAbility = abilities.some((a) => a.triggersOnHit);
  const hasCritToAbility = (mech?.critToAbilityDamageRatio ?? 0) > 0;
  const hasDoubleCrit =
    Boolean(mech?.doubleCritChance) || CRIT_SKIRMISHER_CALC_IDS.has(cid);
  const hasResistPassive = (mech?.allOutBonusResistMaxHpRatio ?? 0) > 0;
  const hasApToAs = Boolean(
    champion.kitPassive?.apToAttackSpeedPer100AP ||
      champion.passive?.attackSpeedPerAp
  );
  const hasPassiveAs = Boolean(
    champion.kitPassive?.baseStackedAttackSpeedPct ||
      champion.passive?.bonusAttackSpeed
  );
  const hasPassiveOnHit = Boolean(
    champion.kitPassive?.onHitMagic ||
      champion.passive?.onHitMagicApRatio ||
      champion.passive?.onHitMagicBase ||
      mech?.targetMaxHpProcPct
  );

  // 1. Spell-Weaving Crit Casters (Smolder, Ezreal, Jhin, Lucian, Corki)
  if (hasCritToAbility || SPELL_WEAVING_CRIT_CASTER_IDS.has(cid)) {
    const isSmolder = cid === "smolder" || hasCritToAbility;
    if (isSmolder) {
      return {
        playstyleTag: "Spell-Weaving Crit Caster",
        summary:
          "Dragon Practice scales Q (Super Scorcher Breath) by +7.5% damage per 10% Crit Rate (up to +75%) and triggers Spellblade/on-hit. Prioritize Crit, Ability Haste, AD, and Sheen over Attack Speed or BORK/Black Cleaver.",
        abilityCasterWeight: 0.92,
        autoAttackWeight: 0.35,
        sheenAffinity: 0.85,
        critAffinity: 0.95,
        onHitAffinity: 0.15,
        resistScalingWeight: 0,
        hpScalingWeight: 0,
        burnAffinity,
        needsAttackSpeed: false,
        synergyTags: appendBurnSynergyTag(
          [
            "Crit-Scaling Q (Dragon Practice)",
            "Spellblade Weaving (Trinity / ER)",
            "Ability Haste & AD Caster",
          ],
          burnAffinity
        ),
        trapTags: [
          "Avoid Blade of the Ruined King (AS / On-Hit Trap)",
          "Avoid Black Cleaver (use Mortal Reminder / LDR)",
        ],
      };
    }
    return {
      playstyleTag: "Spell-Weaving Crit Caster",
      summary: `${champion.name} deals primary damage through low-cooldown AD/Crit spell rotations and Spellblade weaving rather than stationary Attack Speed DPS.`,
      abilityCasterWeight: 0.85,
      autoAttackWeight: cid === "lucian" || cid === "jhin" ? 0.55 : 0.4,
      sheenAffinity: cid === "jhin" ? 0.35 : 0.85,
      critAffinity: cid === "ezreal" ? 0.75 : 0.9,
      onHitAffinity: cid === "ezreal" ? 0.3 : 0.15,
      resistScalingWeight: 0,
      hpScalingWeight: 0,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "Spellblade Weaving",
          "Crit / AD Ability Scaling",
          "Ability Haste Burst",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Pure Attack Speed Zeal Stacking",
        "Avoid Non-Crit On-Hit Traps",
      ],
    };
  }

  // 2. Resist-Scaling Wardens & Vanguards (K'Sante, Ornn, Rammus, Malphite)
  const hasStrongResistScaling =
    hasResistPassive ||
    RESIST_WARDEN_IDS.has(cid) ||
    totalBonusArmorRatio + totalBonusMrRatio >= 0.35;
  if (hasStrongResistScaling && !HP_SCALING_BRUISER_TANK_IDS.has(cid)) {
    const isWarden = sub === "Warden" || cid === "ksante" || cid === "k_sante";
    return {
      playstyleTag: isWarden
        ? "Resist-Scaling Warden"
        : "Resist-Scaling Vanguard",
      summary: `${champion.name}'s Passive and abilities convert Bonus Armor & Magic Resist directly into damage and frontline mitigation. Prioritize Iceborn Gauntlet, Amaranth's Twinguard, and resist tank cores while avoiding zero-resist pure HP items.`,
      abilityCasterWeight: 0.7,
      autoAttackWeight: cid === "ksante" || cid === "k_sante" ? 0.45 : 0.25,
      sheenAffinity: cid === "ksante" || cid === "k_sante" ? 0.8 : 0.55,
      critAffinity: 0,
      onHitAffinity: cid === "ksante" || cid === "k_sante" ? 0.25 : 0.1,
      resistScalingWeight: 0.95,
      hpScalingWeight: 0,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "Bonus Armor & MR Ratios",
          "Iceborn Gauntlet + Twinguard Synergy",
          "Resist-Weighted EHP & Peel",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Warmog's Armor & Heartsteel (Pure HP without Resists)",
        "Avoid Raw AD / Crit Carry Items",
      ],
    };
  }

  // 3. AP/On-Hit Juggernauts & Hybrid Skirmishers (Volibear, Jax, etc.)
  // Volibear: only when his verified 7.3 kit is AP-weighted enough to be hybrid (calc/hybrid.ts);
  // GM games build him as an AD bruiser (Measured, owner screenshots).
  const voliHybrid = cid === "volibear" && isHybridChampion(champion);
  if (
    (cid !== "volibear" || voliHybrid) &&
    (voliHybrid || hasApToAs || (hasPassiveOnHit && hasPassiveAs) || cid === "jax")
  ) {
    const isVoli = voliHybrid || sub === "Juggernaut";
    if (isVoli) {
      return {
        playstyleTag: "AP/On-Hit Juggernaut",
        summary:
          "The Relentless Storm converts AP into Attack Speed (+20% AS per 100 AP) and chain-lightning magic on-hit damage, while W/E scale with Bonus HP, Total AD, and AP.",
        abilityCasterWeight: 0.65,
        autoAttackWeight: 0.85,
        sheenAffinity: 0.85,
        critAffinity: 0,
        onHitAffinity: 0.88,
        resistScalingWeight: 0.2,
        hpScalingWeight: 0.72,
        burnAffinity,
        needsAttackSpeed: true,
        synergyTags: appendBurnSynergyTag(
          [
            "AP -> Attack Speed & On-Hit Lightning",
            "Spellblade (Dusk & Dawn / Trinity)",
            "Bonus HP & Max-HP Shield Scaling",
          ],
          burnAffinity
        ),
        trapTags: [
          "Avoid Crit / Marksman Items",
          "Avoid Pure Lethality",
        ],
      };
    }
    return {
      playstyleTag: "AP/On-Hit Skirmisher",
      summary: `${champion.name} stacks Attack Speed and magic on-hit procs from passive/R alongside low-CD Spellblade weaving for extended dueling DPS.`,
      abilityCasterWeight: 0.6,
      autoAttackWeight: 0.9,
      sheenAffinity: 0.85,
      critAffinity: 0,
      onHitAffinity: 0.9,
      resistScalingWeight: cid === "jax" ? 0.25 : 0.1,
      hpScalingWeight: 0.35,
      burnAffinity,
      needsAttackSpeed: true,
      synergyTags: appendBurnSynergyTag(
        [
          "Stacked AS & Magic On-Hit",
          "Spellblade Weaving (Trinity / Dusk & Dawn)",
          "Hybrid AD/AP Skirmish Scaling",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Pure Crit Marksman Items",
        "Avoid Pure Lethality",
      ],
    };
  }

  // 4. AD-Combo Caster Divers (Renekton, Aatrox, Riven, Pantheon, Rhaast, Ambessa)
  const isPureAdDiver =
    AD_COMBO_CASTER_DIVER_IDS.has(cid) ||
    (sub === "Diver" &&
      !champion.isRanged &&
      totalBonusAdRatio + totalAdRatio >= 2.2 &&
      totalApRatio <= 0.35 &&
      !hasPassiveAs &&
      !hasPassiveOnHit &&
      minBasicCd >= 6);
  if (isPureAdDiver) {
    return {
      playstyleTag:
        sub === "Skirmisher"
          ? "AD-Combo Caster Skirmisher"
          : "AD-Combo Caster Diver",
      summary: `${champion.name} relies on high Bonus-AD ability combos rather than prolonged auto-attacks or low-CD Sheen spam. Prioritize Eclipse, Black Cleaver, Spear of Shojin, and Sundered Sky.`,
      abilityCasterWeight: 0.92,
      autoAttackWeight: 0.25,
      sheenAffinity: 0.1,
      critAffinity: 0,
      onHitAffinity: 0.1,
      resistScalingWeight: 0,
      hpScalingWeight: totalBonusHpRatio + totalMaxHpRatio > 0 ? 0.35 : 0.2,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "High Bonus-AD Ability Ratios",
          "Eclipse / Black Cleaver / Shojin Spike",
          "Bruiser Anti-Burst (Sterak's / Death's Dance)",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Trinity Force (Long Cooldowns / Low Sheen Uptime)",
        "Avoid Attack Speed & On-Hit Items",
      ],
    };
  }

  // 5. AD Artillery Casters (Jayce)
  const physShare = champion.damageProfile?.physical ?? 0;
  const totalAdAbility = totalBonusAdRatio + totalAdRatio;
  const adRatioShare =
    totalAdAbility + totalApRatio > 0
      ? totalAdAbility / (totalAdAbility + totalApRatio)
      : archetype === "ADFighter" ||
        archetype === "ADAssassin" ||
        archetype === "CritMarksman"
      ? 1
      : 0;
  const adAffinity = Math.max(physShare, adRatioShare);
  if (cid === "jayce" || (sub === "Artillery" && adAffinity >= 0.6)) {
    return {
      playstyleTag: "Artillery AD Caster / Lethality-Crit",
      summary: `${champion.name} deals primary burst through high bonus-AD ability poke and stance-swap combos, amplified by Hyper Charge 3-auto crit burst. Prioritize Lethality, Armor Penetration, Ability Haste, and AD-Crit burst while avoiding tank-wall HP items and attack-speed on-hit traps.`,
      abilityCasterWeight: 0.95,
      autoAttackWeight: 0.45,
      sheenAffinity: 0.25,
      critAffinity: 0.55,
      onHitAffinity: 0.1,
      resistScalingWeight: 0,
      hpScalingWeight: 0,
      burnAffinity,
      needsAttackSpeed: false,
      synergyTags: appendBurnSynergyTag(
        [
          "High Bonus AD Ratios",
          "Lethality & Armor Pen",
          "First Strike / Eclipse Poke",
          "Hyper Charge Crit Burst",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Tank-Wall / Warmog's Items",
        "Avoid Attack Speed / On-Hit (BORK)",
      ],
    };
  }

  // 6. Crit Melee Skirmishers (Yasuo, Yone, Tryndamere, Nilah)
  if (hasDoubleCrit) {
    return {
      playstyleTag: "Crit Melee Skirmisher",
      summary: `${champion.name}'s kit multiplies or scales directly with Critical Strike Chance and melee sustained DPS.`,
      abilityCasterWeight: 0.45,
      autoAttackWeight: 0.9,
      sheenAffinity: 0.25,
      critAffinity: 0.95,
      onHitAffinity: 0.3,
      resistScalingWeight: 0,
      hpScalingWeight: 0.1,
      burnAffinity,
      needsAttackSpeed: cid !== "nilah",
      synergyTags: appendBurnSynergyTag(
        [
          hasDoubleCrit ? "2x Crit Chance / Crit Amplification" : "Crit Duelist",
          "Melee Sustained DPS & Lifesteal",
        ],
        burnAffinity
      ),
      trapTags: [
        "Avoid Overcapping Crit Beyond 100%",
        "Avoid Pure AP / Enchanter Items",
      ],
    };
  }

  // 6. General Roster Formula
  const isOnHitAdc = ON_HIT_MARKSMAN_IDS.has(cid);
  const rawCaster =
    archetype === "APMage" ||
    archetype === "ADAssassin" ||
    archetype === "Enchanter"
      ? 0.9
      : archetype === "CritMarksman"
      ? isOnHitAdc
        ? 0.25
        : 0.4
      : clamp01((totalBonusAdRatio + totalApRatio) / 3.5);
  const rawAuto =
    archetype === "CritMarksman"
      ? 0.92
      : sub === "Skirmisher"
      ? 0.82
      : sub === "Juggernaut" || sub === "Diver"
      ? 0.58
      : 0.2;
  const sheenAffinity =
    archetype === "Enchanter" || archetype === "APMage"
      ? cid === "lich_bane" ||
        cid === "ekko" ||
        cid === "fizz" ||
        cid === "evelynn" ||
        cid === "akali" ||
        cid === "twisted_fate" ||
        cid === "twistedfate"
        ? 0.75
        : 0.25
      : minBasicCd <= 5.5 || hasOnHitAbility
      ? 0.75
      : sub === "Juggernaut" || sub === "Skirmisher" || sub === "Warden"
      ? 0.65
      : 0.35;
  const critAffinity =
    archetype === "CritMarksman"
      ? isOnHitAdc
        ? 0.55
        : 0.9
      : hasCritAbility
      ? 0.75
      : 0;
  const onHitAffinity = isOnHitAdc
    ? 0.9
    : hasPassiveOnHit || hasOnHitAbility
    ? 0.75
    : sub === "Skirmisher"
    ? 0.6
    : 0.15;
  const resistScalingWeight = clamp01(
    (totalBonusArmorRatio + totalBonusMrRatio) / 0.8 +
      (sub === "Vanguard" || sub === "Warden" ? 0.55 : 0)
  );
  const hpScalingWeight = clamp01(
    (totalBonusHpRatio + totalMaxHpRatio) / 0.2 +
      (champion.kitPassive?.selfShield?.maxHpRatio ? 0.35 : 0) +
      (HP_SCALING_BRUISER_TANK_IDS.has(cid) ? 0.55 : 0)
  );
  const needsAttackSpeed =
    rawAuto >= 0.75 || onHitAffinity >= 0.65 || hasPassiveAs;

  const magicShare = champion.damageProfile?.magic ?? 0;
  const apRatioShare =
    totalAdAbility + totalApRatio > 0
      ? totalApRatio / (totalAdAbility + totalApRatio)
      : archetype === "APMage" || archetype === "APBruiser"
      ? 1
      : 0;
  const apAffinity = Math.max(magicShare, apRatioShare);
  const isApBurstAssassin =
    AP_BURST_ASSASSIN_IDS.has(cid) ||
    (sub === "Assassin" && apAffinity >= 0.55);

  let playstyleTag = "Balanced Fighter";
  if (isApBurstAssassin) playstyleTag = "AP Burst Assassin";
  else if (archetype === "Enchanter") playstyleTag = "Utility Enchanter";
  else if (archetype === "VanguardTank") playstyleTag = "Frontline CC Vanguard";
  else if (archetype === "APBruiser") playstyleTag = "AP Drain / Skirmish Bruiser";
  else if (archetype === "APMage")
    playstyleTag = sub === "Battlemage" ? "Zone Battlemage" : sub === "Artillery" ? "Long-Range Artillery Mage" : "AP Burst Mage";
  else if (archetype === "ADAssassin") playstyleTag = "AD Lethality Assassin";
  else if (archetype === "CritMarksman")
    playstyleTag = isOnHitAdc ? "On-Hit Hypercarry Marksman" : "Crit Hypercarry Marksman";
  else if (sub === "Juggernaut") playstyleTag = "Frontline Brawl Juggernaut";
  else if (sub === "Diver") playstyleTag = "Backline Dive Fighter";
  else if (sub === "Skirmisher") playstyleTag = "Sustained Melee Skirmisher";

  const synergyTags: string[] = isApBurstAssassin
    ? [
        "High AP Burst Ratios",
        "Flat Magic Pen & Execute",
        "Electrocute / First Strike",
      ]
    : [];
  if (!isApBurstAssassin) {
    if (rawCaster >= 0.75) synergyTags.push("Ability Rotation & Haste");
    if (sheenAffinity >= 0.65) synergyTags.push("Spellblade Weaving");
    if (critAffinity >= 0.7) synergyTags.push("Critical Strike Scaling");
    if (onHitAffinity >= 0.65) synergyTags.push("On-Hit & Attack Speed");
    if (resistScalingWeight >= 0.5) synergyTags.push("Armor / MR Frontline EHP");
    if (hpScalingWeight >= 0.45) synergyTags.push("Bonus HP & Shield Ratios");
    if (burnAffinity >= 0.75) synergyTags.push("Burn / DoT Specialist");
    if (synergyTags.length === 0) synergyTags.push(`${archetype} Core Stats`);
  }

  const trapTags: string[] = isApBurstAssassin
    ? [
        "Avoid Long-Range Poke Items (Horizon Focus)",
        "Avoid Mana Items on Manaless Kits",
      ]
    : [];
  if (!isApBurstAssassin) {
    if (archetype === "APMage" || archetype === "APBruiser") {
      trapTags.push("Avoid Physical Armor Pen (Black Cleaver / Serylda's)");
    } else if (archetype === "ADFighter" && !isHybridChampion(champion)) {
      trapTags.push("Avoid Pure Crit / Lethality Glass-Cannon Traps");
    } else if (archetype === "VanguardTank") {
      trapTags.push("Avoid Zero-EHP Glass-Cannon Carry Items");
    } else if (archetype === "Enchanter") {
      trapTags.push("Avoid Selfish Solo-Carry Pen Items (Void Staff)");
    } else if (!needsAttackSpeed) {
      trapTags.push("Avoid Low-Synergy Attack Speed Items");
    }
  }

  return {
    playstyleTag,
    summary: `${champion.name} plays as a ${playstyleTag} (${champion.championClass ?? archetype}${sub ? ` · ${sub}` : ""}), scaling best with ${synergyTags.slice(0, 2).join(" and ").toLowerCase()}.`,
    abilityCasterWeight: isApBurstAssassin ? Math.max(0.9, rawCaster) : rawCaster,
    autoAttackWeight: rawAuto,
    sheenAffinity,
    critAffinity,
    onHitAffinity,
    resistScalingWeight,
    hpScalingWeight,
    burnAffinity,
    needsAttackSpeed,
    synergyTags,
    trapTags,
  };
}
