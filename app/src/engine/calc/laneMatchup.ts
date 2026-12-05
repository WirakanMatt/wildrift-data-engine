import { getSubclassMatchup } from "../taxonomy";
import type { Champion, LanePurchasePlan, LiveGameState, MatchupAdvantage, ThreatProfile } from "../types";
import { inferChampionArchetype } from "./archetype";

export type LaneScenarioCode = LanePurchasePlan["scenarioCode"];

export const COUNTERED_MELEE_IDS = new Set(["ambessa", "renekton", "jax", "riven", "camille", "irelia"]);

export const ARMOR_STACKING_JUGGERNAUT_IDS = new Set(["garen", "darius", "sett", "mordekaiser"]);

const AD_ASSASSIN_BOOT_IDS = new Set(["jayce", "zed", "talon", "khazix", "kha_zix", "kayn_shadow"]);

const AD_BRUISER_BOOT_IDS = new Set(["ambessa", "renekton", "riven", "aatrox", "lee_sin"]);

const AUTO_ATTACK_BOOT_IDS = new Set(["jax", "fiora", "vayne", "jinx", "kaisa", "kai_sa", "yasuo", "yone"]);

const AP_BOOT_IDS = new Set(["syndra", "ahri", "lux", "ekko", "diana", "gwen"]);

export function predictLaneMatchup(champion: Champion, enemyLaner: Champion | null): { edge: MatchupAdvantage; reason: string } {
  if (!enemyLaner) return { edge: "Even", reason: "No lane opponent selected; using the neutral curve." };
  const weight = getSubclassMatchup(champion, enemyLaner).weight;
  const edge = weight > 0.08 ? "Advantaged" : weight < -0.08 ? "Countered" : "Even";
  const reason = edge === "Countered"
    ? `${enemyLaner.name}'s ${enemyLaner.subclass ?? "lane profile"} punishes ${champion.name}'s trade pattern.`
    : edge === "Advantaged"
      ? `${champion.name}'s ${champion.subclass ?? "lane profile"} converts favorable trades into pressure.`
      : "Both kits have comparable trade windows; execution and wave state decide the lane.";
  return { edge, reason };
}

export function normalizedLiveState(state?: LiveGameState): "EvenOrAhead" | "Behind" {
  return state === "Behind" ? "Behind" : "EvenOrAhead";
}

export function selectLaneBootId(
  champion: Champion,
  enemyLaner: Champion | null,
  matchupEdge: MatchupAdvantage,
  liveGameState: LiveGameState = "EvenOrAhead",
  threat?: ThreatProfile
): string {
  const cid = champion.id.toLowerCase();
  const enemyMagicShare = enemyLaner?.damageProfile?.magic ?? threat?.enemyLaner?.magicShare ?? threat?.magicShare ?? 0.5;
  const enemyPhysicalShare = enemyLaner?.damageProfile?.physical ?? (1 - enemyMagicShare);
  const physical = enemyPhysicalShare >= 0.55 || enemyMagicShare < 0.42;
  const magic = enemyMagicShare >= 0.55 || enemyMagicShare >= 0.58;
  const heavyCc = (threat?.incomingBurst ?? 0) >= 3800 || threat?.enemyComposition === "DiveAssassin";
  const defensive = physical ? "armored_advance" : magic ? "chainlaced_crushers" : heavyCc ? "chainlaced_crushers" : "armored_advance";
  if (normalizedLiveState(liveGameState) === "Behind" || matchupEdge === "Countered") return defensive;
  if (AD_ASSASSIN_BOOT_IDS.has(cid)) return "armorcrusher_boots";
  if (AD_BRUISER_BOOT_IDS.has(cid)) return "immortal_treads";
  if (AUTO_ATTACK_BOOT_IDS.has(cid)) return "gunmetal_greaves";
  if (AP_BOOT_IDS.has(cid) || inferChampionArchetype(champion) === "APMage" || inferChampionArchetype(champion) === "APBruiser") return "spellslingers_shoes";
  return defensive;
}

export function getLaneScenarioCode(
  matchupEdge: MatchupAdvantage,
  liveGameState: LiveGameState = "EvenOrAhead"
): LaneScenarioCode {
  const normalized = normalizedLiveState(liveGameState);
  if (matchupEdge === "Even") return "EVEN_MATCHUP";
  return `${matchupEdge.toUpperCase()}_${normalized === "Behind" ? "BEHIND" : "AHEAD"}` as LaneScenarioCode;
}
