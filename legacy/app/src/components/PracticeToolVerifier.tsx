import { useState } from "react";
import type { EvaluationResult } from "../engine/types";

interface PracticeToolVerifierProps {
  evalA: EvaluationResult;
  evalB: EvaluationResult;
}

export function PracticeToolVerifier({
  evalA,
  evalB,
}: PracticeToolVerifierProps) {
  const [selectedBuild, setSelectedBuild] = useState<"A" | "B">("A");
  const [metricIndex, setMetricIndex] = useState<number>(0);
  const [observedDamage, setObservedDamage] = useState<string>("");

  const activeEval = selectedBuild === "A" ? evalA : evalB;

  const options = [
    { label: "Single Average Auto-Attack", predicted: activeEval.avgAutoDamage },
    { label: "Full Combo Burst", predicted: activeEval.comboBurst },
    ...activeEval.abilityBreakdown.map((ab) => ({
      label: ab.name,
      predicted: ab.damage,
    })),
  ];

  const chosen = options[Math.min(metricIndex, options.length - 1)];
  const observedNum = Number(observedDamage);
  const hasObservation =
    observedDamage.trim() !== "" && !Number.isNaN(observedNum) && observedNum > 0;

  // The game rounds every damage number UP to the next whole number (owner, 2026-12-05), so compare against that.
  const predictedShown = Math.ceil(chosen.predicted - 1e-9);
  const delta = hasObservation ? observedNum - predictedShown : 0;
  // A predicted 0 against a non-zero observation is a total miss, never a 0% error.
  const pctError = !hasObservation
    ? 0
    : predictedShown > 0
      ? (Math.abs(delta) / predictedShown) * 100
      : delta === 0
        ? 0
        : Infinity;
  // With a predicted 0 the absolute slack must not excuse a miss: only an exact 0 passes.
  const isPass = hasObservation && (predictedShown > 0 ? Math.abs(delta) <= 2 || pctError <= 1.5 : delta === 0);

  function diagnoseMismatch(): string {
    if (!hasObservation || isPass) return "";
    if (pctError > 25) {
      return "Large gap (>25%): Check ability rank index, Cannon/Hammer stance modifier, or whether a Crit/Spellblade proc triggered in Practice Tool.";
    }
    if (delta > 0) {
      return "In-game damage is HIGHER than predicted: Check if First Strike, Sudden Impact, Chain Assault, Cut Down, or Cannon first-auto Armor Shred procced on the dummy.";
    }
    return "In-game damage is LOWER than predicted: Verify Target Dummy Armor/MR (Wild Rift default dummy has 100 Armor / 100 MR) and check Patch 7.3g base AD / item AD tooltips in overrides.json.";
  }

  return (
    <section
      style={{
        marginTop: 28,
        padding: 16,
        border: "1px solid #334155",
        borderRadius: 8,
        background: "#1e293b",
      }}
    >
      <h2 style={{ marginTop: 0, fontSize: 18 }}>
        Practice Tool Damage Verification Panel
      </h2>
      <p style={{ marginTop: 0, fontSize: 13, color: "#cbd5e1" }}>
        Set your Target Dummy above to match Wild Rift's Practice Dummy (default: 100 Armor, 100 MR, 10,000 HP), cast one ability in-game, and paste the popup number below.
      </p>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <label>
          Build:{" "}
          <select
            value={selectedBuild}
            onChange={(e) => setSelectedBuild(e.target.value as "A" | "B")}
          >
            <option value="A">Build A</option>
            <option value="B">Build B</option>
          </select>
        </label>

        <label>
          Check:{" "}
          <select
            value={metricIndex}
            onChange={(e) => setMetricIndex(Number(e.target.value))}
          >
            {options.map((opt, idx) => (
              <option key={opt.label} value={idx}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          Observed In-Game Damage:{" "}
          <input
            type="number"
            placeholder="e.g. 412"
            value={observedDamage}
            onChange={(e) => setObservedDamage(e.target.value)}
            style={{ width: 100 }}
          />
        </label>
      </div>

      <div style={{ marginTop: 14, fontSize: 14 }}>
        <strong>Engine Predicted:</strong> {chosen.predicted.toFixed(1)} dmg (shown in game as {predictedShown})
        {hasObservation && (
          <>
            {" • "}
            <strong>Delta:</strong>{" "}
            {delta >= 0 ? "+" : ""}
            {delta.toFixed(1)} ({pctError.toFixed(2)}% error)
            {" • "}
            <span
              style={{
                padding: "2px 8px",
                borderRadius: 4,
                fontWeight: 700,
                background: isPass ? "#dcfce7" : "#fee2e2",
                color: isPass ? "#166534" : "#991b1b",
              }}
            >
              {isPass ? "CALIBRATED (PASS)" : "MISMATCH — CHECK TOOLTIP"}
            </span>
          </>
        )}
      </div>

      {hasObservation && !isPass && (
        <p style={{ marginBottom: 0, marginTop: 8, fontSize: 13, color: "#fbbf24" }}>
          <strong>Diagnostic Hint:</strong> {diagnoseMismatch()}
        </p>
      )}
    </section>
  );
}
