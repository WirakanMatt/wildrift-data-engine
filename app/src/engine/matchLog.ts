import type { Champion, ThreatProfile } from "./types";
import { evaluateDraft } from "./draft";
import { getChampionDraftVector } from "./draftEvaluator";
import { ENGINE_20M_DAMAGE_BASELINES } from "./calculator";
import { SEED_MATCHES } from "./seedMatches";

export type MatchRole = "Solo" | "Jungle" | "Mid" | "Duo" | "Support";
export type MatchQueue = "Ranked" | "Legendary Ranked" | "Normal";
export type CalibrationBucket = "Marksman" | "Mage" | "Fighter" | "Slayer" | "Tank" | "Enchanter" | "Catcher";

export interface PlayerMatchRow {
  team: "blue" | "red"; role: MatchRole; summonerName: string; championId: string; isMe?: boolean;
  kills: number; deaths: number; assists: number; gold: number; damageDealt: number; damageTaken: number;
  healingAndShielding: number; killParticipationPct?: number; itemIds: string[]; keystoneId?: string;
  goldDiffAt10m?: number; itemProcBreakdown?: Record<string, number>;
}
export interface LoggedMatch {
  id: string; playedAt: string; patch: string; queue: MatchQueue; durationMinutes: number; result: "WIN" | "LOSS";
  blueScore: number; redScore: number; myTeam: "blue" | "red"; myRole: MatchRole; myChampionId: string;
  players: PlayerMatchRow[]; source: "seed" | "screenshot_ocr" | "manual_json"; parseWarnings?: string[]; notes?: string;
}
export interface SubclassCalibrationRow {
  bucket: CalibrationBucket; sampleSize: number; empirical20mDamage: number; empirical20mHealShield: number;
  engineBaseline20mDamage: number; damageMultiplier: number; driftPct: number;
}
export interface CalibrationProfile {
  enabled: boolean; totalMatches: number; totalPlayerSamples: number; medianDurationMinutes: number;
  medianGoldByRole: Record<MatchRole, number>; earlyGameSlotBias: number;
  byBucket: Record<CalibrationBucket, SubclassCalibrationRow>;
}
export interface DraftBacktestResult {
  matchId: string; predictedWinProbPct: number; predictedFavored: boolean; actualResult: "WIN" | "LOSS";
  predictionCorrect: boolean; allyArchetype: string; enemyArchetype: string; keyDiagnostic: string;
  missingPicks: number;
}
export interface PersonalChampionMastery {
  championId: string; games: number; wins: number; winRatePct: number; avgKills: number; avgDeaths: number;
  avgAssists: number; kda: number; avgGoldPerMin: number; avg20mDamage: number; suggestedTier: "S" | "A" | "B";
}

const STORAGE_KEY = "wr_match_history_v1";
const BUCKETS: CalibrationBucket[] = ["Marksman", "Mage", "Fighter", "Slayer", "Tank", "Enchanter", "Catcher"];
const ROLE_ORDER: MatchRole[] = ["Solo", "Jungle", "Mid", "Duo", "Support"];
const normalizeId = (id: string) => id.toLowerCase().trim().replace(/^k_sante$/, "ksante").replace(/^kai_sa$/, "kaisa");
const median = (values: number[]) => { const a = values.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };

function isMatch(value: unknown): value is LoggedMatch {
  const x = value as LoggedMatch;
  return !!x && typeof x === "object" && typeof x.id === "string" && Array.isArray(x.players) && x.players.length === 10;
}

const matchSignature = (match: LoggedMatch) => JSON.stringify([
  match.queue, Math.round(match.durationMinutes * 10), match.result, match.blueScore, match.redScore,
]);
const isSeed = (match: LoggedMatch) => match.source === "seed" || match.id.startsWith("seed_");

export function deduplicateMatches(matches: LoggedMatch[]): LoggedMatch[] {
  const real = matches.filter((match) => !isSeed(match));
  const byId = new Map<string, LoggedMatch>();
  for (const match of real.length ? real : matches) {
    byId.delete(match.id);
    byId.set(match.id, match);
  }
  return [...new Map([...byId.values()].map((match) => [matchSignature(match), match])).values()];
}

function readStorage(key: string): unknown {
  try { return JSON.parse(window.localStorage.getItem(key) ?? "null"); } catch { return null; }
}

function storedHistory() {
  const raw = readStorage(STORAGE_KEY);
  const data = raw as { matches?: unknown; deleted?: string[]; hideSeeds?: boolean } | null;
  const values = Array.isArray(raw) ? raw : data?.matches;
  return {
    matches: Array.isArray(values) ? values.filter(isMatch) : [],
    deleted: new Set(Array.isArray(data?.deleted) ? data.deleted : []),
    hideSeeds: data?.hideSeeds === true,
  };
}

export function loadMatchHistory(): LoggedMatch[] {
  const stored = storedHistory();
  const raw = readStorage("wr_latest_match_log_import");
  const values = Array.isArray(raw) ? raw : (raw as { matches?: unknown } | null)?.matches ?? [raw];
  const imported = Array.isArray(values) ? values.filter(isMatch) : [];
  const history = [...imported, ...stored.matches];
  const hideSeeds = stored.hideSeeds || history.some((match) => !isSeed(match));
  const visible = hideSeeds ? history.filter((match) => !isSeed(match)) : [...SEED_MATCHES, ...history];
  return deduplicateMatches(visible).filter((match) => !stored.deleted.has(matchSignature(match)));
}

export function saveMatchHistory(matches: LoggedMatch[], removed?: LoggedMatch, clearSeeds = false): void {
  const stored = storedHistory();
  const deduped = deduplicateMatches(matches);
  for (const match of deduped) stored.deleted.delete(matchSignature(match));
  if (removed) stored.deleted.add(matchSignature(removed));
  const hideSeeds = stored.hideSeeds || clearSeeds || deduped.some((match) => !isSeed(match))
    || Boolean(removed && !isSeed(removed));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ matches: deduped, deleted: [...stored.deleted], hideSeeds }));
  } catch { /* browser storage unavailable */ }
}

export function clearDuplicateSeeds(matches: LoggedMatch[]): LoggedMatch[] {
  const next = deduplicateMatches(matches.filter((match) => !isSeed(match)));
  saveMatchHistory(next, undefined, true);
  return next;
}

const championAliases: Record<string, string[]> = {
  kayn: ["kayn_shadow", "kayn_rhaast", "rhaast"],
  kayn_shadow: ["kayn", "kayn_rhaast", "rhaast"],
  rhaast: ["kayn_rhaast", "kayn"],
  kayn_rhaast: ["rhaast", "kayn"],
};

export function resolveMatchChampion<T>(id: string, catalog: ReadonlyMap<string, T>): T | undefined {
  const key = normalizeId(id);
  return catalog.get(key) ?? championAliases[key]?.map((alias) => catalog.get(alias)).find((value) => value !== undefined);
}

export function validateAndNormalizeMatchImport(raw: unknown, validChampionIds: Set<string>, validItemIds: Set<string>): { matches: LoggedMatch[]; errors: string[] } {
  const errors: string[] = [];
  const knownChampions = new Map([...validChampionIds].map((id) => [normalizeId(id), id]));
  const canonical = (id: string) => resolveMatchChampion(id, knownChampions) ?? normalizeId(id);
  const values = Array.isArray(raw) ? raw : (raw && typeof raw === "object" && Array.isArray((raw as { matches?: unknown[] }).matches) ? (raw as { matches: unknown[] }).matches : [raw]);
  const matches = values.flatMap((value, index) => {
    if (!isMatch(value)) { errors.push(`Match ${index + 1}: expected a match with exactly 10 players.`); return []; }
    const match = JSON.parse(JSON.stringify(value)) as LoggedMatch;
    match.source ??= "manual_json";
    match.myChampionId = canonical(match.myChampionId);
    match.players = match.players.map((player) => ({ ...player, championId: canonical(player.championId), itemIds: (player.itemIds ?? []).map(normalizeId) }));
    const warnings = [...(match.parseWarnings ?? [])];
    for (const player of match.players) {
      if (!validChampionIds.has(player.championId)) warnings.push(`Unknown champion ID: ${player.championId}`);
      for (const item of player.itemIds) if (validItemIds.size && !validItemIds.has(item)) warnings.push(`Unknown item ID: ${item}`);
    }
    if (!validChampionIds.has(match.myChampionId)) warnings.push(`Unknown player champion ID: ${match.myChampionId}`);
    if (warnings.length) match.parseWarnings = Array.from(new Set(warnings));
    return [match];
  });
  return { matches, errors };
}

function bucketFor(champion: Champion): CalibrationBucket {
  if (champion.subclass === "Enchanter") return "Enchanter";
  if (champion.subclass === "Catcher") return "Catcher";
  if (champion.championClass === "Tank" || ["Vanguard", "Warden"].includes(champion.subclass ?? "")) return "Tank";
  if (champion.championClass === "Marksman" || champion.subclass === "Marksman") return "Marksman";
  if (champion.championClass === "Mage" || ["Burst", "Battlemage", "Artillery"].includes(champion.subclass ?? "")) return "Mage";
  if (champion.championClass === "Slayer" || ["Assassin", "Skirmisher"].includes(champion.subclass ?? "")) return "Slayer";
  return "Fighter";
}

const baseline: Record<CalibrationBucket, number> = ENGINE_20M_DAMAGE_BASELINES;

export function computeCalibrationProfile(matches: LoggedMatch[], champions: Champion[], enabled: boolean): CalibrationProfile {
  const champMap = new Map(champions.map((c) => [normalizeId(c.id), c]));
  const damage = Object.fromEntries(BUCKETS.map((b) => [b, [] as number[]])) as Record<CalibrationBucket, number[]>;
  const heals = Object.fromEntries(BUCKETS.map((b) => [b, [] as number[]])) as Record<CalibrationBucket, number[]>;
  const gold = Object.fromEntries(ROLE_ORDER.map((r) => [r, [] as number[]])) as Record<MatchRole, number[]>;
  for (const match of matches) for (const player of match.players) {
    const champ = resolveMatchChampion(player.championId, champMap); if (!champ) continue;
    const b = bucketFor(champ); const factor = 20 / Math.max(8, match.durationMinutes);
    damage[b].push(player.damageDealt * factor); heals[b].push(player.healingAndShielding * factor); gold[player.role].push(player.gold);
  }
  const byBucket = Object.fromEntries(BUCKETS.map((bucket) => {
    const sampleSize = damage[bucket].length; const empirical = median(damage[bucket]);
    const raw = empirical > 0 ? empirical / baseline[bucket] : 1; const multiplier = Math.max(0.55, Math.min(1.45, 1 + (raw - 1) * sampleSize / (sampleSize + 8)));
    return [bucket, { bucket, sampleSize, empirical20mDamage: Math.round(empirical), empirical20mHealShield: Math.round(median(heals[bucket])), engineBaseline20mDamage: baseline[bucket], damageMultiplier: Number(multiplier.toFixed(3)), driftPct: Number(((empirical / baseline[bucket] - 1) * 100 || 0).toFixed(1)) }];
  })) as Record<CalibrationBucket, SubclassCalibrationRow>;
  return { enabled, totalMatches: matches.length, totalPlayerSamples: matches.reduce((n, m) => n + m.players.length, 0), medianDurationMinutes: median(matches.map((m) => m.durationMinutes)), medianGoldByRole: Object.fromEntries(ROLE_ORDER.map((r) => [r, median(gold[r])])) as Record<MatchRole, number>, earlyGameSlotBias: matches.length ? matches.filter((m) => m.durationMinutes < 18).length / matches.length : 0, byBucket };
}

export function runDraftBacktest(matches: LoggedMatch[], champions: Champion[]): { rows: DraftBacktestResult[]; hitRatePct: number; favoredWinRatePct: number; unfavoredWinRatePct: number } {
  const map = new Map(champions.map((c) => [normalizeId(c.id), c]));
  const rows = matches.map((match) => {
    const picks = (team: PlayerMatchRow["team"]) => match.players.filter((p) => p.team === team)
      .map((p) => resolveMatchChampion(p.championId, map) ?? null);
    const allyPicks = picks(match.myTeam);
    const enemyPicks = picks(match.myTeam === "blue" ? "red" : "blue");
    const missingPicks = 10 - [...allyPicks, ...enemyPicks].filter(Boolean).length;
    const { ally, enemy, triangleAdvantage, blueWinProbPct: probability } = evaluateDraft(allyPicks, enemyPicks, champions);
    const favored = probability > 50;
    const actualWin = match.result === "WIN";
    let keyDiagnostic = ally.gapAlerts[0] ?? `Ally physical damage share ${Math.round(ally.physicalPct)}% · Enemy ${Math.round(enemy.physicalPct)}%.`;
    if (missingPicks > 0) keyDiagnostic = `Partial draft prediction · ${missingPicks} unresolved picks.`;
    else if (ally.dominantArchetype === "Dive" && enemy.totals.frontline >= 4 && enemy.totals.peel >= 4) keyDiagnostic = "Enemy double-frontline/peel choked melee dive";
    else if (match.durationMinutes >= 22 && favored && !actualWin && enemy.lateScore > ally.lateScore) keyDiagnostic = "Late-game flip against scaling backline";
    else if (enemy.physicalPct >= 75) keyDiagnostic = "Enemy drafted heavy AD — armor stacking win-con";
    else if (ally.physicalPct >= 75) keyDiagnostic = "Ally heavy AD risk";
    else if (triangleAdvantage === "Ally") keyDiagnostic = `Ally ${ally.dominantArchetype} counters Enemy ${enemy.dominantArchetype}`;
    else if (triangleAdvantage === "Enemy") keyDiagnostic = `Enemy ${enemy.dominantArchetype} counters Ally ${ally.dominantArchetype}`;
    return { matchId: match.id, predictedWinProbPct: probability, predictedFavored: favored, actualResult: match.result, predictionCorrect: favored === actualWin, allyArchetype: ally.dominantArchetype, enemyArchetype: enemy.dominantArchetype, keyDiagnostic, missingPicks };
  });
  const complete = rows.filter((row) => row.missingPicks === 0 && row.predictedWinProbPct !== 50);
  const favored = complete.filter((r) => r.predictedFavored);
  const unfavored = complete.filter((r) => !r.predictedFavored);
  return {
    rows,
    hitRatePct: complete.length ? complete.filter((r) => r.predictionCorrect).length / complete.length * 100 : 0,
    favoredWinRatePct: favored.length ? favored.filter((r) => r.actualResult === "WIN").length / favored.length * 100 : 0,
    unfavoredWinRatePct: unfavored.length ? unfavored.filter((r) => r.actualResult === "WIN").length / unfavored.length * 100 : 0,
  };
}

export function derivePersonalMastery(matches: LoggedMatch[]): PersonalChampionMastery[] {
  const grouped = new Map<string, LoggedMatch["players"]>(); for (const m of matches) for (const p of m.players.filter((x) => x.isMe)) grouped.set(p.championId, [...(grouped.get(p.championId) ?? []), p]);
  return Array.from(grouped, ([championId, rows]) => { const wins = rows.filter((p) => p.team === matches.find((m) => m.players.includes(p))?.myTeam && matches.find((m) => m.players.includes(p))?.result === "WIN").length; const avg = (f: (p: PlayerMatchRow) => number) => rows.reduce((s, p) => s + f(p), 0) / rows.length; const kda = (avg((p) => p.kills) + avg((p) => p.assists)) / Math.max(1, avg((p) => p.deaths)); const winRatePct = wins / rows.length * 100; return { championId, games: rows.length, wins, winRatePct, avgKills: avg((p) => p.kills), avgDeaths: avg((p) => p.deaths), avgAssists: avg((p) => p.assists), kda, avgGoldPerMin: avg((p) => p.gold) / Math.max(1, median(matches.map((m) => m.durationMinutes))), avg20mDamage: avg((p) => p.damageDealt), suggestedTier: winRatePct >= 60 && rows.length >= 2 ? "S" : winRatePct >= 50 ? "A" : "B" } as PersonalChampionMastery; });
}

export function buildThreatProfileFromEnemyTeam(enemyChampionIds: string[], champions: Champion[]): ThreatProfile {
  const catalog = new Map(champions.map((c) => [normalizeId(c.id), c]));
  const enemies = enemyChampionIds.map((id) => resolveMatchChampion(id, catalog)).filter((c): c is Champion => Boolean(c));
  const vectors = enemies.map((c) => getChampionDraftVector(c)); const physicalShare = vectors.length ? vectors.reduce((s, v) => s + v.adShare, 0) / vectors.length : 0.5; const magicShare = 1 - physicalShare;
  const incomingBurst = Math.round(enemies.reduce((s, c) => s + (c.subclass === "Assassin" || c.subclass === "Burst" ? 1100 : c.championClass === "Marksman" ? 650 : 500), 0));
  const armorPen = enemies.filter((c) => c.subclass === "Assassin" || c.championClass === "Marksman").length / Math.max(1, enemies.length) * 0.15;
  const magicPen = enemies.filter((c) => c.championClass === "Mage").length / Math.max(1, enemies.length) * 0.15;
  const frontline = enemies.filter((c) => c.championClass === "Tank" || c.subclass === "Warden" || c.subclass === "Vanguard").length;
  return { label: "Logged enemy composition", physicalShare, magicShare, incomingBurst, enemyArmorPenPct: Number(armorPen.toFixed(3)), enemyMagicPenPct: Number(magicPen.toFixed(3)), enemyComposition: frontline >= 2 ? "HeavyFrontline" : enemies.filter((c) => c.subclass === "Assassin").length >= 2 ? "DiveAssassin" : physicalShare > 0.7 || magicShare > 0.7 ? "PokeKite" : "Balanced", hasHeavyHealing: enemies.some((c) => ["soraka", "sona", "nami", "vladimir"].includes(c.id)), hasHeavyShields: enemies.some((c) => ["lulu", "sona", "seraphine", "karma"].includes(c.id)) };
}
