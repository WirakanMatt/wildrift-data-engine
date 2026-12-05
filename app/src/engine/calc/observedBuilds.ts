import observed from "../data/observed_builds_global73.json";

/**
 * Measured keystones from observed GM/Challenger games (owner screenshots,
 * Global 7.3; aggregated, no player data). On the Evidence Ladder, Measured
 * beats Modeled: the window model may rank another keystone higher, but the
 * observed choice is shown and the model's view is reported next to it.
 */
export interface MeasuredKeystone {
  keystoneId: string;
  games: number;
  source: string;
}

export function measuredKeystone(championId: string): MeasuredKeystone | undefined {
  const counts = new Map<string, number>();
  for (const b of observed.builds) {
    if (b.champion === championId && b.keystone) counts.set(b.keystone, (counts.get(b.keystone) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? { keystoneId: best[0], games: best[1], source: observed.source } : undefined;
}
