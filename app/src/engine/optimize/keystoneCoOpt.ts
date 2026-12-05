import { measuredKeystone } from "../calc/observedBuilds";
import {
  type WindowFocus,
  eligibleKeystones,
  evaluateKeystoneWindows,
  windowScore,
  windowWeights,
} from "../calc/keystoneWindows";
import type { BuildConfig, Champion, ChampionArchetype, Item, Rune, RunePage, TargetDummy, ThreatProfile } from "../types";

const TREES = ["Precision", "Domination", "Sorcery", "Resolve"] as const;
const DECISION_LEVEL = 15;

export interface KeystoneScore { keystoneId: string; score: number }

function minorsFor(allRunes: Rune[], tree: string, row?: number): Rune[] {
  return allRunes.filter((r) => r.slot === "minor" && r.tree === tree && (row === undefined || r.row === row));
}

/** A legal rune page for `keystone`: the current page if there is one (keystones are independent of the minor page). */
export function pageForKeystone(keystone: Rune, current: RunePage | undefined, allRunes: Rune[]): RunePage {
  // Measured (owner GM/Challenger games, Global 7.3): the keystone does not fix the
  // minor page's tree (e.g. Grasp of the Undying with Brutal / Last Stand / Legend: Haste).
  if (current) return current;
  const tree = keystone.tree ?? "Precision";
  const row = (n: 1 | 2 | 3) => minorsFor(allRunes, tree, n)[0]?.id ?? "";
  const secondaryTree = TREES.find((t) => t !== tree) ?? "Resolve";
  const secondaryOptions = minorsFor(allRunes, secondaryTree);
  return {
    primaryTree: tree as RunePage["primaryTree"],
    primaryRow1: row(1),
    primaryRow2: row(2),
    primaryRow3: row(3),
    secondaryTree: secondaryTree as RunePage["secondaryTree"],
    secondaryRune: secondaryOptions[0]?.id ?? "",
  };
}

function withKeystone(build: BuildConfig, keystone: Rune, page: RunePage): BuildConfig {
  // Dark Harvest stacks are banked souls; a fresh build starts with none.
  const stacks = keystone.id === "dark_harvest" ? 1 : keystone.maxStacks;
  return { ...build, keystoneId: keystone.id, keystoneStacks: stacks, runePage: page, minorRuneIds: undefined };
}

/**
 * Scores every eligible keystone on the same item build over the 2s/5s/10s
 * windows, relative to that build with no keystone. Pure math: no per-champion
 * or incumbent bonus.
 */
export function rankKeystones(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: WindowFocus,
  build: BuildConfig,
  allItems: Item[],
  allRunes: Rune[],
  target: TargetDummy,
  threat?: ThreatProfile
): KeystoneScore[] {
  const weights = windowWeights(archetype, focus);
  const reference = evaluateKeystoneWindows(champion, DECISION_LEVEL, { ...build, keystoneId: "none", keystoneStacks: 0 }, allItems, allRunes, target, threat, archetype);
  return eligibleKeystones(champion, archetype, allRunes)
    .map((keystone) => {
      const candidate = withKeystone(build, keystone, pageForKeystone(keystone, build.runePage, allRunes));
      const result = evaluateKeystoneWindows(champion, DECISION_LEVEL, candidate, allItems, allRunes, target, threat, archetype);
      return { keystoneId: keystone.id, score: windowScore(result, reference, weights) };
    })
    .sort((a, b) => b.score - a.score || a.keystoneId.localeCompare(b.keystoneId));
}

/** Window score of a complete build, relative to `referenceBuild` with no keystone. */
export function scoreBuildWindows(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: WindowFocus,
  build: BuildConfig,
  referenceBuild: BuildConfig,
  allItems: Item[],
  allRunes: Rune[],
  target: TargetDummy,
  threat?: ThreatProfile
): number {
  const reference = evaluateKeystoneWindows(champion, DECISION_LEVEL, { ...referenceBuild, keystoneId: "none", keystoneStacks: 0 }, allItems, allRunes, target, threat, archetype);
  const result = evaluateKeystoneWindows(champion, DECISION_LEVEL, build, allItems, allRunes, target, threat, archetype);
  return windowScore(result, reference, windowWeights(archetype, focus));
}

/**
 * Minors the window math cannot value (haste/attack-speed uptime beyond 10s is not
 * modeled), so the tuner never removes them once carried over (Heuristic).
 */
const LOCKED_MINORS = new Set(["legend_haste", "legend_alacrity"]);

/** One coordinate-descent pass over primary rows and the secondary rune (legal options only). */
export function tuneMinorRunes(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: WindowFocus,
  build: BuildConfig,
  allItems: Item[],
  allRunes: Rune[],
  target: TargetDummy,
  threat?: ThreatProfile
): BuildConfig {
  if (!build.runePage) return build;
  let best = build;
  let bestScore = scoreBuildWindows(champion, archetype, focus, best, build, allItems, allRunes, target, threat);
  const rows: Array<["primaryRow1" | "primaryRow2" | "primaryRow3", 1 | 2 | 3]> = [["primaryRow1", 1], ["primaryRow2", 2], ["primaryRow3", 3]];
  for (const [field, row] of rows) {
    if (LOCKED_MINORS.has(best.runePage![field])) continue;
    for (const option of minorsFor(allRunes, best.runePage!.primaryTree, row)) {
      if (option.id === best.runePage![field]) continue;
      const candidate = { ...best, runePage: { ...best.runePage!, [field]: option.id } };
      const score = scoreBuildWindows(champion, archetype, focus, candidate, build, allItems, allRunes, target, threat);
      if (score > bestScore + 1e-9) { best = candidate; bestScore = score; }
    }
  }
  for (const option of LOCKED_MINORS.has(best.runePage!.secondaryRune) ? [] : minorsFor(allRunes, best.runePage!.secondaryTree)) {
    if (option.id === best.runePage!.secondaryRune) continue;
    const candidate = { ...best, runePage: { ...best.runePage!, secondaryRune: option.id } };
    const score = scoreBuildWindows(champion, archetype, focus, candidate, build, allItems, allRunes, target, threat);
    if (score > bestScore + 1e-9) { best = candidate; bestScore = score; }
  }
  return best;
}

/**
 * Model resolution: window scores closer than this are inside the uncertainty
 * of the Estimated timing constants, so the template keystone is kept and the
 * result is flagged as a close call (Heuristic).
 */
export const KEYSTONE_CLOSE_CALL_MARGIN = 0.02;

export interface KeystoneDecision {
  build: BuildConfig;
  ranking: KeystoneScore[];
  /** True when the rule-based template keystone was replaced by the window-score winner. */
  changed: boolean;
  /** Set when the top keystones are within KEYSTONE_CLOSE_CALL_MARGIN of each other. */
  closeCall?: { runnerUpId: string; margin: number };
  /** Evidence for the chosen keystone: observed games (Measured), window math (Modeled) or template (Heuristic). */
  evidence: KeystoneEvidence;
  /** Number of observed games behind a Measured keystone. */
  observedGames?: number;
}

export type KeystoneEvidence = "Measured" | "Modeled" | "Heuristic";

/**
 * Keystone selection on the rule optimizer's items:
 * 1. rank all eligible keystones on those items over the 2s/5s/10s windows;
 * 2. swap to the winner only if it beats the template keystone by the close-call margin;
 * 3. tune minors only when the primary tree changed.
 *
 * Items are deliberately NOT re-optimized around the new keystone. An earlier
 * version did, and the durability term pulled bruisers into full-tank builds
 * (Irelia/Jax "Survive" -> Iceborn + Warmog's + Force of Nature) and broke the
 * threat-driven boot rules. Item re-optimization waits until item scoring is
 * validated against measured data (HANDOFF.md, Step 4).
 */
export function coOptimizeKeystone(
  champion: Champion,
  archetype: ChampionArchetype,
  focus: WindowFocus,
  ruleBuild: BuildConfig,
  allItems: Item[],
  allRunes: Rune[],
  target: TargetDummy,
  threat?: ThreatProfile
): KeystoneDecision {
  // Enchanter value (ally shields, heals, peel) is not modeled in the windows yet,
  // so their keystone stays on the template (docs/engine-spec.md open questions).
  if (archetype === "Enchanter") return { build: ruleBuild, ranking: [], changed: false, evidence: "Heuristic" };
  const ranking = rankKeystones(champion, archetype, focus, ruleBuild, allItems, allRunes, target, threat);
  const winner = allRunes.find((r) => r.id === ranking[0]?.keystoneId);
  const templateScore = ranking.find((k) => k.keystoneId === ruleBuild.keystoneId)?.score ?? 0;
  const margin = templateScore > 0 && ranking[0] ? ranking[0].score / templateScore - 1 : Infinity;
  const runnerUp = ranking.find((k) => k.keystoneId !== ranking[0]?.keystoneId);
  const closeCall = ranking[0] && runnerUp && ranking[0].score / runnerUp.score - 1 < KEYSTONE_CLOSE_CALL_MARGIN
    ? { runnerUpId: runnerUp.keystoneId, margin: ranking[0].score / runnerUp.score - 1 }
    : undefined;
  // Evidence Ladder: a keystone observed in GM/Challenger games (Measured) wins over the
  // window model (Modeled) for the Standard build. Other variants stay model-driven.
  const measured = focus === "Standard" ? measuredKeystone(champion.id) : undefined;
  const measuredRune = measured ? allRunes.find((r) => r.id === measured.keystoneId) : undefined;
  if (measured && measuredRune && ranking.some((k) => k.keystoneId === measuredRune.id)) {
    const build = measuredRune.id === ruleBuild.keystoneId
      ? ruleBuild
      : withKeystone(ruleBuild, measuredRune, pageForKeystone(measuredRune, ruleBuild.runePage, allRunes));
    return { build, ranking, changed: build.keystoneId !== ruleBuild.keystoneId, evidence: "Measured", observedGames: measured.games };
  }
  let chosen = ruleBuild;
  let evidence: KeystoneEvidence = "Heuristic";
  if (winner && winner.id !== ruleBuild.keystoneId && margin >= KEYSTONE_CLOSE_CALL_MARGIN) {
    chosen = withKeystone(ruleBuild, winner, pageForKeystone(winner, ruleBuild.runePage, allRunes));
    evidence = "Modeled";
  } else if (winner && winner.id === ruleBuild.keystoneId) {
    evidence = "Modeled";
  }
  // Most minor runes are only partly modeled, so the template's expert minors are
  // kept whenever the primary tree is unchanged. Minors are tuned by window math
  // only for a page the template never built (new primary tree).
  const treeChanged = chosen.runePage?.primaryTree !== ruleBuild.runePage?.primaryTree;
  const tuned = treeChanged ? tuneMinorRunes(champion, archetype, focus, chosen, allItems, allRunes, target, threat) : chosen;
  return { build: tuned, ranking, changed: tuned.keystoneId !== ruleBuild.keystoneId, closeCall, evidence };
}
