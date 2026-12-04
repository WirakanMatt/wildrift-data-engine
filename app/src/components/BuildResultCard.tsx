import { useMemo, useState } from "react";
import { evaluateBuild } from "../engine/calculator";
import { swapFlexPivot, type GeneratedStarterBuild } from "../engine/optimizer";
import type { Champion, ChampionArchetype, EvaluationResult, Item, Rune, TargetDummy, ThreatProfile } from "../engine/types";
import { EvidenceBadge } from "./EvidenceBadge";
import { GameIcon } from "./GameIcon";

interface BuildResultCardProps {
  evaluation: EvaluationResult;
  archetype: ChampionArchetype;
  isSupportRole?: boolean;
  starterBuild?: GeneratedStarterBuild;
  champion?: Champion;
  items?: Item[];
  runes?: Rune[];
  target?: TargetDummy;
  threat?: ThreatProfile;
}

function metricLabel(archetype: ChampionArchetype, isSupportRole: boolean): string {
  return isSupportRole || archetype === "Enchanter" || archetype === "VanguardTank"
    ? "Ally Peel/Heal"
    : "20-Min Est. Damage";
}

export function BuildResultCard({ evaluation, archetype, isSupportRole = false, starterBuild, champion, items, runes, target, threat }: BuildResultCardProps) {
  const [selectedPivotKey, setSelectedPivotKey] = useState<string | null>(null);
  const selectedPivot = starterBuild?.flexPivots.find((pivot) => `${pivot.slotIndex}-${pivot.itemId}` === selectedPivotKey);
  const liveEvaluation = useMemo(() => {
    if (!selectedPivot || !starterBuild || !champion || !items || !runes || !target || !threat) return evaluation;
    return evaluateBuild(champion, 15, swapFlexPivot(starterBuild.build, selectedPivot), items, runes, target, threat);
  }, [champion, evaluation, items, runes, selectedPivot, starterBuild, target, threat]);
  const itemMap = useMemo(() => new Map((items ?? []).map((item) => [item.id, item])), [items]);
  const displayedItemIds = selectedPivot && starterBuild
    ? swapFlexPivot(starterBuild.build, selectedPivot).itemIds
    : starterBuild?.build.itemIds ?? [];
  const currentEvaluation = liveEvaluation;
  const estimate = champion?.englishVerified === true ? "" : "~";
  const frontline = archetype === "VanguardTank";
  const support = isSupportRole || archetype === "Enchanter";
  const leadMetric = frontline
    ? `${currentEvaluation.peelScore.toFixed(0)} Peel / ${estimate}${currentEvaluation.mitigationPct.toFixed(0)}% Mit.`
    : support
    ? `${currentEvaluation.allyHealingAndShielding.toFixed(0)} H&S`
    : `${Math.round(currentEvaluation.projected20MinDamage).toLocaleString()} dmg`;

  return (
    <div
      className="telemetry-card"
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
      <div style={{ gridColumn: "1 / -1" }}><EvidenceBadge label="Modeled" /></div>
      {starterBuild && <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6, marginBottom: 3 }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", color: "#38bdf8", fontWeight: 800, letterSpacing: ".04em" }}>LOCKED CORE <span style={{ color: "#64748b", fontWeight: 500, letterSpacing: 0 }}>Slots 1–3</span></div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{displayedItemIds.slice(0, 3).map((id, index) => <GameIcon key={`core-${id}-${index}`} src={itemMap.get(id)?.icon} alt={itemMap.get(id)?.name ?? id} size={30} />)}</div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", color: "#fbbf24", fontWeight: 800, letterSpacing: ".04em", marginTop: 3 }}>SITUATIONAL FLEX <span style={{ color: "#64748b", fontWeight: 500, letterSpacing: 0 }}>Slots 4–6</span></div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{displayedItemIds.slice(3, 6).map((id, index) => <GameIcon key={`flex-${id}-${index}`} src={itemMap.get(id)?.icon} alt={itemMap.get(id)?.name ?? id} size={30} />)}</div>
        {starterBuild.flexPivots.length > 0 && <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 3 }}>{starterBuild.flexPivots.map((pivot) => {
          const key = `${pivot.slotIndex}-${pivot.itemId}`;
          const active = selectedPivotKey === key;
          return <button key={key} type="button" onClick={() => setSelectedPivotKey(active ? null : key)} title={pivot.reason} style={{ minHeight: 27, padding: "3px 7px", borderRadius: 999, cursor: "pointer", fontSize: 10, color: active ? "#fef3c7" : "#cbd5e1", background: active ? "#854d0e" : "#172033", border: `1px solid ${active ? "#fbbf24" : "#475569"}` }}>{pivot.scenarioLabel} · Build Score {estimate}{pivot.wpaDeltaPct >= 0 ? "+" : ""}{pivot.wpaDeltaPct.toFixed(1)}</button>;
        })}</div>}
        {selectedPivot && <div style={{ color: "#fde68a", fontSize: 10 }}>{selectedPivot.itemName} replaces Slot {selectedPivot.slotIndex + 1}: {selectedPivot.reason}</div>}
      </div>}
      <span><strong style={{ color: "#38bdf8" }}>{metricLabel(archetype, isSupportRole)}</strong><br />{estimate}{leadMetric}<i className="telemetry-bar" style={{ width: `${Math.min(100, currentEvaluation.projected20MinDamage / 800)}%` }} /></span>
      <span><strong style={{ color: "#4ade80" }}>Combat Healing &amp; Shields</strong><br />{estimate}{currentEvaluation.effectiveCombatHealing.toFixed(0)} self • {estimate}{currentEvaluation.allyHealingAndShielding.toFixed(0)} ally<i className="telemetry-bar telemetry-bar-green" style={{ width: `${Math.min(100, currentEvaluation.allyHealingAndShielding / 8)}%` }} /></span>
      <span><strong style={{ color: "#fbbf24" }}>Proc vs. Multiplier</strong><br />{estimate}{currentEvaluation.directProcDamage.toFixed(0)} / {estimate}{currentEvaluation.statMultiplierDamage.toFixed(0)}<i className="telemetry-bar telemetry-bar-gold" style={{ width: `${Math.min(100, currentEvaluation.statMultiplierDamage / 35)}%` }} /></span>
      <span><strong style={{ color: "#f0abfc" }}>Role Impact Grade</strong><br />{estimate}{currentEvaluation.roleImpactGrade}<i className="telemetry-bar telemetry-bar-pink" style={{ width: `${Math.min(100, currentEvaluation.weightedEHP / 80)}%` }} /></span>
    </div>
  );
}
