import type { ChampionRoleMatchups, MatchupLane, WildRiftMatchupDatabase } from "./types";

export const matchupVerdicts = {
  hardCounter: "Risky",
  even: "Even",
  advantageous: "Strong",
  unlisted: "Even",
} as const;

export function getRoleMatchupProfile(db: WildRiftMatchupDatabase | null | undefined, lane: MatchupLane, championId: string): ChampionRoleMatchups | null {
  return db?.roles?.[lane]?.[championId] ?? null;
}

export function lookupRoleMatchup(db: WildRiftMatchupDatabase | null | undefined, lane: MatchupLane, userChampionId: string, enemyChampionId: string) {
  const profile = getRoleMatchupProfile(db, lane, userChampionId);
  if (!profile) return null;
  const buckets = [
    ["hardCounter" as const, profile.hardCounters],
    ["even" as const, profile.evenMatchups],
    ["advantageous" as const, profile.advantageousMatchups],
  ] as const;
  for (const [bucket, entries] of buckets) {
    const entry = entries.find((candidate) => candidate.championId === enemyChampionId);
    if (entry) return { bucket, winRateDelta: entry.winRateDelta, reason: entry.reason };
  }
  return { bucket: "unlisted" as const, winRateDelta: 0, reason: "No calibrated matchup row is listed for this lane." };
}
