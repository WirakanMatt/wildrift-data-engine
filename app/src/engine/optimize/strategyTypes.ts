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
}

export interface HybridThreeWayComparison {
  adBuild: GeneratedStarterBuild;
  apBuild: GeneratedStarterBuild;
  hybridBuild: GeneratedStarterBuild;
}
