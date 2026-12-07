import type { BuildConfig, BuildPurchaseStep, Champion, Item, LanePurchasePlan, LiveGameState, MatchupAdvantage, ThreatProfile } from "../types";
import { aggregateStats } from "./aggregateStats";
import { inferChampionArchetype } from "./archetype";
import { ARMOR_STACKING_JUGGERNAUT_IDS, COUNTERED_MELEE_IDS, type LaneScenarioCode, getLaneScenarioCode, normalizedLiveState, predictLaneMatchup, selectLaneBootId } from "./laneMatchup";

export function generateLanePurchasePlan(
  champion: Champion,
  enemyLaner: Champion | null,
  build: BuildConfig,
  items: Item[],
  threat: ThreatProfile
): LanePurchasePlan {
  const matchupEdge: MatchupAdvantage = threat.matchupEdge ?? predictLaneMatchup(champion, enemyLaner).edge;
  const liveState: LiveGameState = threat.liveGameState ?? "EvenOrAhead";
  const scenarioCode = getLaneScenarioCode(matchupEdge, liveState);
  const behind = normalizedLiveState(liveState) === "Behind";
  const enemyMagic = Boolean(enemyLaner?.championClass === "Mage" || (enemyLaner?.damageProfile?.magic ?? 0) > 0.55 || (threat.enemyLaner?.magicShare ?? 0) > 0.55);
  const archetype = inferChampionArchetype(champion);
  const levelFour = aggregateStats(champion, 4, [], undefined, 0);
  const physicalWeight = enemyMagic ? 0.25 : 0.75;
  const magicWeight = 1 - physicalWeight;
  const baseEhp = levelFour.maxHP * (1 + (physicalWeight * levelFour.armor + magicWeight * levelFour.mr) / 100);
  const resistEhp = levelFour.maxHP * (1 + (physicalWeight * levelFour.armor + magicWeight * (levelFour.mr + 20)) / 100);
  const hpEhpGain = (150 * (1 + (physicalWeight * levelFour.armor + magicWeight * levelFour.mr) / 100) / Math.max(1, baseEhp)) * 100;
  const mantleGain = (resistEhp / Math.max(1, baseEhp) - 1) * 100;
  const offensiveBase = Math.max(220, levelFour.totalAD * 0.65 + (archetype === "APMage" ? 80 : 0));
  const adDamageGain = 12 / offensiveBase * 100;
  const apDamageGain = 25 / offensiveBase * 100;
  const defensiveName = enemyMagic ? "Null-Magic Mantle" : "Health Crystal";
  const defensiveEhpGain = enemyMagic ? mantleGain : hpEhpGain;
  const defensiveDamageGain = enemyMagic ? 0 : hpEhpGain * 0.08;
  const offensiveName = archetype === "APMage" ? "Amplifying Tome" : "Long Sword";
  const offensiveDamageGain = archetype === "APMage" ? apDamageGain : adDamageGain;
  const offensiveEhpGain = 0;
  const defensiveWins = behind || scenarioCode === "COUNTERED_AHEAD";
  const optionA = { name: defensiveName, cost: 500, ehpGainPct: Number(defensiveEhpGain.toFixed(1)), dmgGainPct: Number(defensiveDamageGain.toFixed(1)), verdict: defensiveWins ? "Buy now: crosses the next all-in survival threshold." : "Hold as the defensive pivot if the lane turns." };
  const optionB = { name: offensiveName, cost: 500, ehpGainPct: offensiveEhpGain, dmgGainPct: Number(offensiveDamageGain.toFixed(1)), verdict: defensiveWins ? "Delay: damage does not prevent the next lethal window." : "Buy now: converts the matchup edge into pressure." };
  const firstRecallComparison = { optionA, optionB, winner: defensiveWins ? defensiveName : offensiveName };
  const names = new Map(items.map((item) => [item.id, item.name]));
  const itemName = (id: string) => names.get(id) ?? id.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
  const bootUpgrade = selectLaneBootId(champion, enemyLaner, matchupEdge, liveState, threat);
  const coreIds = Array.from(new Set(build.itemIds)).filter((id) => !["boots", "plated_steelcaps", "mercurys_treads", "armorcrusher_boots", "armored_advance", "chainlaced_crushers", "spellslingers_shoes", "immortal_treads", "gunmetal_greaves"].includes(id));
  const specialCounteredBuild = Boolean(enemyLaner && COUNTERED_MELEE_IDS.has(champion.id.toLowerCase()) && ARMOR_STACKING_JUGGERNAUT_IDS.has(enemyLaner.id.toLowerCase()) && matchupEdge === "Countered");
  const orderedCoreIds = specialCounteredBuild
    ? ["eclipse", ["deaths_dance", "seryldas_grudge"].find((id) => coreIds.includes(id)), "steraks_gage", ...coreIds]
      .filter((id): id is string => Boolean(id))
      .filter((id, index, all) => all.indexOf(id) === index && !(id === "black_cleaver" && all.includes("seryldas_grudge")))
    : coreIds;
  const finalCoreIds = Array.from(new Set(orderedCoreIds));
  const phases: BuildPurchaseStep["phase"][] = ["Starter & First Recall (500g-1000g)", "Component Bridge (1100g-1300g)", "Boot Spike", "Core Item 1", "Core Item 2", "Boot Spike", "Core Item 3", "Situational Slot 4"];
  const componentFor = (id?: string): { id?: string; name: string } => {
    if (!id) return { name: "Save for Core Item 1" };
    const componentMap: Record<string, Array<[string, string]>> = {
      eclipse: [["serrated_dirk", "Serrated Dirk (1,000g)"]], youmuus_ghostblade: [["serrated_dirk", "Serrated Dirk (1,000g)"]],
      trinity_force: [["sheen", "Sheen (900g)"]], dusk_and_dawn: [["sheen", "Sheen (900g)"]], iceborn_gauntlet: [["sheen", "Sheen (900g)"]],
      black_cleaver: [["phage", "Phage (1,100g)"]], riftmaker: [["hextech_alternator", "Hextech Alternator (1,100g)"]], rabadons_deathcap: [["blasting_rod", "Blasting Rod (1,200g)"]],
      void_staff: [["fiendish_codex", "Fiendish Codex (900g)"]], spellslingers_shoes: [["fiendish_codex", "Fiendish Codex (900g)"]],
    };
    const component = componentMap[id]?.[0];
    return component ? { id: component[0], name: component[1] } : { name: `${itemName(id)} components` };
  };
  const bridge = componentFor(finalCoreIds[0]);
  const rawIds = [undefined, bridge.id, "boots", finalCoreIds[0], finalCoreIds[1], bootUpgrade, finalCoreIds[2], finalCoreIds[3]];
  const seenStepIds = new Set<string>();
  const ids = rawIds.map((id) => {
    if (!id || seenStepIds.has(id)) return undefined;
    seenStepIds.add(id);
    return id;
  });
  const costs = [500, 1100, 500, 0, 0, 1000, 0, 0];
  const steps = phases.map((phase, index) => {
    const id = ids[index];
    const name = index === 0 ? firstRecallComparison.winner : index === 1 ? bridge.name : id ? itemName(id) : "Save for next component";
    const ehp = index === 0 && defensiveWins ? defensiveEhpGain : 0;
    const dmg = index === 0 && !defensiveWins ? offensiveDamageGain : 0;
    return { stepNumber: index + 1, phase, itemName: name, itemId: id, goldCost: costs[index], ehpGainPct: Number(ehp.toFixed(1)), damageGainPct: Number(dmg.toFixed(1)), reason: index === 0 ? `Level 4 math: ${name} adds ${ehp.toFixed(1)}% EHP versus ${dmg.toFixed(1)}% rotation damage, so it ${defensiveWins ? "survives the next trade" : "maximizes kill pressure"}.` : index === 2 ? `Boot timing reduces the dominant ${enemyMagic ? "magic" : "physical"} threat before the first completed core.` : `Step ${index + 1} preserves the ${behind ? "stabilization" : "power-curve"} path while spending gold toward ${name}.` };
  });
  const titles: Record<LaneScenarioCode, string> = { ADVANTAGED_AHEAD: "Advantaged Matchup · Playing Ahead", ADVANTAGED_BEHIND: "Advantaged Matchup · Behind Early — Stabilize Mode", COUNTERED_AHEAD: "Countered Matchup · Playing Ahead — Protect the Shutdown", COUNTERED_BEHIND: "Countered Matchup · Playing Behind", EVEN_MATCHUP: "Even Matchup · Build the Reliable Curve" };
  return { scenarioCode, scenarioTitle: titles[scenarioCode], scenarioSummary: `${matchupEdge} theoretical edge combined with ${liveState.toLowerCase()} live gold state. First recall favors ${firstRecallComparison.winner} under the Level 4 EHP/damage model.`, firstRecallComparison, steps };
}
