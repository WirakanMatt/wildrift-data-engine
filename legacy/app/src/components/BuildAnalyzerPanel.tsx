import { useState } from "react";
import type { Item, UserBuildAnalysis } from "../engine/types";
import { GameIcon } from "./GameIcon";

interface BuildAnalyzerPanelProps {
  championName: string;
  analysisA: UserBuildAnalysis;
  analysisB: UserBuildAnalysis;
  itemMap: Map<string, Item>;
  onApplyUpgrade: (target: "A" | "B", slotIndex: number, recommendedItemId: string) => void;
}

function gradeStyle(grade: UserBuildAnalysis["grade"]): {
  bg: string;
  border: string;
  color: string;
} {
  switch (grade) {
    case "S":
      return { bg: "#78350f", border: "#f59e0b", color: "#fde68a" };
    case "A":
      return { bg: "#14532d", border: "#22c55e", color: "#bbf7d0" };
    case "B":
      return { bg: "#0c4a6e", border: "#38bdf8", color: "#bae6fd" };
    default:
      return { bg: "#7f1d1d", border: "#ef4444", color: "#fecaca" };
  }
}

export function BuildAnalyzerPanel({
  championName,
  analysisA,
  analysisB,
  itemMap,
  onApplyUpgrade,
}: BuildAnalyzerPanelProps) {
  const [viewMode, setViewMode] = useState<"both" | "A" | "B">("both");

  const cards = [
    { key: "A" as const, title: "Build A", analysis: analysisA },
    { key: "B" as const, title: "Build B", analysis: analysisB },
  ].filter((c) => viewMode === "both" || viewMode === c.key);

  return (
    <section
      style={{
        padding: 16,
        background: "#1e293b",
        border: "1px solid #334155",
        borderRadius: 10,
        marginTop: 18,
        marginBottom: 18,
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
          <strong style={{ fontSize: 16, color: "#f8fafc" }}>
            Custom Build Analyzer ({championName})
          </strong>
          <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
            Grades Build A &amp; Build B against the optimal Standard Ranked reference and suggests one-click WPA slot upgrades
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {(
            [
              ["both", "Side-by-Side"],
              ["A", "Build A Only"],
              ["B", "Build B Only"],
            ] as const
          ).map(([mode, label]) => {
            const active = viewMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                style={{
                  padding: "4px 10px",
                  minHeight: 30,
                  fontSize: 12,
                  cursor: "pointer",
                  background: active ? "#0369a1" : "#0f172a",
                  borderColor: active ? "#38bdf8" : "#475569",
                  color: active ? "#f8fafc" : "#cbd5e1",
                  fontWeight: active ? 700 : 500,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 14,
        }}
      >
        {cards.map(({ key, title, analysis }) => {
          const badge = gradeStyle(analysis.grade);
          return (
            <div
              key={key}
              style={{
                background: "#0f172a",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      fontSize: 18,
                      fontWeight: 800,
                      background: badge.bg,
                      border: `1px solid ${badge.border}`,
                      color: badge.color,
                    }}
                  >
                    {analysis.grade}
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: "#f8fafc" }}>
                      {title} • Score {analysis.score}/100
                    </div>
                    <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
                      Simulated WPA:{" "}
                      <strong style={{ color: analysis.wpaPoints >= 0 ? "#4ade80" : "#f87171" }}>
                        {analysis.wpaPoints >= 0 ? "+" : ""}
                        {analysis.wpaPoints.toFixed(1)} pp
                      </strong>{" "}
                      • vs. Optimal:{" "}
                      <strong
                        style={{
                          color:
                            analysis.wpaVsOptimal >= -0.5
                              ? "#4ade80"
                              : analysis.wpaVsOptimal >= -3
                              ? "#fbbf24"
                              : "#f87171",
                        }}
                      >
                        {analysis.wpaVsOptimal >= 0 ? "+" : ""}
                        {analysis.wpaVsOptimal.toFixed(1)} pp
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {analysis.strengths.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#4ade80", marginBottom: 4 }}>
                    Strengths
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "#cbd5e1", lineHeight: 1.45 }}>
                    {analysis.strengths.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.issues.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#fbbf24", marginBottom: 4 }}>
                    Warnings &amp; Build Traps
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "#fde68a", lineHeight: 1.45 }}>
                    {analysis.issues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#38bdf8", marginBottom: 6 }}>
                  Recommended Slot Upgrades
                </div>
                {analysis.slotUpgrades.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
                    All 6 slots are already at or near peak WPA for this target and threat profile.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {analysis.slotUpgrades.map((up) => {
                      const recItem = itemMap.get(up.recommendedItemId);
                      return (
                        <div
                          key={`${up.slotIndex}-${up.recommendedItemId}`}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            padding: "8px 10px",
                            borderRadius: 6,
                            background: "#162032",
                            border: "1px solid #334155",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                            <GameIcon
                              src={recItem?.icon}
                              alt={up.recommendedItemName}
                              size={28}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#f8fafc" }}>
                                Slot {up.slotIndex + 1}: {up.currentItemName} →{" "}
                                <span style={{ color: "#38bdf8" }}>{up.recommendedItemName}</span>
                              </div>
                              <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
                                {up.reason} • {up.slotWinProb.toFixed(1)}% slot win prob
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onApplyUpgrade(key, up.slotIndex, up.recommendedItemId)}
                            style={{
                              padding: "4px 10px",
                              minHeight: 30,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                              background: "#0369a1",
                              borderColor: "#38bdf8",
                              color: "#f8fafc",
                              whiteSpace: "nowrap",
                              flexShrink: 0,
                            }}
                          >
                            Apply Swap
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
