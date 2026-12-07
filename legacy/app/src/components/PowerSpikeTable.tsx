import { useState } from "react";
import { computePowerSpikes } from "../engine/spikes";
import type { BuildConfig, Champion, Item, Rune, TargetDummy } from "../engine/types";

interface PowerSpikeTableProps {
  champion: Champion;
  buildA: BuildConfig;
  buildB: BuildConfig;
  items: Item[];
  runes: Rune[];
  targetDummy: TargetDummy;
}

export function PowerSpikeTable({
  champion,
  buildA,
  buildB,
  items,
  runes,
  targetDummy,
}: PowerSpikeTableProps) {
  const [scaleByPhase, setScaleByPhase] = useState(true);

  const stages = computePowerSpikes(
    champion,
    buildA,
    buildB,
    items,
    runes,
    targetDummy,
    scaleByPhase
  );

  return (
    <section style={{ marginTop: 28 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 18 }}>
          1-, 2-, and 3-Item Power Spike Comparison
        </h2>
        <label style={{ fontSize: 13 }}>
          <input
            type="checkbox"
            checked={scaleByPhase}
            onChange={(e) => setScaleByPhase(e.target.checked)}
          />{" "}
          Auto-scale enemy Armor/HP by game stage
        </label>
      </div>

      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          textAlign: "left",
          fontSize: 15,
        }}
      >
        <thead>
          <tr style={{ borderBottom: "2px solid #475569", background: "#1e293b" }}>
            <th style={{ padding: "12px 14px" }}>Stage (Lv)</th>
            <th style={{ padding: "12px 14px" }}>Target Armor / HP</th>
            <th style={{ padding: "12px 14px" }}>Build A Burst (DPS)</th>
            <th style={{ padding: "12px 14px" }}>Build B Burst (DPS)</th>
            <th style={{ padding: "12px 14px" }}>Burst Winner</th>
            <th style={{ padding: "12px 14px" }}>Burst / 1k Gold (A vs B)</th>
          </tr>
        </thead>
        <tbody>
          {stages.map((s) => {
            const diff = s.evalB.comboBurst - s.evalA.comboBurst;
            const pct =
              s.evalA.comboBurst > 0 ? (diff / s.evalA.comboBurst) * 100 : 0;
            const winner =
              Math.abs(pct) < 1.5
                ? "Tie"
                : diff > 0
                ? `Build B (+${pct.toFixed(1)}%)`
                : `Build A (+${Math.abs(pct).toFixed(1)}%)`;

            return (
              <tr key={s.label} style={{ borderBottom: "1px solid #334155" }}>
                <td style={{ padding: "12px 14px", fontWeight: 600 }}>
                  {s.label} (Lv {s.level})
                </td>
                <td style={{ padding: "12px 14px", color: "#cbd5e1", fontSize: 14 }}>
                  {s.dummy.armor} AR / {s.dummy.maxHP} HP
                </td>
                <td style={{ padding: "12px 14px" }}>
                  <strong>{s.evalA.comboBurst.toFixed(0)}</strong>{" "}
                  <span style={{ color: "#94a3b8", fontSize: 13 }}>
                    ({s.evalA.autoDps.toFixed(0)} DPS)
                  </span>
                </td>
                <td style={{ padding: "12px 14px" }}>
                  <strong>{s.evalB.comboBurst.toFixed(0)}</strong>{" "}
                  <span style={{ color: "#94a3b8", fontSize: 13 }}>
                    ({s.evalB.autoDps.toFixed(0)} DPS)
                  </span>
                </td>
                <td
                  style={{
                    padding: "12px 14px",
                    fontWeight: 700,
                    color: diff > 0 ? "#38bdf8" : "#4ade80",
                  }}
                >
                  {winner}
                </td>
                <td style={{ padding: "12px 14px", fontSize: 14 }}>
                  {s.evalA.burstPer1kGold.toFixed(0)} vs{" "}
                  {s.evalB.burstPer1kGold.toFixed(0)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
