import { useEffect, useMemo, useRef, useState } from "react";
import { evaluateDraft, } from "../engine/draft";
import { getChampionDraftVector } from "../engine/draftEvaluator";
import type {
  CNMetaRanksPayload,
  Champion,
  DraftRole,
  ThreatProfile,
  WildRiftMatchupDatabase,
} from "../engine/types";
import { getRoleMatchupProfile, matchupVerdicts } from "../engine/matchups";
import { EvidenceBadge } from "./EvidenceBadge";
import { GameIcon } from "./GameIcon";

const ROLES: DraftRole[] = ["Solo", "Jungle", "Mid", "Duo", "Support"];
const COMFORT_STORAGE_KEY = "wr_comfort_pool";

interface DraftAdvisorPanelProps {
  champions: Champion[];
  metaRanks: CNMetaRanksPayload | null;
  allyPicks: (string | null)[];
  enemyPicks: (string | null)[];
  onChangeAllyPicks: (next: (string | null)[]) => void;
  onChangeEnemyPicks: (next: (string | null)[]) => void;
  selectedChampionId: string;
  matchupDb?: WildRiftMatchupDatabase | null;
  targetRole: DraftRole;
  onChangeTargetRole: (role: DraftRole) => void;
  onSyncToOptimizer: (championId: string, derivedThreat: ThreatProfile, role: DraftRole, enemyLanerId?: string) => void;
}

function draftEdge(score: number, favored: string): string {
  const magnitude = Math.abs(score);
  if (magnitude < 2) return "Even";
  return `${magnitude >= 6 ? "Clear" : "Slight"} edge for ${favored}`;
}

function loadComfortIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(COMFORT_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function findChampByIds(champMap: Map<string, Champion>, candidates: string[]): string | null {
  for (const id of candidates) {
    if (champMap.has(id)) return id;
  }
  return null;
}

export function DraftAdvisorPanel({
  champions,
  metaRanks,
  allyPicks,
  enemyPicks,
  onChangeAllyPicks,
  onChangeEnemyPicks,
  selectedChampionId,
  matchupDb,
  targetRole,
  onChangeTargetRole: setTargetRole,
  onSyncToOptimizer,
}: DraftAdvisorPanelProps) {
  const [comfortIds, setComfortIds] = useState<Set<string>>(() => loadComfortIds());
  const [comfortEnabled, setComfortEnabled] = useState(true);
  const [pickerSlot, setPickerSlot] = useState<{ side: "ally" | "enemy"; index: number } | null>(
    null
  );
  const [search, setSearch] = useState("");
  const [highlightIdx, setHighlightIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (pickerSlot) setTimeout(() => searchInputRef.current?.focus(), 0);
  }, [pickerSlot]);

  function openPicker(side: "ally" | "enemy", index: number) {
    setSearch("");
    setHighlightIdx(0);
    setPickerSlot({ side, index });
  }

  useEffect(() => {
    const refresh = () => setComfortIds(loadComfortIds());
    window.addEventListener("wr:comfort-pool-updated", refresh);
    return () => window.removeEventListener("wr:comfort-pool-updated", refresh);
  }, []);

  const champMap = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const metaRows = metaRanks?.rows;

  const allyChamps = useMemo(
    () => allyPicks.map((id) => (id ? champMap.get(id) ?? null : null)),
    [allyPicks, champMap]
  );
  const enemyChamps = useMemo(
    () => enemyPicks.map((id) => (id ? champMap.get(id) ?? null : null)),
    [enemyPicks, champMap]
  );

  const summary = useMemo(
    () =>
      evaluateDraft(
        allyChamps,
        enemyChamps,
        champions,
        { targetRole, metaRows, comfortChampionIds: comfortEnabled ? Array.from(comfortIds) : [], matchupDb }
      ),
    [allyChamps, enemyChamps, targetRole, champions, metaRows, comfortIds, comfortEnabled, matchupDb]
  );

  const pickedSet = useMemo(() => {
    const s = new Set<string>();
    for (const id of allyPicks) if (id) s.add(id);
    for (const id of enemyPicks) if (id) s.add(id);
    return s;
  }, [allyPicks, enemyPicks]);

  const filteredPickerChamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = champions.filter((c) => {
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q);
    });
    return list.sort((a, b) => {
      const aPicked = pickedSet.has(a.id) ? 1 : 0;
      const bPicked = pickedSet.has(b.id) ? 1 : 0;
      if (aPicked !== bPicked) return aPicked - bPicked;
      const aFav = comfortIds.has(a.id) ? 0 : 1;
      const bFav = comfortIds.has(b.id) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      return a.name.localeCompare(b.name);
    });
  }, [champions, search, pickedSet, comfortIds]);

  function toggleComfort(id: string) {
    const next = new Set(comfortIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setComfortIds(next);
    try {
      window.localStorage.setItem(COMFORT_STORAGE_KEY, JSON.stringify(Array.from(next)));
    } catch {
      // ignore storage errors
    }
  }

  function assignSlot(side: "ally" | "enemy", index: number, champId: string | null) {
    if (side === "ally") {
      const next = [...allyPicks];
      next[index] = champId;
      onChangeAllyPicks(next);
    } else {
      const next = [...enemyPicks];
      next[index] = champId;
      onChangeEnemyPicks(next);
    }
    setPickerSlot(null);
  }

  function handleClearDraft() {
    onChangeAllyPicks([null, null, null, null, null]);
    onChangeEnemyPicks([null, null, null, null, null]);
  }

  function handleSampleMetaDraft() {
    const sampleAlly: (string | null)[] = [
      findChampByIds(champMap, ["ornn", "malphite", "garen", "aatrox"]),
      findChampByIds(champMap, ["vi", "lee_sin", "jarvan_iv", "amumu"]),
      null,
      findChampByIds(champMap, ["jinx", "kaisa", "kai_sa", "ezreal"]),
      findChampByIds(champMap, ["lulu", "nami", "thresh", "leona"]),
    ];
    const sampleEnemy: (string | null)[] = [
      findChampByIds(champMap, ["jayce", "fiora", "aatrox", "darius"]),
      findChampByIds(champMap, ["lee_sin", "khazix", "kayn", "viego"]),
      findChampByIds(champMap, ["ziggs", "lux", "orianna", "ahri"]),
      findChampByIds(champMap, ["caitlyn", "ezreal", "varus", "jhin"]),
      findChampByIds(champMap, ["lux", "karma", "soraka", "zyra"]),
    ];
    onChangeAllyPicks(sampleAlly);
    onChangeEnemyPicks(sampleEnemy);
    setTargetRole("Mid");
  }

  const targetRoleIndex = ROLES.indexOf(targetRole);
  const optimizerChampId = allyPicks[targetRoleIndex] ?? selectedChampionId;
  const enemyLanerId = enemyPicks[targetRoleIndex] ?? undefined;
  const laneIntelChampion = allyChamps[targetRoleIndex] ?? enemyChamps[targetRoleIndex];
  const laneIntelProfile = laneIntelChampion ? getRoleMatchupProfile(matchupDb, targetRole, laneIntelChampion.id) : null;

  const triangleBadge =
    summary.triangleAdvantage === "Ally"
      ? { bg: "#052e16", border: "#22c55e", color: "#86efac", label: "Ally Triangle Edge" }
      : summary.triangleAdvantage === "Enemy"
        ? { bg: "#450a0a", border: "#ef4444", color: "#fca5a5", label: "Enemy Triangle Edge" }
        : { bg: "#1e293b", border: "#64748b", color: "#cbd5e1", label: "Even Matchup" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Top Controls */}
      {laneIntelProfile && (
        <section style={{ padding: 12, background: "#0f172a", border: "1px solid #38bdf8", borderRadius: 8 }}>
          <strong style={{ color: "#bae6fd" }}>Lane Matchup Intel · {laneIntelProfile.name} ({targetRole})</strong> <EvidenceBadge label="Heuristic" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginTop: 8 }}>
            {([["Risky", laneIntelProfile.hardCounters, "#fca5a5"], ["Even", laneIntelProfile.evenMatchups, "#fde68a"], ["Strong", laneIntelProfile.advantageousMatchups, "#86efac"]] as const).map(([label, entries, color]) => (
              <div key={label}><div style={{ color, fontWeight: 700, fontSize: 12 }}>{label}</div><div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>{entries.map((entry) => <button key={entry.championId} type="button" title={entry.reason} onClick={() => assignSlot("ally", targetRoleIndex, entry.championId)} style={{ padding: "3px 6px", fontSize: 11, cursor: "pointer" }}>{entry.name}</button>)}</div></div>
            ))}
          </div>
        </section>
      )}

      <section
        style={{
          padding: 14,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 10,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: "#f8fafc", marginRight: 4 }}>Your Role:</strong>
          {ROLES.map((role) => {
            const active = targetRole === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => setTargetRole(role)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 999,
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: active ? 700 : 500,
                  background: active ? "#0284c7" : "#0f172a",
                  borderColor: active ? "#38bdf8" : "#475569",
                  color: active ? "#f8fafc" : "#cbd5e1",
                }}
              >
                {role}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleSampleMetaDraft}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              cursor: "pointer",
              fontSize: 13,
              background: "#0f172a",
              borderColor: "#38bdf8",
              color: "#38bdf8",
              fontWeight: 600,
            }}
          >
            Sample Meta Draft
          </button>
          <button
            type="button"
            onClick={handleClearDraft}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              cursor: "pointer",
              fontSize: 13,
              background: "#0f172a",
              borderColor: "#475569",
              color: "#cbd5e1",
            }}
          >
            Clear Draft
          </button>
          <button
            type="button"
            onClick={() => onSyncToOptimizer(optimizerChampId, summary.enemy.derivedThreatProfile, targetRole, enemyLanerId)}
            style={{
              padding: "6px 14px",
              borderRadius: 8,
              cursor: "pointer",
              fontSize: 13,
              background: "#0369a1",
              borderColor: "#38bdf8",
              color: "#f8fafc",
              fontWeight: 700,
            }}
          >
            Sync Enemy Comp to Build Optimizer →
          </button>
        </div>
      </section>

      <section
        style={{
          padding: "10px 14px",
          background: "#172033",
          border: "1px solid #334155",
          borderRadius: 10,
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: 8, color: "#f8fafc", fontWeight: 700, fontSize: 13 }}>
          <input type="checkbox" checked={comfortEnabled} onChange={(event) => setComfortEnabled(event.target.checked)} />
          My Comfort Pool
        </label>
        <span style={{ color: "#64748b", fontSize: 12 }}>Star champions to boost familiar picks.</span>
        <select
          aria-label="Add champion to comfort pool"
          value=""
          onChange={(event) => { if (event.target.value) toggleComfort(event.target.value); }}
          style={{ minHeight: 32, padding: "4px 8px", fontSize: 12, marginLeft: "auto" }}
        >
          <option value="">Add champion…</option>
          {champions.filter((champion) => !comfortIds.has(champion.id)).slice().sort((a, b) => a.name.localeCompare(b.name)).map((champion) => (
            <option key={champion.id} value={champion.id}>{champion.name}</option>
          ))}
        </select>
        {Array.from(comfortIds).slice(0, 5).map((id) => {
          const champion = champMap.get(id);
          return champion ? <button key={id} type="button" onClick={() => toggleComfort(id)} style={{ padding: "3px 7px", minHeight: 28, borderRadius: 999, fontSize: 11, color: "#fde68a", borderColor: "#a16207", background: "#422006" }}>{champion.name} ×</button> : null;
        })}
      </section>

      {allyPicks.some(Boolean) || enemyPicks.some(Boolean) ? (
        <>
          <section style={{ padding: 14, background: "#1e293b", border: "1px solid #334155", borderRadius: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong style={{ color: "#f8fafc" }}>Draft Edge</strong>
              <EvidenceBadge label="Heuristic" />
            </div>
            <strong>{draftEdge(summary.blueWinProbPct - 50, summary.blueWinProbPct >= 50 ? "Blue" : "Red")}</strong>
          </section>
          <section style={{ padding: 14, background: "#1e293b", border: "1px solid #334155", borderRadius: 10 }}>
            <strong style={{ color: "#f8fafc", fontSize: 14 }}>5-Axis Comp Balance</strong>
            <div style={{ display: "grid", gap: 7, marginTop: 10 }}>
              {([[
                "Damage Split", "physicalMagicBalance"], ["Frontline", "frontlineDurability"], ["Hard CC", "hardCcAndEngage"], ["Sustained DPS", "sustainedDps"], ["Scaling", "scalingTempo"]] as const).map(([label, key]) => (
                <div key={key} style={{ display: "grid", gridTemplateColumns: "92px 1fr 1fr", gap: 8, alignItems: "center", fontSize: 11 }}>
                  <span style={{ color: "#cbd5e1" }}>{label}</span>
                  <div style={{ height: 7, background: "#0c4a6e", borderRadius: 99, overflow: "hidden" }}><div className="telemetry-bar" style={{ width: `${summary.compRadar.blue[key]}%`, height: "100%", margin: 0 }} /></div>
                  <div style={{ height: 7, background: "#4c0519", borderRadius: 99, overflow: "hidden" }}><div className="telemetry-bar" style={{ width: `${summary.compRadar.red[key]}%`, height: "100%", margin: 0, background: "#fb7185" }} /></div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, color: "#94a3b8", fontSize: 11, marginTop: 7 }}><span>▰ Blue</span><span style={{ color: "#fb7185" }}>▰ Red</span></div>
          </section>
        </>
      ) : null}

      {/* 5v5 Draft Board */}
      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 16,
        }}
      >
        {(["ally", "enemy"] as const).map((side) => {
          const isAlly = side === "ally";
          const picks = isAlly ? allyPicks : enemyPicks;
          const accent = isAlly ? "#38bdf8" : "#f43f5e";
          return (
            <div
              key={side}
              style={{
                background: "#1e293b",
                border: `1px solid ${isAlly ? "#0369a1" : "#9f1239"}`,
                borderRadius: 10,
                padding: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <h3 style={{ margin: 0, color: accent, fontSize: 16 }}>
                  {isAlly ? "Ally Team" : "Enemy Team"}
                </h3>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>
                  {isAlly
                    ? `${summary.ally.dominantArchetype} (${summary.ally.physicalPct}% AD / ${summary.ally.magicPct}% AP)`
                    : `${summary.enemy.dominantArchetype} (${summary.enemy.physicalPct}% AD / ${summary.enemy.magicPct}% AP)`}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {ROLES.map((role, idx) => {
                  const id = picks[idx];
                  const champ = id ? champMap.get(id) : undefined;
                  const vec = champ ? getChampionDraftVector(champ, metaRows) : null;
                  const isTargetSlot = isAlly && role === targetRole;
                  return (
                    <div
                      key={role}
                      onClick={() => openPicker(side, idx)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "#0f172a",
                        border: isTargetSlot
                          ? "1px solid #38bdf8"
                          : "1px solid #334155",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <span
                          style={{
                            width: 58,
                            fontSize: 11,
                            fontWeight: 700,
                            color: isTargetSlot ? "#38bdf8" : "#94a3b8",
                            textTransform: "uppercase",
                            flexShrink: 0,
                          }}
                        >
                          {role}
                        </span>
                        {champ ? (
                          <>
                            <GameIcon
                              src={champ.avatar}
                              alt={champ.name}
                              size={34}
                              rounded="full"
                              accent={accent}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: "#f8fafc", fontSize: 14 }}>
                                {champ.name}
                              </div>
                              <div style={{ fontSize: 11, color: "#94a3b8" }}>
                                {vec?.archetypes.join(" • ")}{" "}
                                {vec?.hasHeavyHealing ? "• Heavy Heal" : ""}
                              </div>
                            </div>
                          </>
                        ) : (
                          <span style={{ fontSize: 13, color: "#64748b", fontStyle: "italic" }}>
                            + Select {role} champion...
                          </span>
                        )}
                      </div>

                      {champ && (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            title={
                              comfortIds.has(champ.id)
                                ? "Remove from Comfort Mains"
                                : "Star as Comfort Main"
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleComfort(champ.id);
                            }}
                            style={{
                              padding: "2px 6px",
                              fontSize: 14,
                              background: "transparent",
                              border: "none",
                              color: comfortIds.has(champ.id) ? "#fbbf24" : "#64748b",
                              cursor: "pointer",
                            }}
                          >
                            {comfortIds.has(champ.id) ? "★" : "☆"}
                          </button>
                          <button
                            type="button"
                            title="Clear slot"
                            onClick={(e) => {
                              e.stopPropagation();
                              assignSlot(side, idx, null);
                            }}
                            style={{
                              padding: "2px 8px",
                              fontSize: 13,
                              borderRadius: 6,
                              background: "#1e293b",
                              borderColor: "#475569",
                              color: "#cbd5e1",
                              cursor: "pointer",
                            }}
                          >
                            ×
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* 4-Layer Comp Matchup & Win-Condition Banner */}
      <section
        style={{
          padding: 16,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 16, color: "#f8fafc" }}>
              Comp Matchup: {summary.ally.dominantArchetype} vs. {summary.enemy.dominantArchetype}
            </strong>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: 999,
                background: triangleBadge.bg,
                border: `1px solid ${triangleBadge.border}`,
                color: triangleBadge.color,
              }}
            >
              {triangleBadge.label}
            </span>
          </div>
          {summary.enemy.derivedThreatProfile.hasHeavyHealing && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: "3px 10px",
                borderRadius: 999,
                background: "#451a03",
                border: "1px solid #f59e0b",
                color: "#fde68a",
              }}
            >
              Anti-Heal Required (Enemy Heavy Healing)
            </span>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 12,
          }}
        >
          <div style={{ padding: 12, background: "#0f172a", borderRadius: 8, border: "1px solid #334155" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8", marginBottom: 4 }}>
              GAME PLAN
            </div>
            <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.45 }}>
              {summary.gamePlan}
            </div>
          </div>
          <div style={{ padding: 12, background: "#0f172a", borderRadius: 8, border: "1px solid #334155" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#22c55e", marginBottom: 4 }}>
              PLAYING AHEAD
            </div>
            <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.45 }}>
              {summary.aheadPlan}
            </div>
          </div>
          <div style={{ padding: 12, background: "#0f172a", borderRadius: 8, border: "1px solid #334155" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#f59e0b", marginBottom: 4 }}>
              PLAYING BEHIND
            </div>
            <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.45 }}>
              {summary.behindPlan}
            </div>
          </div>
        </div>
      </section>

      {/* Top Recommended Picks for Your Role */}
      <section
        style={{
          padding: 16,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 16, color: "#f8fafc" }}>
            Top Recommended Picks for {targetRole}
          </h3>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>
            35% Ally Fit · 30% Comp Counter · 25% Lane Counter · 10% Meta
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: 12,
          }}
        >
          {summary.recommendations.map((rec, idx) => {
            const measured = metaRows?.find((row) => row.championId === rec.champion.id && row.rankTier === "diamond_plus" && row.lane === targetRole)
              ?? metaRows?.find((row) => row.championId === rec.champion.id && row.rankTier === "diamond_plus" && row.lane === "All");
            return (
            <div
              key={rec.champion.id}
              style={{
                padding: 12,
                background: "#0f172a",
                border: idx === 0 ? "1px solid #38bdf8" : "1px solid #334155",
                borderRadius: 8,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <GameIcon
                      src={rec.champion.avatar}
                      alt={rec.champion.name}
                      size={36}
                      rounded="full"
                      accent="#38bdf8"
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: "#f8fafc" }}>
                        #{idx + 1} {rec.champion.name}
                      </div>
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>
                        Score: <strong style={{ color: "#38bdf8" }}>{rec.totalScore}</strong>
                         <EvidenceBadge label="Heuristic" />
                        {measured && measured.winRate > 0 && <div>
                          CN Diamond+ {measured.winRate.toFixed(1)}% WR{" "}
                          <EvidenceBadge label="Measured" date={measured.statDate} />
                        </div>}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Toggle Comfort Main"
                    onClick={() => toggleComfort(rec.champion.id)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: comfortIds.has(rec.champion.id) ? "#fbbf24" : "#64748b",
                      cursor: "pointer",
                      fontSize: 15,
                      padding: 2,
                    }}
                  >
                    {comfortIds.has(rec.champion.id) ? "★" : "☆"}
                  </button>
                </div>

                <div style={{ marginTop: 8, fontSize: 11, color: "#cbd5e1", display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(["allyFit", "compCounter", "laneCounter", "meta"] as const).map((factor) => (
                    <span key={factor} style={{ border: "1px solid #475569", borderRadius: 999, padding: "2px 7px" }}>
                      +{{ allyFit: "Ally Fit", compCounter: "Comp Counter", laneCounter: "Lane Counter", meta: "Meta" }[factor]} {rec.factors[factor].toFixed(1)}
                    </span>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  <span style={{ padding: "3px 7px", borderRadius: 999, color: rec.winProbDeltaPct >= 0 ? "#bbf7d0" : "#fecaca", background: rec.winProbDeltaPct >= 0 ? "#052e16" : "#450a0a", border: `1px solid ${rec.winProbDeltaPct >= 0 ? "#166534" : "#991b1b"}` }} title={rec.impactTags.join(" • ")}>
                    {draftEdge(rec.winProbDeltaPct, rec.winProbDeltaPct >= 0 ? "allies" : "enemies")}
                  </span>
                  {rec.laneMatchup && rec.laneMatchup.bucket !== "unlisted" && <span style={{ padding: "3px 7px", borderRadius: 999, color: rec.laneMatchup.winRateDelta >= 0 ? "#bbf7d0" : "#fecaca", background: "#082f49", border: "1px solid #0369a1" }} title={rec.laneMatchup.reason}>Lane · {matchupVerdicts[rec.laneMatchup.bucket]}</span>}
                  <span style={{ padding: "3px 7px", borderRadius: 999, color: "#bae6fd", background: "#082f49", border: "1px solid #0369a1" }} title={rec.allyReasons.join(" • ")}>
                    Ally Synergy {rec.allySynergyScore}
                  </span>
                  <span style={{ padding: "3px 7px", borderRadius: 999, color: "#fecdd3", background: "#4c0519", border: "1px solid #9f1239" }} title={rec.enemyReasons.join(" • ")}>
                    Enemy Counter {rec.enemyCounterScore}
                  </span>
                </div>
                {rec.impactTags.length > 0 && <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
                  {rec.impactTags.map((tag) => <span key={tag} style={{ color: "#cbd5e1", fontSize: 10 }}>• {tag}</span>)}
                </div>}

                <ul style={{ margin: "8px 0 0", paddingLeft: 16, fontSize: 12, color: "#94a3b8" }}>
                  {[...rec.allyReasons, ...rec.enemyReasons, ...rec.reasons].filter((r, i, all) => all.indexOf(r) === i).slice(0, 3).map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => assignSlot("ally", targetRoleIndex, rec.champion.id)}
                  style={{
                    flex: 1,
                    padding: "5px 8px",
                    fontSize: 12,
                    borderRadius: 6,
                    background: "#0284c7",
                    borderColor: "#38bdf8",
                    color: "#f8fafc",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Lock Ally
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSyncToOptimizer(rec.champion.id, summary.enemy.derivedThreatProfile, targetRole, enemyLanerId)
                  }
                  style={{
                    flex: 1,
                    padding: "5px 8px",
                    fontSize: 12,
                    borderRadius: 6,
                    background: "#1e293b",
                    borderColor: "#475569",
                    color: "#e2e8f0",
                    cursor: "pointer",
                  }}
                >
                  Optimize Build
                </button>
              </div>
            </div>
            );
          })}
        </div>
      </section>

      {/* Structural Checklist & Power Curve Comparison */}
      <section style={{ background: "#1e293b", borderRadius: 10, padding: 14 }}>
        <h3 style={{ marginTop: 0 }}>Game-State Resilience</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          {([["Ally", summary.ally], ["Enemy", summary.enemy]] as const).map(([side, team]) => (
            <div key={side}>
              <strong>{side}</strong>
              {([["Ahead", "closingAhead"], ["Stall", "stallingBehind"], ["Flip", "flippingBehind"]] as const).map(([label, key]) => (
                <label key={key} style={{ display: "grid", gridTemplateColumns: "45px 1fr 28px", alignItems: "center", gap: 6 }}>
                  {label}<meter min={0} max={100} value={team.resilience[key]} aria-label={`${side} ${label}`} />
                  {team.resilience[key]}
                </label>
              ))}
              {team.gapAlerts.includes("Low Waveclear — collapse risk if behind") && (
                <span style={{ display: "inline-block", color: "#fcd34d", border: "1px solid #92400e", borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>
                  Low Waveclear — collapse risk if behind
                </span>
              )}
            </div>
          ))}
        </div>
      </section>
      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 16,
        }}
      >
        {/* Structural Checklist & Gap Alerts */}
        <div
          style={{
            padding: 16,
            background: "#1e293b",
            border: "1px solid #334155",
            borderRadius: 10,
          }}
        >
          <h3 style={{ margin: "0 0 12px", fontSize: 16, color: "#f8fafc" }}>
            Ally Structural Checklist &amp; Gap Alerts
          </h3>

          {/* AD / AP Split Bar */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
              <span style={{ color: "#fca5a5" }}>Physical {summary.ally.physicalPct}%</span>
              <span style={{ color: "#93c5fd" }}>Magic {summary.ally.magicPct}%</span>
            </div>
            <div
              style={{
                height: 10,
                borderRadius: 999,
                overflow: "hidden",
                display: "flex",
                background: "#0f172a",
              }}
            >
              <div style={{ width: `${summary.ally.physicalPct}%`, background: "#ef4444" }} />
              <div style={{ width: `${summary.ally.magicPct}%`, background: "#3b82f6" }} />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8, marginBottom: 12 }}>
            {(
              [
                ["Engage", summary.ally.totals.engage],
                ["Peel", summary.ally.totals.peel],
                ["Frontline", summary.ally.totals.frontline],
                ["Waveclear", summary.ally.totals.waveclear],
                ["Mobility", summary.ally.totals.mobility],
              ] as const
            ).map(([label, val]) => (
              <div
                key={label}
                style={{
                  padding: "8px 6px",
                  background: "#0f172a",
                  borderRadius: 6,
                  border: "1px solid #334155",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 11, color: "#94a3b8" }}>{label}</div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: val >= 5 ? "#22c55e" : val >= 3 ? "#f8fafc" : "#f59e0b",
                  }}
                >
                  {val.toFixed(1)}
                </div>
              </div>
            ))}
          </div>

          {summary.ally.gapAlerts.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {summary.ally.gapAlerts.map((alert, i) => (
                <div
                  key={i}
                  style={{
                    padding: "6px 10px",
                    borderRadius: 6,
                    background: "#451a03",
                    border: "1px solid #f59e0b",
                    color: "#fde68a",
                    fontSize: 12,
                  }}
                >
                  ⚠ {alert}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "#86efac" }}>
              ✓ No critical structural gaps detected.
            </div>
          )}
        </div>

        {/* Early / Mid / Late Power Curve Comparison */}
        <div
          style={{
            padding: 16,
            background: "#1e293b",
            border: "1px solid #334155",
            borderRadius: 10,
          }}
        >
          <h3 style={{ margin: "0 0 12px", fontSize: 16, color: "#f8fafc" }}>
            Early / Mid / Late Power Curve
          </h3>
          {(
            [
              ["Early (0–5m)", summary.ally.earlyScore, summary.enemy.earlyScore],
              ["Mid (5–12m)", summary.ally.midScore, summary.enemy.midScore],
              ["Late (12m+)", summary.ally.lateScore, summary.enemy.lateScore],
            ] as const
          ).map(([stage, allyVal, enemyVal]) => (
            <div key={stage} style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                <span style={{ color: "#e2e8f0", fontWeight: 600 }}>{stage}</span>
                <span style={{ color: "#94a3b8" }}>
                  <strong style={{ color: "#38bdf8" }}>Ally {allyVal}</strong> vs{" "}
                  <strong style={{ color: "#f43f5e" }}>Enemy {enemyVal}</strong>
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ height: 7, background: "#0f172a", borderRadius: 999, overflow: "hidden" }}>
                  <div style={{ width: `${allyVal}%`, height: "100%", background: "#38bdf8" }} />
                </div>
                <div style={{ height: 7, background: "#0f172a", borderRadius: 999, overflow: "hidden" }}>
                  <div style={{ width: `${enemyVal}%`, height: "100%", background: "#f43f5e" }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Champion Picker Modal */}
      {pickerSlot && (
        <div
          onClick={() => setPickerSlot(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(2, 6, 23, 0.78)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 520,
              maxHeight: "80vh",
              background: "#1e293b",
              border: "1px solid #475569",
              borderRadius: 12,
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ color: "#f8fafc", fontSize: 15 }}>
                Pick {pickerSlot.side === "ally" ? "Ally" : "Enemy"} {ROLES[pickerSlot.index]}
              </strong>
              <button
                type="button"
                onClick={() => setPickerSlot(null)}
                style={{
                  background: "#0f172a",
                  borderColor: "#475569",
                  color: "#cbd5e1",
                  borderRadius: 6,
                  padding: "4px 10px",
                  cursor: "pointer",
                }}
              >
                Esc
              </button>
            </div>

            <input
              ref={searchInputRef}
              type="text"
              placeholder="Type champion name..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setHighlightIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setPickerSlot(null);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlightIdx((i) => Math.min(i + 1, filteredPickerChamps.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlightIdx((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter" && filteredPickerChamps[highlightIdx]) {
                  e.preventDefault();
                  assignSlot(
                    pickerSlot.side,
                    pickerSlot.index,
                    filteredPickerChamps[highlightIdx].id
                  );
                }
              }}
              style={{
                padding: "8px 12px",
                borderRadius: 8,
                background: "#0f172a",
                border: "1px solid #38bdf8",
                color: "#f8fafc",
                fontSize: 14,
              }}
            />

            <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
              {filteredPickerChamps.slice(0, 40).map((c, idx) => {
                const alreadyPicked = pickedSet.has(c.id);
                const highlighted = idx === highlightIdx;
                return (
                  <div
                    key={c.id}
                    onClick={() => assignSlot(pickerSlot.side, pickerSlot.index, c.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "6px 10px",
                      borderRadius: 8,
                      cursor: "pointer",
                      background: highlighted ? "#0369a1" : "#0f172a",
                      opacity: alreadyPicked ? 0.55 : 1,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <GameIcon src={c.avatar} alt={c.name} size={28} rounded="full" />
                      <span style={{ color: "#f8fafc", fontSize: 13, fontWeight: 600 }}>
                        {comfortIds.has(c.id) ? "★ " : ""}
                        {c.name}
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: "#94a3b8" }}>
                      {alreadyPicked ? "Picked" : c.championClass ?? ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
