import { useState } from "react";
import type {
  EvaluationResult,
  Item,
  SimulatedWPASummary,
  SlotWPABreakdown,
} from "../engine/types";

interface ComparisonTableProps {
  evalA: EvaluationResult;
  evalB: EvaluationResult;
  slotWpaA?: SlotWPABreakdown[];
  slotWpaB?: SlotWPABreakdown[];
  itemMap?: Map<string, Item>;
}

interface MetricRow {
  label: string;
  a: number;
  b: number;
  displayA?: string;
  displayB?: string;
  lowerIsBetter?: boolean;
  higherIsBetter?: boolean;
  isSummaryKey?: boolean;
  summaryName?: string;
  isBurstRow?: boolean;
  decimals?: number;
}

function formatWpaDisplay(wpa?: SimulatedWPASummary): string {
  if (!wpa) return "—";
  const sign = wpa.wpaPoints >= 0 ? "+" : "";
  return `${sign}${wpa.wpaPoints.toFixed(1)} pp (${wpa.baselineWinProb.toFixed(1)}% → ${wpa.postBuildWinProb.toFixed(1)}%) · ${wpa.verdictTag}`;
}

function pctDiff(base: number, target: number): number {
  if (Math.abs(base) < 0.001) return target > 0 ? 100 : 0;
  return ((target - base) / Math.abs(base)) * 100;
}

function BurstSurvivalBadge({ survives }: { survives: boolean }) {
  return (
    <span
      style={{
        marginLeft: 8,
        padding: "2px 8px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        background: survives ? "#14532d" : "#7f1d1d",
        color: survives ? "#4ade80" : "#f87171",
      }}
    >
      {survives ? "SURVIVES" : "ONE-SHOT"}
    </span>
  );
}

export function ComparisonTable({
  evalA,
  evalB,
  slotWpaA,
  slotWpaB,
  itemMap,
}: ComparisonTableProps) {
  const [activeSlotBuild, setActiveSlotBuild] = useState<"A" | "B">("A");
  const winsA: string[] = [];
  const winsB: string[] = [];

  const checkCategory = (
    name: string,
    valA: number,
    valB: number,
    lowerIsBetter = false,
    thresholdPct = 2.0
  ) => {
    if (lowerIsBetter) {
      const diff = valA - valB;
      if (diff <= -50) winsA.push(`${name} (saves ${Math.abs(diff).toFixed(0)}g)`);
      else if (diff >= 50) winsB.push(`${name} (saves ${diff.toFixed(0)}g)`);
      return;
    }
    const maxVal = Math.max(valA, valB);
    const minVal = Math.min(valA, valB);
    if (maxVal < 0.1) return;
    if (minVal <= 0.1) {
      if (valA > valB + 1) winsA.push(`${name} (+${valA.toFixed(0)})`);
      else if (valB > valA + 1) winsB.push(`${name} (+${valB.toFixed(0)})`);
      return;
    }
    const advA = ((valA - valB) / valB) * 100;
    const advB = ((valB - valA) / valA) * 100;
    if (advA >= thresholdPct) winsA.push(`${name} +${advA.toFixed(1)}%`);
    else if (advB >= thresholdPct) winsB.push(`${name} +${advB.toFixed(1)}%`);
  };

  if (evalA.wpa && evalB.wpa) {
    const wpaDiff = evalA.wpa.wpaPoints - evalB.wpa.wpaPoints;
    if (wpaDiff >= 0.5) {
      winsA.push(`Simulated WPA (+${wpaDiff.toFixed(1)} pp)`);
    } else if (wpaDiff <= -0.5) {
      winsB.push(`Simulated WPA (+${Math.abs(wpaDiff).toFixed(1)} pp)`);
    }
  }

  checkCategory("Combo Burst", evalA.comboBurst, evalB.comboBurst);
  checkCategory("Sustained Auto DPS", evalA.autoDps, evalB.autoDps);
  checkCategory("Burn / Aura DPS", evalA.dotDps, evalB.dotDps);
  checkCategory("On-Hit / Auto", evalA.onHitPerAuto, evalB.onHitPerAuto);
  checkCategory("Threat Survivability (EHP)", evalA.weightedEHP, evalB.weightedEHP);
  checkCategory("Kit Self-Shield", evalA.selfShield, evalB.selfShield);
  checkCategory("Heal / Shield Output", evalA.healShieldPerSec, evalB.healShieldPerSec);
  checkCategory("Peel & CC Uptime", evalA.peelScore, evalB.peelScore);
  checkCategory("Team Impact", evalA.teamImpactScore, evalB.teamImpactScore);
  checkCategory("Ability Haste", evalA.stats.abilityHaste, evalB.stats.abilityHaste, false, 5);
  checkCategory("Gold Cost", evalA.stats.totalGold, evalB.stats.totalGold, true);

  const showOnHit = evalA.onHitPerAuto > 0 || evalB.onHitPerAuto > 0;
  const showShield = evalA.selfShield > 0 || evalB.selfShield > 0;

  const rows: MetricRow[] = [
    {
      label: "Simulated WPA (Δ Win Prob)",
      a: evalA.wpa?.wpaPoints ?? 0,
      b: evalB.wpa?.wpaPoints ?? 0,
      displayA: formatWpaDisplay(evalA.wpa),
      displayB: formatWpaDisplay(evalB.wpa),
      higherIsBetter: true,
      isSummaryKey: true,
      summaryName: "Simulated WPA",
      decimals: 1,
    },
    {
      label: "Total Gold",
      a: evalA.stats.totalGold,
      b: evalB.stats.totalGold,
      displayA: `${evalA.stats.totalGold.toFixed(0)}g`,
      displayB: `${evalB.stats.totalGold.toFixed(0)}g`,
      lowerIsBetter: true,
      decimals: 0,
    },
    { label: "Total AD", a: evalA.stats.totalAD, b: evalB.stats.totalAD },
    { label: "Ability Power", a: evalA.stats.ap, b: evalB.stats.ap },
    {
      label: "Ability Haste (CDR %)",
      a: evalA.stats.abilityHaste,
      b: evalB.stats.abilityHaste,
      displayA: `${evalA.stats.abilityHaste.toFixed(0)} (${(evalA.stats.cdrPct * 100).toFixed(1)}%)`,
      displayB: `${evalB.stats.abilityHaste.toFixed(0)} (${(evalB.stats.cdrPct * 100).toFixed(1)}%)`,
    },
    { label: "Crit Chance (%)", a: evalA.stats.critChance * 100, b: evalB.stats.critChance * 100 },
    { label: "% Armor Pen", a: evalA.stats.percentArmorPen * 100, b: evalB.stats.percentArmorPen * 100 },
    { label: "Flat Armor Pen", a: evalA.stats.flatArmorPen, b: evalB.stats.flatArmorPen },
    { label: "Avg Auto Damage", a: evalA.avgAutoDamage, b: evalB.avgAutoDamage },
    ...(showOnHit
      ? [{ label: "On-Hit Damage / Auto", a: evalA.onHitPerAuto, b: evalB.onHitPerAuto }]
      : []),
    { label: "Sustained Auto DPS", a: evalA.autoDps, b: evalB.autoDps },
    {
      label: "Burn & Aura DPS (DoT)",
      a: evalA.dotDps,
      b: evalB.dotDps,
      displayA: `${evalA.dotDps.toFixed(1)}/s (${evalA.dotBurstContribution.toFixed(0)} / 4s)`,
      displayB: `${evalB.dotDps.toFixed(1)}/s (${evalB.dotBurstContribution.toFixed(0)} / 4s)`,
    },
    { label: "Full Combo Burst", a: evalA.comboBurst, b: evalB.comboBurst },
    { label: "Burst per 1,000 Gold", a: evalA.burstPer1kGold, b: evalB.burstPer1kGold },
    ...(showShield
      ? [{ label: "Kit Self-Shield", a: evalA.selfShield, b: evalB.selfShield }]
      : []),
    { label: "Effective Physical HP", a: evalA.effectivePhysicalHP, b: evalB.effectivePhysicalHP },
    { label: "Effective Magic HP", a: evalA.effectiveMagicHP, b: evalB.effectiveMagicHP },
    { label: "Threat-Weighted EHP", a: evalA.weightedEHP, b: evalB.weightedEHP },
    {
      label: "HP Left After Enemy Burst",
      a: evalA.hpAfterEnemyBurst,
      b: evalB.hpAfterEnemyBurst,
      isBurstRow: true,
    },
    { label: "Heal & Shield Power (%)", a: evalA.stats.healShieldPower * 100, b: evalB.stats.healShieldPower * 100 },
    {
      label: "Ally Heal / Shield Output (HPS)",
      a: evalA.healShieldPerSec,
      b: evalB.healShieldPerSec,
      displayA: `${evalA.healShieldPerSec.toFixed(1)}/s (${evalA.healShieldRotation.toFixed(0)}/rot)`,
      displayB: `${evalB.healShieldPerSec.toFixed(1)}/s (${evalB.healShieldRotation.toFixed(0)}/rot)`,
    },
    { label: "CC & Peel Uptime Score", a: evalA.peelScore, b: evalB.peelScore },
    { label: "Team Impact Score", a: evalA.teamImpactScore, b: evalB.teamImpactScore },
    { label: "Tenacity (%)", a: evalA.stats.tenacity * 100, b: evalB.stats.tenacity * 100 },
    { label: "Sustain / Vamp (%)", a: evalA.stats.vamp * 100, b: evalB.stats.vamp * 100 },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Executive Build A Wins vs Build B Wins Tradeoff Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: 16,
        }}
      >
        <div
          style={{
            background: "#0f172a",
            border: "1px solid #166534",
            borderRadius: 10,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: "#4ade80", marginBottom: 8 }}>
            Build A Wins ({winsA.length})
          </div>
          {winsA.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {winsA.map((w) => (
                <span
                  key={w}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    fontSize: 13,
                    fontWeight: 600,
                    background: "#14532d",
                    color: "#bbf7d0",
                    border: "1px solid #22c55e",
                  }}
                >
                  {w}
                </span>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 14, color: "#94a3b8" }}>
              No major category leads over Build B.
            </div>
          )}
        </div>

        <div
          style={{
            background: "#0f172a",
            border: "1px solid #0369a1",
            borderRadius: 10,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: "#38bdf8", marginBottom: 8 }}>
            Build B Wins ({winsB.length})
          </div>
          {winsB.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {winsB.map((w) => (
                <span
                  key={w}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    fontSize: 13,
                    fontWeight: 600,
                    background: "#082f49",
                    color: "#bae6fd",
                    border: "1px solid #38bdf8",
                  }}
                >
                  {w}
                </span>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 14, color: "#94a3b8" }}>
              No major category leads over Build A.
            </div>
          )}
        </div>
      </div>

      {/* Main Metric Table */}
      <div style={{ overflowX: "auto" }}>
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
              <th style={{ padding: "12px 14px" }}>Metric</th>
              <th style={{ padding: "12px 14px", color: "#4ade80" }}>Build A</th>
              <th style={{ padding: "12px 14px", color: "#38bdf8" }}>Build B</th>
              <th style={{ padding: "12px 14px" }}>Advantage / Gain</th>
              <th style={{ padding: "12px 14px", minWidth: 150 }}>Relative Scale</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const dec = row.decimals ?? 1;
              const diff = row.b - row.a;
              const absDiff = Math.abs(diff);

              let winner: "A" | "B" | "Even" = "Even";
              let badgeText = "Even";
              let detailText = "No difference";

              if (row.lowerIsBetter && !row.higherIsBetter) {
                if (diff >= 50) {
                  winner = "A";
                  badgeText = `Build A Wins`;
                  detailText = `Saves ${diff.toFixed(0)}g`;
                } else if (diff <= -50) {
                  winner = "B";
                  badgeText = `Build B Wins`;
                  detailText = `Saves ${Math.abs(diff).toFixed(0)}g`;
                } else if (absDiff >= 1) {
                  detailText = diff > 0 ? `B costs +${diff.toFixed(0)}g` : `A costs +${Math.abs(diff).toFixed(0)}g`;
                }
              } else if (row.isSummaryKey) {
                if (absDiff >= 0.1) {
                  if (row.a > row.b) {
                    winner = "A";
                    badgeText = `Build A Wins`;
                    detailText = `A ahead by +${absDiff.toFixed(dec)} pp`;
                  } else {
                    winner = "B";
                    badgeText = `Build B Wins`;
                    detailText = `B ahead by +${absDiff.toFixed(dec)} pp`;
                  }
                }
              } else {
                const maxMag = Math.max(Math.abs(row.a), Math.abs(row.b));
                const relDiff = maxMag > 0.05 ? (absDiff / maxMag) * 100 : 0;
                if (absDiff >= 0.1 && relDiff >= 0.5) {
                  if (row.a > row.b) {
                    winner = "A";
                    const pct = row.b > 0.05 ? `+${pctDiff(row.b, row.a).toFixed(1)}%` : `+${absDiff.toFixed(dec)}`;
                    badgeText = `Build A Wins`;
                    detailText = `A ahead by ${absDiff.toFixed(dec)} (${pct})`;
                  } else {
                    winner = "B";
                    const pct = row.a > 0.05 ? `+${pctDiff(row.a, row.b).toFixed(1)}%` : `+${absDiff.toFixed(dec)}`;
                    badgeText = `Build B Wins`;
                    detailText = `B ahead by ${absDiff.toFixed(dec)} (${pct})`;
                  }
                }
              }

              const barA = row.isSummaryKey
                ? evalA.wpa?.postBuildWinProb ?? Math.max(0, row.a)
                : row.a;
              const barB = row.isSummaryKey
                ? evalB.wpa?.postBuildWinProb ?? Math.max(0, row.b)
                : row.b;
              const barMax = Math.max(0.01, barA, barB);
              const pctBarA = barA > 0 ? Math.min(100, (barA / barMax) * 100) : 0;
              const pctBarB = barB > 0 ? Math.min(100, (barB / barMax) * 100) : 0;

              const pillStyle =
                winner === "A"
                  ? { background: "#14532d", color: "#4ade80", border: "1px solid #22c55e" }
                  : winner === "B"
                  ? { background: "#082f49", color: "#38bdf8", border: "1px solid #0284c7" }
                  : { background: "#1e293b", color: "#94a3b8", border: "1px solid #475569" };

              return (
                <tr
                  key={row.label}
                  data-summary-name={row.summaryName}
                  style={{
                    borderBottom: "1px solid #334155",
                    background: row.isSummaryKey ? "rgba(56, 189, 248, 0.08)" : undefined,
                  }}
                >
                  <td style={{ padding: "12px 14px", fontWeight: row.isSummaryKey ? 700 : 600 }}>
                    {row.label}
                  </td>
                  <td
                    style={{
                      padding: "12px 14px",
                      fontWeight: winner === "A" ? 700 : 400,
                      color: winner === "A" ? "#4ade80" : "#e2e8f0",
                    }}
                  >
                    {row.displayA ?? row.a.toFixed(dec)}
                    {row.isBurstRow && <BurstSurvivalBadge survives={evalA.survivesBurst} />}
                  </td>
                  <td
                    style={{
                      padding: "12px 14px",
                      fontWeight: winner === "B" ? 700 : 400,
                      color: winner === "B" ? "#38bdf8" : "#e2e8f0",
                    }}
                  >
                    {row.displayB ?? row.b.toFixed(dec)}
                    {row.isBurstRow && <BurstSurvivalBadge survives={evalB.survivesBurst} />}
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        marginRight: 8,
                        ...pillStyle,
                      }}
                    >
                      {badgeText}
                    </span>
                    <span style={{ fontSize: 13, color: "#cbd5e1" }}>{detailText}</span>
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <div
                        style={{
                          height: 6,
                          width: "100%",
                          background: "#0f172a",
                          borderRadius: 4,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${pctBarA}%`,
                            background: "#4ade80",
                          }}
                        />
                      </div>
                      <div
                        style={{
                          height: 6,
                          width: "100%",
                          background: "#0f172a",
                          borderRadius: 4,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${pctBarB}%`,
                            background: "#38bdf8",
                          }}
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Slot-by-Slot WPA Breakdown */}
      {(slotWpaA || slotWpaB) && (
        <section
          style={{
            background: "#0f172a",
            border: "1px solid #334155",
            borderRadius: 10,
            padding: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#f8fafc" }}>
                Slot-by-Slot WPA Breakdown
              </div>
              <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
                Stage-scaled marginal WPA, cumulative win probability added, and top legal slot alternatives.
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {(["A", "B"] as const).map((key) => {
                const active = activeSlotBuild === key;
                const wpa = key === "A" ? evalA.wpa : evalB.wpa;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveSlotBuild(key)}
                    style={{
                      fontSize: 12.5,
                      padding: "4px 12px",
                      minHeight: 30,
                      cursor: "pointer",
                      background: active
                        ? key === "A"
                          ? "#14532d"
                          : "#082f49"
                        : "#1e293b",
                      borderColor: active
                        ? key === "A"
                          ? "#22c55e"
                          : "#38bdf8"
                        : "#475569",
                      color: active
                        ? key === "A"
                          ? "#4ade80"
                          : "#38bdf8"
                        : "#cbd5e1",
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    Build {key}
                    {wpa ? ` (${wpa.wpaPoints >= 0 ? "+" : ""}${wpa.wpaPoints.toFixed(1)} pp)` : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
              gap: 10,
            }}
          >
            {(activeSlotBuild === "A" ? slotWpaA ?? slotWpaB ?? [] : slotWpaB ?? slotWpaA ?? []).map(
              (slot) => {
                const equippedName = slot.selectedItemId
                  ? itemMap?.get(slot.selectedItemId)?.name ?? slot.selectedItemId
                  : "Empty Slot";
                const topAlternatives = slot.candidates.slice(0, 3);
                return (
                  <div
                    key={slot.slotIndex}
                    style={{
                      background: "#1e293b",
                      border: "1px solid #334155",
                      borderRadius: 8,
                      padding: "10px 12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#94a3b8" }}>
                        {slot.stageLabel}
                      </span>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: "1px 7px",
                          borderRadius: 999,
                          background:
                            slot.selectedMarginalWpa > 0
                              ? "#14532d"
                              : slot.selectedMarginalWpa < 0
                              ? "#7f1d1d"
                              : "#0f172a",
                          border: `1px solid ${
                            slot.selectedMarginalWpa > 0
                              ? "#22c55e"
                              : slot.selectedMarginalWpa < 0
                              ? "#ef4444"
                              : "#475569"
                          }`,
                          color:
                            slot.selectedMarginalWpa > 0
                              ? "#4ade80"
                              : slot.selectedMarginalWpa < 0
                              ? "#fca5a5"
                              : "#cbd5e1",
                        }}
                      >
                        {slot.selectedItemId
                          ? `${slot.selectedMarginalWpa >= 0 ? "+" : ""}${slot.selectedMarginalWpa.toFixed(1)} pp`
                          : "—"}
                      </span>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>
                        {equippedName}
                      </span>
                      <span style={{ fontSize: 12, color: "#94a3b8", flexShrink: 0 }}>
                        Cum. {slot.cumulativeWpa >= 0 ? "+" : ""}
                        {slot.cumulativeWpa.toFixed(1)} pp
                      </span>
                    </div>

                    {topAlternatives.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 2 }}>
                        <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600 }}>
                          Top Slot Candidates
                        </div>
                        {topAlternatives.map((cand) => {
                          const isEquipped = cand.itemId === slot.selectedItemId;
                          return (
                            <div
                              key={cand.itemId}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 12,
                                color: isEquipped ? "#4ade80" : "#cbd5e1",
                                fontWeight: isEquipped ? 700 : 400,
                              }}
                            >
                              <span
                                style={{
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {isEquipped ? "★ " : ""}
                                {cand.itemName}
                              </span>
                              <span style={{ flexShrink: 0, color: "#38bdf8" }}>
                                {cand.slotWinProb.toFixed(1)}% ·{" "}
                                {cand.marginalWpa >= 0 ? "+" : ""}
                                {cand.marginalWpa.toFixed(1)} pp
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
        </section>
      )}
    </div>
  );
}
