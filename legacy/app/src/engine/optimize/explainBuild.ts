import { analyzeChampionKit, inferChampionArchetype } from "../calculator";
import type { BuildConfig, BuildExplanation, Champion, EvaluationResult, Item, Rune, TargetDummy, ThreatProfile } from "../types";
import { SHEEN_CORE_IDS } from "./idSets";

export const ANTI_HEAL_ITEM_IDS = new Set([
  "mortal_reminder",
  "morellonomicon",
  "thornmail",
  "chempunk_chainsword",
]);

function formatItemLabel(id: string, itemMap?: Map<string, Item>): string {
  const found = itemMap?.get(id);
  if (found) return found.name;
  return id
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatRuneLabel(id: string, runes?: Rune[]): string {
  const found = runes?.find((r) => r.id === id);
  if (found) return found.name;
  return id
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Generates concrete, item-specific build explanations referencing kit synergies,
 * threat adaptations, power spikes, and rune synergy.
 */
export function explainBuild(
  champion: Champion,
  build: BuildConfig,
  evaluation: EvaluationResult,
  targetDummy: TargetDummy,
  threat: ThreatProfile,
  label?: string,
  items?: Item[],
  runes?: Rune[]
): BuildExplanation {
  const itemMap = items ? new Map(items.map((it) => [it.id, it])) : undefined;
  const kit = analyzeChampionKit(champion);
  const archetype = evaluation.archetype ?? inferChampionArchetype(champion);
  const itemIds = build.itemIds ?? [];
  const itemNames = itemIds.map((id) => formatItemLabel(id, itemMap));

  const slot1Name = itemNames[0] ?? "Slot 1 Core";
  const slot2Name = itemNames[1] ?? "Slot 2 Follow-up";
  const bootId = itemIds[5];
  const bootName = bootId ? formatItemLabel(bootId, itemMap) : "No Slot 6 Boots";
  const keystoneName = formatRuneLabel(build.keystoneId || "conqueror", runes);
  const buildScore = evaluation.wpa?.wpaPoints ?? 0;
  const estimate = champion.englishVerified === true ? "" : "~";
  const scoreLabel = `Build Score ${estimate}${buildScore >= 0 ? "+" : ""}${buildScore.toFixed(1)}`;

  const headline = `${label ? `${label} — ` : ""}${champion.name} (${kit.playstyleTag}, ${scoreLabel})`;

  // Core synergy (Slots 1-2 + kit)
  const hasSheen = itemIds.slice(0, 2).some((id) => SHEEN_CORE_IDS.has(id) || id === "lich_bane");
  const hasCritCore = itemIds.slice(0, 3).some((id) => {
    const it = itemMap?.get(id);
    return (it?.stats.critChance ?? 0) > 0 || id === "infinity_edge" || id === "stormrazor" || id === "bloodthirster";
  });
  const hasMrTankCore = itemIds.some((id) =>
    ["hollow_radiance", "abyssal_mask", "force_of_nature", "kaenic_rookern", "amaranths_twinguard"].includes(id)
  );

  let coreSynergy = "";
  if (archetype === "Enchanter") {
    coreSynergy = `${slot1Name} + ${slot2Name} maximize ${champion.name}'s Heal & Shield output (${evaluation.healShieldPerSec.toFixed(0)} H&S/s) and team utility (Peel ${evaluation.peelScore.toFixed(0)}, Impact ${evaluation.teamImpactScore.toFixed(0)}).`;
  } else if (hasSheen) {
    coreSynergy = `${slot1Name} + ${slot2Name} anchor a Spellblade/Ability Haste core (${evaluation.stats.abilityHaste} AH), amplifying ${champion.name}'s ${kit.playstyleTag.toLowerCase()} pattern (${kit.synergyTags.slice(0, 2).join(" & ") || "ability-auto weaving"}).`;
  } else if (hasCritCore) {
    coreSynergy = `${slot1Name} into ${slot2Name} accelerates ${champion.name}'s crit scaling (${Math.round(evaluation.stats.critChance * 100)}% crit, ${(evaluation.stats.critMultiplier * 100).toFixed(0)}% crit dmg) for ${evaluation.autoDps.toFixed(0)} sustained DPS.`;
  } else if (hasMrTankCore && archetype === "VanguardTank") {
    coreSynergy = `${slot1Name} + ${slot2Name} build frontline durability (${evaluation.weightedEHP.toFixed(0)} weighted EHP) and peel (${evaluation.peelScore.toFixed(0)}) while scaling ${champion.name}'s resist/HP ratios.`;
  } else {
    coreSynergy = `${slot1Name} + ${slot2Name} establish ${champion.name}'s core stat profile (${evaluation.comboBurst.toFixed(0)} combo burst, ${evaluation.autoDps.toFixed(0)} auto DPS) aligned with ${kit.synergyTags[0] ?? champion.subclass ?? archetype}.`;
  }

  const waveAuditNotes: Record<string, string> = {
    aatrox: "Armor penetration lets Q healing scale from post-mitigation damage; pair Serylda's/Black Cleaver with Death's Dance or Sterak's.",
    renekton: "Black Cleaver/Serylda's by Slot 3 improves Q healing against armor; Sterak's and Death's Dance preserve the second rotation.",
    jax: "Spellblade autos double-weave with Jax's R passive burst; Riftmaker or Sundered Sky converts that tempo into sustain.",
    gnar: "Fleet spacing supports Mini form while attack speed and Black Cleaver amplify two-hit Hyper procs; Mega form still values Sterak's.",
    irelia: "Patch 7.3g base AD/Q buffs favor Trinity or Dusk and Dawn into bruiser sustain and attack-speed follow-through.",
    garen: "Black Cleaver shreds armor for E's AD scaling; Trinity, Sterak's, and Death's Dance protect the spin-and-execute pattern.",
    volibear: "Dusk and Dawn/Trinity Spellblade plus Riftmaker or Sterak's supports AP-to-AS, on-hit lightning, and frontline healing.",
    yasuo: "Infinity Edge plus one second crit item reaches the two-item 100% crit conversion; Death's Dance or Wit's End follows for skirmish durability.",
    yone: "Two crit items are capped deliberately so Infinity Edge damage transitions into Guardian Angel, Death's Dance, or Wit's End rather than wasted crit.",
    kayn_rhaast: "Rhaast uses Eclipse/Black Cleaver/Sundered Sky into Death's Dance or Sterak's so post-mitigation Q healing scales through armor.",
    kayn_shadow: "Shadow Assassin uses Youmuu's/Opportunity/Serylda's/Edge of Night for lethality and percent-pen flank burst with First Strike or Electrocute.",
    akali: "Infinity Orb plus Lich Bane and Rabadon's amplify dash-to-empowered-auto burst; Nashor's Tooth is blocked for the pure burst profile.",
    zed: "Lethality, Serylda's, and Sudden Impact/Electrocute keep the mark-pop rotation front-loaded without bruiser Cleaver dilution.",
    gwen: "Riftmaker or Void Staff follows AP burst pieces so repeated Q/R needle damage and mist healing remain effective into MR.",
    jayce: "Muramana Shock plus Serylda's/LDR percent penetration creates the ranged gate burst; Spear of Shojin is deliberately reserved for Smolder.",
    kaisa: "Blade/Terminus with Runaan's or Guinsoo's accelerates passive stacks while hybrid AP preserves Q/W/E evolution thresholds.",
    vayne: "Blade and Terminus amplify Silver Bolts while Runaan's spreads hit cadence; Lethal Tempo supports the three-hit shred cycle.",
    smolder: "Muramana, percent penetration, and Spear of Shojin accelerate Q stack farming and empowered spell weaving while on-hit/Runaan's traps stay blocked.",
    jinx: "Infinity Edge plus a 50–75% crit floor scales rockets and minigun uptime before defensive boots or lifesteal.",
    zyra: "Blackfire Torch plus Liandry's and Rylai's keeps plants and roots inside a double-burn slow zone; Nashor's Tooth is blocked.",
    brand: "Blackfire/Liandry burn stacks with Rylai's slow so Brand's passive and ultimate keep ticking through grouped targets.",
    sylas: "Riftmaker/Rod/Cosmic haste and Lich Bane improve stolen-ultimate and empowered-auto rotations; Iceborn and Malignance are blocked.",
    galio: "Kaenic, Abyssal Mask, Force of Nature, and Amaranth's convert MR into shield/taunt durability while preserving magic damage.",
    ksante: "Amaranth's and balanced armor/MR are prioritized for resist-scaling abilities before pure HP; Warmog's is not allowed to crowd out resists.",
    leona: "Bulwark in Slot 1 leads into Zeke's/Protector's and tank resistances; Aftershock or Ice Overlord turns Zenith Blade/ultimate entry into peel.",
    soraka: "Talisman in Slot 1 leads into Heal & Shield Power and haste; Warmog's remains the intentional HP threshold exception for Starcall sustain.",
    lulu: "Talisman, Harmonic Echo, Ardent, and Staff amplify Pix trades and ally shields while Aery/Revitalize convert casts into carry protection.",
    senna: "Black Mist Scythe in Slot 1 supports adaptive poke and Fleet/Aery spacing, followed by catcher utility and ranged damage scaling.",
  };
  const waveAudit = waveAuditNotes[champion.id.toLowerCase()];

  // Threat adaptation
  const apPct = Math.round((threat.magicShare ?? 0.5) * 100);
  const adPct = 100 - apPct;
  const antiHealEquipped = itemIds.filter((id) => {
    const it = itemMap?.get(id);
    return ANTI_HEAL_ITEM_IDS.has(id) || Boolean(it?.utilityTags?.includes("Anti-Heal"));
  });
  const antiHealNames = antiHealEquipped.map((id) => formatItemLabel(id, itemMap));
  const survivalText = evaluation.survivesBurst
    ? `survives ${threat.incomingBurst} incoming burst with ${evaluation.hpAfterEnemyBurst.toFixed(0)} HP left`
    : `is vulnerable to ${threat.incomingBurst} burst (${evaluation.hpAfterEnemyBurst.toFixed(0)} HP deficit)`;
  const antiHealText = threat.hasHeavyHealing
    ? antiHealNames.length > 0
      ? ` Anti-Heal is covered via ${antiHealNames.join(", ")}.`
      : " Warning: enemy heavy healing is active without an Anti-Heal item."
    : "";
  const threatAdaptation = `Tailored for ${adPct}% AD / ${apPct}% AP threats (${threat.enemyComposition ?? "Balanced"}): ${bootName} in Slot 6 plus ${evaluation.weightedEHP.toFixed(0)} weighted EHP ${survivalText}.${antiHealText}`;

  // Power curve note
  const capstoneNames = itemIds
    .slice(2, 5)
    .map((id) => formatItemLabel(id, itemMap))
    .join(", ");
  const penNote =
    targetDummy.armor >= 140 || targetDummy.mr >= 95
      ? `Includes armor/MR penetration (${Math.round(evaluation.stats.percentArmorPen * 100)}% AR / ${Math.round(evaluation.stats.percentMagicPen * 100)}% MR pen) to cut through ${targetDummy.armor} AR / ${targetDummy.mr} MR targets.`
      : `Optimized for ${targetDummy.maxHP} HP (${targetDummy.armor} AR / ${targetDummy.mr} MR) targets with smooth 1–2 item tempo.`;
  const powerCurveNote = `Spikes early on ${slot1Name} → ${slot2Name}, then scales into ${capstoneNames || "late-game capstones"} before completing ${bootName}. ${penNote}`;

  // Rune synergy
  const runeSynergy = `${keystoneName} reinforces ${champion.name}'s ${kit.playstyleTag.toLowerCase()} pattern.`;
  const kitEdge = hasSheen
    ? `${slot1Name}'s Spellblade follows ${champion.name}'s ability weave for repeated empowered hits.`
    : waveAudit
      ? waveAudit.split(";")[0].replace(/\.$/, "") + "."
      : `${keystoneName} amplifies ${kit.synergyTags[0] ?? "the primary ability rotation"} through this item profile.`;

  const keyTakeaways: string[] = [
    `Core Spike: ${slot1Name} + ${slot2Name} unlock ${kit.playstyleTag.toLowerCase()} tempo and ${evaluation.stats.abilityHaste} ability haste.`,
    `Kit Edge: ${kitEdge}`,
    `Matchup / Boot Call: ${bootName} and the defensive slot ${evaluation.survivesBurst ? "hold through" : "cover"} ${threat.incomingBurst} incoming burst.`,
  ];

  return {
    headline,
    coreSynergy,
    threatAdaptation,
    powerCurveNote,
    runeSynergy,
    keyTakeaways,
  };
}
