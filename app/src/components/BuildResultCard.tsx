import type { ChampionArchetype, EvaluationResult } from "../engine/types";

interface BuildResultCardProps {
  evaluation: EvaluationResult;
  archetype: ChampionArchetype;
  isSupportRole?: boolean;
}

function metricLabel(archetype: ChampionArchetype, isSupportRole: boolean): string {
  return isSupportRole || archetype === "Enchanter" || archetype === "VanguardTank"
    ? "Ally Peel/Heal"
    : "20-Min Est. Damage";
}

export function BuildResultCard({ evaluation, archetype, isSupportRole = false }: BuildResultCardProps) {
  const frontline = archetype === "VanguardTank";
  const support = isSupportRole || archetype === "Enchanter";
  const leadMetric = frontline
    ? `${evaluation.peelScore.toFixed(0)} Peel / ${evaluation.mitigationPct.toFixed(0)}% Mit.`
    : support
    ? `${evaluation.allyHealingAndShielding.toFixed(0)} H&S`
    : `${Math.round(evaluation.projected20MinDamage).toLocaleString()} dmg`;

  return (
    <div
      title={evaluation.roleBenchmarkSummary}
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
        gap: 6,
        marginTop: 8,
        padding: "7px 8px",
        border: "1px solid #334155",
        borderRadius: 6,
        background: "#111827",
        color: "#cbd5e1",
        fontSize: 10.5,
      }}
    >
      <span><strong style={{ color: "#38bdf8" }}>{metricLabel(archetype, isSupportRole)}</strong><br />{leadMetric}</span>
      <span><strong style={{ color: "#4ade80" }}>Combat Healing &amp; Shields</strong><br />{evaluation.effectiveCombatHealing.toFixed(0)} self • {evaluation.allyHealingAndShielding.toFixed(0)} ally</span>
      <span><strong style={{ color: "#fbbf24" }}>Proc vs. Multiplier</strong><br />{evaluation.directProcDamage.toFixed(0)} / {evaluation.statMultiplierDamage.toFixed(0)}</span>
      <span><strong style={{ color: "#f0abfc" }}>Role Impact Grade</strong><br />{evaluation.roleImpactGrade}</span>
    </div>
  );
}
