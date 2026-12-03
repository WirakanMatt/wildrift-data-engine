import { useMemo, useState, type CSSProperties } from "react";
import { generateLanePurchasePlan } from "../engine/calculator";
import { lookupRoleMatchup } from "../engine/matchups";
import type { BuildConfig, Champion, Item, LiveGameState, MatchupAdvantage, MatchupLane, ThreatProfile, WildRiftMatchupDatabase } from "../engine/types";
import { GameIcon } from "./GameIcon";

interface LanePurchasePlanPanelProps {
  champion: Champion;
  champions: Champion[];
  enemyLaner: Champion | null;
  build: BuildConfig;
  items: Item[];
  threat: ThreatProfile;
  onThreatChange: (next: ThreatProfile) => void;
  onEnemyChange: (enemyId: string | undefined) => void;
  matchupDb?: WildRiftMatchupDatabase | null;
  lane?: MatchupLane;
}

const pillStyle = (active: boolean): CSSProperties => ({
  padding: "4px 9px",
  borderRadius: 6,
  border: active ? "1px solid #38bdf8" : "1px solid #334155",
  background: active ? "#0284c7" : "#0f172a",
  color: active ? "#f8fafc" : "#cbd5e1",
  fontSize: 12,
  fontWeight: active ? 700 : 500,
  cursor: "pointer",
});

export function LanePurchasePlanPanel({ champion, champions, enemyLaner, build, items, threat, onThreatChange, onEnemyChange, matchupDb, lane = "Solo" }: LanePurchasePlanPanelProps) {
  const [search, setSearch] = useState("");
  const plan = useMemo(() => generateLanePurchasePlan(champion, enemyLaner, build, items, threat), [champion, enemyLaner, build, items, threat]);
  const filtered = champions.filter((candidate: Champion) => !search.trim() || `${candidate.name} ${candidate.id}`.toLowerCase().includes(search.trim().toLowerCase()));
  const setEdge = (matchupEdge?: MatchupAdvantage) => onThreatChange({ ...threat, matchupEdge });
  const setLive = (liveGameState: LiveGameState) => onThreatChange({ ...threat, liveGameState });
  const comparison = [plan.firstRecallComparison.optionA, plan.firstRecallComparison.optionB];
  const empirical = enemyLaner ? lookupRoleMatchup(matchupDb, lane, champion.id, enemyLaner.id) : null;
  return <section style={{ padding: 14, background: "#172033", border: "1px solid #38bdf8", borderRadius: 10, marginBottom: 18 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
      <div><strong style={{ color: "#e0f2fe" }}>Lane Matchup & Exact Buy Order</strong><div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>Independent kit edge and live gold state; the purchase math updates immediately.</div></div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><input aria-label="Search lane opponent" placeholder="Search opponent…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 145 }} /><select value={enemyLaner?.id ?? ""} onChange={(e) => onEnemyChange(e.target.value || undefined)}><option value="">No lane opponent</option>{filtered.map((candidate: Champion) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}</select><button type="button" onClick={() => onEnemyChange(undefined)}>Clear</button></div>
    </div>
    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10, fontSize: 12 }}>
      <div><span style={{ color: "#94a3b8", marginRight: 5 }}>Theoretical Matchup</span>{([undefined, "Advantaged", "Even", "Countered"] as Array<MatchupAdvantage | undefined>).map((edge) => <button key={edge ?? "auto"} type="button" style={pillStyle((edge ?? "auto") === (threat.matchupEdge ?? "auto"))} onClick={() => setEdge(edge)}>{edge ?? "Auto (Triangle)"}</button>)}</div>
      <div><span style={{ color: "#94a3b8", marginRight: 5 }}>Live Match State</span>{(["Ahead", "Even", "Behind"] as LiveGameState[]).map((state) => <button key={state} type="button" style={pillStyle(state === (threat.liveGameState ?? "Even"))} onClick={() => setLive(state)}>{state === "Ahead" ? "Ahead (+Gold)" : state === "Behind" ? "Behind (-Gold)" : "Even"}</button>)}</div>
    </div>
    <div style={{ marginTop: 12, padding: "8px 10px", borderRadius: 7, background: plan.scenarioCode.includes("BEHIND") ? "#451a03" : "#0c4a6e", border: "1px solid #38bdf8" }}><strong>{plan.scenarioTitle}</strong><div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 3 }}>{plan.scenarioSummary}</div>{empirical && <div style={{ marginTop: 5, fontSize: 12, color: empirical.winRateDelta >= 0 ? "#86efac" : "#fca5a5" }}>Automatic Matchup Verdict: {empirical.winRateDelta >= 0 ? "+" : ""}{empirical.winRateDelta.toFixed(1)}% empirical lane delta · {empirical.reason}</div>}</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8, marginTop: 10 }}>
      {comparison.map((option) => <div key={option.name} style={{ padding: 10, background: "#0f172a", border: option.name === plan.firstRecallComparison.winner ? "2px solid #22c55e" : "1px solid #334155", borderRadius: 7 }}><div style={{ fontWeight: 700 }}>{option.name} · {option.cost}g</div><div style={{ fontSize: 12, marginTop: 5 }}>EHP <strong style={{ color: "#86efac" }}>+{option.ehpGainPct.toFixed(1)}%</strong> · Combo <strong style={{ color: "#fbbf24" }}>+{option.dmgGainPct.toFixed(1)}%</strong></div><div style={{ height: 5, background: "#334155", marginTop: 7 }}><div style={{ width: `${Math.min(100, Math.max(4, option.ehpGainPct * 3))}%`, height: "100%", background: "#22c55e" }} /></div><div style={{ height: 5, background: "#334155", marginTop: 3 }}><div style={{ width: `${Math.min(100, Math.max(4, option.dmgGainPct * 3))}%`, height: "100%", background: "#f59e0b" }} /></div><small>{option.verdict}</small></div>)}
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 7, marginTop: 10 }}>{plan.steps.map((step: any) => <div key={step.stepNumber} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 7, padding: 8, minHeight: 92 }}><div style={{ color: "#7dd3fc", fontWeight: 700 }}>Step {step.stepNumber} · {step.phase}</div><div style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0" }}>{step.itemId && <GameIcon src={items.find((item: Item) => item.id === step.itemId)?.icon} alt={step.itemName} size={26} />}<strong>{step.itemName}</strong><span style={{ color: "#94a3b8" }}>{step.goldCost}g</span></div><small style={{ color: "#cbd5e1" }}>{step.reason}</small></div>)}</div>
  </section>;
}