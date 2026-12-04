import { useMemo, useState, type CSSProperties } from "react";
import { generateLanePurchasePlan, predictLaneMatchup } from "../engine/calculator";
import { lookupRoleMatchup, matchupVerdicts } from "../engine/matchups";
import type { BuildConfig, Champion, Item, LiveGameState, MatchupLane, ThreatProfile, WildRiftMatchupDatabase } from "../engine/types";
import { EvidenceBadge } from "./EvidenceBadge";
import { GameIcon } from "./GameIcon";

interface LanePurchasePlanPanelProps {
  champion: Champion; champions: Champion[]; enemyLaner: Champion | null; build: BuildConfig; items: Item[]; threat: ThreatProfile;
  onThreatChange: (next: ThreatProfile) => void; onEnemyChange: (enemyId: string | undefined) => void;
  matchupDb?: WildRiftMatchupDatabase | null; lane?: MatchupLane;
}

const pillStyle = (active: boolean): CSSProperties => ({ padding: "5px 10px", borderRadius: 6, border: active ? "1px solid #38bdf8" : "1px solid #334155", background: active ? "#0284c7" : "#0f172a", color: active ? "#f8fafc" : "#cbd5e1", fontSize: 12, fontWeight: active ? 700 : 500, cursor: "pointer" });

export function LanePurchasePlanPanel({ champion, champions, enemyLaner, build, items, threat, onThreatChange, onEnemyChange, matchupDb, lane = "Solo" }: LanePurchasePlanPanelProps) {
  const [search, setSearch] = useState("");
  const filtered = champions.filter((candidate) => !search.trim() || `${candidate.name} ${candidate.id}`.toLowerCase().includes(search.trim().toLowerCase()));
  const predicted = useMemo(() => predictLaneMatchup(champion, enemyLaner), [champion, enemyLaner]);
  const matchup = enemyLaner ? lookupRoleMatchup(matchupDb, lane, champion.id, enemyLaner.id) : null;
  const listedMatchup = matchup?.bucket === "unlisted" ? null : matchup;
  const verdict = listedMatchup
    ? matchupVerdicts[listedMatchup.bucket]
    : predicted.edge === "Countered" ? "Risky" : predicted.edge === "Advantaged" ? "Strong" : "Even";
  const matchupEdge = verdict === "Risky" ? "Countered" : verdict === "Strong" ? "Advantaged" : "Even";
  const effectiveThreat = useMemo<ThreatProfile>(() => ({
    ...threat,
    matchupEdge,
    liveGameState: threat.liveGameState === "Behind" ? "Behind" : "EvenOrAhead",
  }), [threat, matchupEdge]);
  const plan = useMemo(() => generateLanePurchasePlan(champion, enemyLaner, build, items, effectiveThreat), [champion, enemyLaner, build, items, effectiveThreat]);
  const comparison = [plan.firstRecallComparison.optionA, plan.firstRecallComparison.optionB];
  const liveState = effectiveThreat.liveGameState as LiveGameState;
  const bootStep = plan.steps.find((step) => step.phase === "Boot Spike" && step.itemId && step.itemId !== "boots");
  const bootName = bootStep?.itemName ?? "defensive boots";
  const estimate = champion.englishVerified === true ? "" : "~";
  const setLive = (next: LiveGameState) => onThreatChange({ ...effectiveThreat, liveGameState: next });

  return <section style={{ padding: 14, background: "#172033", border: "1px solid #38bdf8", borderRadius: 10, marginBottom: 18 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}><div><strong style={{ color: "#e0f2fe" }}>Lane Matchup & Exact Buy Order</strong><div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>Auto-predicted 1x1 matchup × live state × enemy damage profile.</div></div><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><input aria-label="Search lane opponent" placeholder="Search opponent…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 145 }} /><select value={enemyLaner?.id ?? ""} onChange={(e) => onEnemyChange(e.target.value || undefined)}><option value="">No lane opponent</option>{filtered.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}</select><button type="button" onClick={() => onEnemyChange(undefined)}>Clear</button></div></div>
    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", marginTop: 10, fontSize: 12 }}><div><span style={{ color: "#94a3b8", marginRight: 7 }}>Lane Matchup</span><EvidenceBadge label="Heuristic" /> <span style={{ padding: "5px 9px", borderRadius: 999, background: verdict === "Risky" ? "#7f1d1d" : verdict === "Strong" ? "#14532d" : "#334155", color: "#f8fafc", fontWeight: 700 }}>{verdict}</span></div><div style={{ color: "#cbd5e1" }}>{listedMatchup?.reason ?? predicted.reason}</div></div>
    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, fontSize: 12 }}><span style={{ color: "#94a3b8" }}>Live State</span><button type="button" style={pillStyle(liveState !== "Behind")} onClick={() => setLive("EvenOrAhead")}>Even / Ahead</button><button type="button" style={pillStyle(liveState === "Behind")} onClick={() => setLive("Behind")}>Behind</button></div>
    <div style={{ marginTop: 10, padding: "8px 10px", borderRadius: 7, background: plan.scenarioCode.includes("BEHIND") ? "#451a03" : "#0c4a6e", border: "1px solid #38bdf8" }}><strong>{plan.scenarioTitle}</strong><div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 3 }}>{plan.scenarioSummary}</div></div>
    <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 7, background: "#0f172a", border: "1px solid #334155", fontSize: 12 }}><strong style={{ color: "#7dd3fc" }}>Boot Adaptation</strong><div style={{ color: "#cbd5e1", marginTop: 3 }}>{bootName} selected for the {verdict.toLowerCase()} matchup while {liveState === "Behind" ? "behind and stabilizing" : "even/ahead and converting the lane edge"}, against the opponent's {((enemyLaner?.damageProfile?.magic ?? effectiveThreat.magicShare) * 100).toFixed(0)}% magic profile.</div></div>
    <div style={{ marginTop: 10 }}><EvidenceBadge label="Modeled" /></div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8, marginTop: 10 }}>{comparison.map((option) => <div key={option.name} style={{ padding: 10, background: "#0f172a", border: option.name === plan.firstRecallComparison.winner ? "2px solid #22c55e" : "1px solid #334155", borderRadius: 7 }}><div style={{ fontWeight: 700 }}>{option.name} · {option.cost}g</div><div style={{ fontSize: 12, marginTop: 5 }}>EHP <strong style={{ color: "#86efac" }}>{estimate}+{option.ehpGainPct.toFixed(1)}%</strong> · Combo <strong style={{ color: "#fbbf24" }}>{estimate}+{option.dmgGainPct.toFixed(1)}%</strong></div><small>{option.verdict}</small></div>)}</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 7, marginTop: 10 }}>{plan.steps.map((step) => <div key={step.stepNumber} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 7, padding: 8, minHeight: 92 }}><div style={{ color: "#7dd3fc", fontWeight: 700 }}>Step {step.stepNumber} · {step.phase}</div><div style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0" }}>{step.itemId && <GameIcon src={items.find((item) => item.id === step.itemId)?.icon} alt={step.itemName} size={26} />}<strong>{step.itemName}</strong><span style={{ color: "#94a3b8" }}>{step.goldCost}g</span></div><small style={{ color: "#cbd5e1" }}>{step.reason}</small></div>)}</div>
  </section>;
}
