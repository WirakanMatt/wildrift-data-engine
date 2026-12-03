import type {
  CNMetaRankRow,
  Champion,
  DraftCompRadar,
  DraftMatchupSummary,
  DraftRole,
  WildRiftMatchupDatabase,
} from "./types";
import { evaluateDraftMatchup, getAntiDiveBonus, getArchetypeEdge, getChampionDraftVector } from "./draftEvaluator";
import { lookupRoleMatchup } from "./matchups";

export interface DraftEvaluationOptions {
  targetRole?: DraftRole;
  metaRows?: CNMetaRankRow[];
  comfortChampionIds?: string[];
  matchupDb?: WildRiftMatchupDatabase | null;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function radarForTeam(picks: (Champion | null)[], metaRows?: CNMetaRankRow[]): DraftCompRadar {
  const vectors = picks.filter((pick): pick is Champion => pick !== null).map((pick) => getChampionDraftVector(pick, metaRows));
  if (vectors.length === 0) {
    return { physicalMagicBalance: 50, frontlineDurability: 0, hardCcAndEngage: 0, sustainedDps: 0, scalingTempo: 50 };
  }
  const avg = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const physical = avg(vectors.map((vector) => vector.adShare));
  const balance = 1 - Math.max(0, Math.abs(physical - 0.5) - 0.3) / 0.2;
  const frontline = avg(vectors.map((vector) => vector.frontline));
  const engage = avg(vectors.map((vector) => vector.engage));
  const late = avg(vectors.map((vector) => vector.late));
  const sustained = avg(vectors.map((vector) => {
    const carry = vector.adShare >= 0.55 || vector.apShare >= 0.55 ? 18 : 8;
    return carry + vector.late * 18 + (vector.frontline >= 1.5 ? 5 : 0);
  }));
  return {
    physicalMagicBalance: Math.round(clamp(balance * 100, 0, 100)),
    frontlineDurability: Math.round(clamp(frontline / 2.2 * 100, 0, 100)),
    hardCcAndEngage: Math.round(clamp(engage / 2.4 * 100, 0, 100)),
    sustainedDps: Math.round(clamp(sustained, 0, 100)),
    scalingTempo: Math.round(clamp(late / 2.6 * 100, 0, 100)),
  };
}

function baselineWinRate(picks: (Champion | null)[], metaRows?: CNMetaRankRow[]): number {
  const rates = picks.flatMap((pick) => {
    if (!pick) return [];
    const row = metaRows?.find((candidate) => candidate.championId === pick.id && candidate.rankTier === "diamond_plus")
      ?? metaRows?.find((candidate) => candidate.championId === pick.id);
    const rate = row?.winRate ?? pick.cnRankStats?.winRate;
    return rate === undefined ? [] : [rate];
  });
  return rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : 50;
}

function radarEdge(blue: DraftCompRadar, red: DraftCompRadar): number {
  return (blue.frontlineDurability - red.frontlineDurability) * 0.025
    + (blue.hardCcAndEngage - red.hardCcAndEngage) * 0.02
    + (blue.sustainedDps - red.sustainedDps) * 0.015
    + (blue.scalingTempo - red.scalingTempo) * 0.01;
}

function addRecommendationDeltas(summary: DraftMatchupSummary, comfortIds: Set<string>, matchupDb?: WildRiftMatchupDatabase | null, lane?: DraftRole, enemyLanerId?: string): DraftMatchupSummary {
  const ally = summary.ally;
  const enemy = summary.enemy;
  const recommendations = summary.recommendations.map((recommendation) => {
    const vector = getChampionDraftVector(recommendation.champion);
    let delta = 0;
    const impactTags: string[] = [];
    if (ally.physicalPct >= 75 && vector.apShare >= 0.6) { delta += 3.4; impactTags.push("Fixes Full-AD Comp"); }
    if (enemy.dominantArchetype === "Dive" && vector.peel >= 2) { delta += 2.4; impactTags.push("+2.4% vs Enemy Dive"); }
    if (enemy.dominantArchetype === "Poke / Siege" && vector.engage >= 2) { delta += 2.2; impactTags.push("Closes Poke Range"); }
    if (ally.totals.engage >= 3 && vector.peel >= 2) { delta += 1.5; impactTags.push("Chains CC with Ally"); }
    if (ally.totals.frontline <= 3 && vector.frontline >= 2) { delta += 2.2; impactTags.push("Adds Frontline"); }
    if (comfortIds.has(recommendation.champion.id)) { delta += 1.8; impactTags.push("Comfort Pick"); }
    const laneMatchup = matchupDb && lane && enemyLanerId ? lookupRoleMatchup(matchupDb, lane, recommendation.champion.id, enemyLanerId) : null;
    const empiricalDelta = laneMatchup ? laneMatchup.winRateDelta * 0.25 : 0;
    const factors = laneMatchup ? { ...recommendation.factors, laneCounter: Number((recommendation.factors.laneCounter + empiricalDelta).toFixed(1)) } : recommendation.factors;
    const totalScore = laneMatchup ? Number(Object.values(factors).reduce((sum, points) => sum + points, 0).toFixed(1)) : recommendation.totalScore;
    if (laneMatchup && laneMatchup.bucket === "advantageous") impactTags.push(`+${laneMatchup.winRateDelta.toFixed(1)}% Lane Counter`);
    return { ...recommendation, factors, totalScore, laneMatchup: laneMatchup ?? undefined, winProbDeltaPct: Number((delta + empiricalDelta).toFixed(1)), impactTags: impactTags.slice(0, 3) };
  });
  return { ...summary, recommendations: recommendations.sort((a, b) => b.totalScore - a.totalScore) };
}

export function evaluateDraft(
  bluePicks: (Champion | null)[],
  redPicks: (Champion | null)[],
  allChampions: Champion[],
  options: DraftEvaluationOptions = {}
): DraftMatchupSummary {
  const comfortIds = new Set(options.comfortChampionIds ?? []);
  const base = evaluateDraftMatchup(
    bluePicks,
    redPicks,
    options.targetRole ?? "Mid",
    allChampions,
    options.metaRows,
    comfortIds
  );
  const blueRadar = radarForTeam(bluePicks, options.metaRows);
  const redRadar = radarForTeam(redPicks, options.metaRows);
  const blueCount = bluePicks.filter(Boolean).length;
  const redCount = redPicks.filter(Boolean).length;
  const metaEdge = (baselineWinRate(bluePicks, options.metaRows) - baselineWinRate(redPicks, options.metaRows)) * 0.7;
  const triangleEdge = base.triangleAdvantage === "Even" ? 0
    : getArchetypeEdge(base.ally.dominantArchetype, base.enemy.dominantArchetype) * 1.6;
  const skewPenalty = (physical: number, magic: number, count: number) => {
    const skew = Math.max(physical, magic);
    return count >= 3 && skew >= 80 ? clamp(4.5 + (skew - 80) * .25, 4.5, 7) : 0;
  };
  const damageEdge = skewPenalty(base.enemy.physicalPct, base.enemy.magicPct, redCount)
    - skewPenalty(base.ally.physicalPct, base.ally.magicPct, blueCount);
  const peelEdge = getAntiDiveBonus(bluePicks, redPicks) - getAntiDiveBonus(redPicks, bluePicks);
  const rawBlue = 50 + (blueCount - redCount) * 0.35 + metaEdge + radarEdge(blueRadar, redRadar) + triangleEdge + damageEdge + peelEdge;
  const blueWinProbPct = Number(clamp(rawBlue, 32, 68).toFixed(1));
  return addRecommendationDeltas({
    ...base,
    blueWinProbPct,
    redWinProbPct: Number((100 - blueWinProbPct).toFixed(1)),
    compRadar: { blue: blueRadar, red: redRadar },
  }, comfortIds, options.matchupDb, options.targetRole ?? "Mid", redPicks[ROLES.indexOf(options.targetRole ?? "Mid")]?.id ?? undefined);
}

const ROLES: DraftRole[] = ["Solo", "Jungle", "Mid", "Duo", "Support"];
