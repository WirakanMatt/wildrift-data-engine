import type { BuildConfig, BuildExplanation, ChampionArchetype, EvaluationResult, FlexPivot } from "../types";

export type StrategyFocus = "Standard" | "Burst" | "SustainedDPS" | "Survivability";

export interface GeneratedStarterBuild {
  id: string;
  label: string;
  focus: StrategyFocus;
  archetype: ChampionArchetype;
  description: string;
  build: BuildConfig;
  evaluation: EvaluationResult;
  flexPivots: FlexPivot[];
  explanation?: BuildExplanation;
  /** Window-score ranking of every eligible keystone on this build (pure math, highest first). */
  keystoneRanking?: Array<{ keystoneId: string; score: number }>;
  /** Top two keystones within the 2% model margin: show both (owner decision). */
  closeCall?: { runnerUpId: string; margin: number };
  /** Evidence behind the keystone (Measured = observed GM/Challenger games). */
  keystoneEvidence?: "Measured" | "Modeled" | "Heuristic";
  /** Observed games behind a Measured keystone. */
  observedGames?: number;
}

export interface HybridThreeWayComparison {
  adBuild: GeneratedStarterBuild;
  apBuild: GeneratedStarterBuild;
  hybridBuild: GeneratedStarterBuild;
}

/**
 * "rules" (default): rule-guided item search + window-math keystone.
 * "math" (experimental): rule-free item and keystone search; Enchanters still use rules.
 */
export type BuildEngine = "rules" | "math";
