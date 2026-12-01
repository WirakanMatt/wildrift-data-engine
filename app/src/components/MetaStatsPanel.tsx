import { useMemo, useState } from "react";
import type { CNMetaRankRow, CNMetaRanksPayload, Champion } from "../engine/types";
import { GameIcon } from "./GameIcon";

interface MetaStatsPanelProps {
  metaRanks: CNMetaRanksPayload | null;
  champions: Champion[];
  selectedChampionId: string;
  onSelectChampion: (championId: string) => void;
}

type SortKey = "tier" | "winRate" | "pickRate" | "banRate" | "name";

const RANK_TIERS = [
  { id: "diamond_plus", label: "Diamond+" },
  { id: "master_plus", label: "Master+" },
  { id: "challenger", label: "Challenger" },
  { id: "legendary", label: "Legendary" },
] as const;

const RANK_TIER_LABELS: Record<string, string> = {
  diamond_plus: "Diamond+",
  master_plus: "Master+",
  challenger: "Challenger",
  legendary: "Legendary",
};

const RANK_FALLBACK_ORDER: Record<string, string[]> = {
  legendary: ["challenger", "master_plus", "diamond_plus"],
  challenger: ["master_plus", "diamond_plus"],
  master_plus: ["diamond_plus"],
  diamond_plus: ["master_plus", "challenger", "legendary"],
};

const LANES = ["All", "Solo", "Jungle", "Mid", "Duo", "Support"] as const;

function laneBadgeStyle(laneName: string): { bg: string; border: string; color: string } {
  switch (laneName) {
    case "Solo":
      return { bg: "#451a03", border: "#f59e0b", color: "#fde68a" };
    case "Jungle":
      return { bg: "#052e16", border: "#22c55e", color: "#bbf7d0" };
    case "Mid":
      return { bg: "#172554", border: "#3b82f6", color: "#bfdbfe" };
    case "Duo":
      return { bg: "#4c0519", border: "#f43f5e", color: "#fecdd3" };
    case "Support":
      return { bg: "#2e1065", border: "#a855f7", color: "#e9d5ff" };
    default:
      return { bg: "#1e293b", border: "#64748b", color: "#cbd5e1" };
  }
}

const TIER_ORDER: Record<string, number> = {
  "S+": 5,
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

function tierBadgeStyle(tier: string): { bg: string; border: string; color: string } {
  switch (tier) {
    case "S+":
      return { bg: "#78350f", border: "#f59e0b", color: "#fde68a" };
    case "S":
      return { bg: "#0c4a6e", border: "#38bdf8", color: "#bae6fd" };
    case "A":
      return { bg: "#14532d", border: "#22c55e", color: "#bbf7d0" };
    case "B":
      return { bg: "#1e293b", border: "#64748b", color: "#cbd5e1" };
    default:
      return { bg: "#450a0a", border: "#ef4444", color: "#fecaca" };
  }
}

function fallbackTier(winRate: number, pickRate: number, banRate: number): string {
  const presence = pickRate + banRate * 0.75;
  const score = (winRate - 50) * 2.2 + Math.min(presence, 60) * 0.18;
  if (winRate >= 52.5 && score >= 7.5) return "S+";
  if (score >= 4.5 || (winRate >= 51.5 && presence >= 12)) return "S";
  if (score >= 1.0 || winRate >= 50) return "A";
  if (score >= -2.5 || winRate >= 48) return "B";
  return "C";
}

export function MetaStatsPanel({
  metaRanks,
  champions,
  selectedChampionId,
  onSelectChampion,
}: MetaStatsPanelProps) {
  const [rankTier, setRankTier] = useState<string>("diamond_plus");
  const [lane, setLane] = useState<string>("All");
  const [search, setSearch] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("winRate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const allRows: CNMetaRankRow[] = useMemo(() => {
    if (metaRanks && metaRanks.rows.length > 0) {
      return metaRanks.rows;
    }
    return champions
      .filter((c) => c.cnRankStats && c.cnRankStats.winRate > 0)
      .map((c) => {
        const s = c.cnRankStats!;
        return {
          championId: c.id,
          cnHeroId: c.cnHeroId ?? "",
          name: c.name,
          avatar: c.avatar ?? "",
          class: c.championClass,
          subclass: c.subclass,
          lane: "All",
          rankTier: "diamond_plus",
          winRate: Number(s.winRate.toFixed(2)),
          pickRate: Number(s.pickRate.toFixed(2)),
          banRate: Number(s.banRate.toFixed(2)),
          tier: fallbackTier(s.winRate, s.pickRate, s.banRate),
          statDate: s.statDate,
        };
      });
  }, [metaRanks, champions]);

  const availableTiers = useMemo(
    () => new Set(allRows.map((r) => r.rankTier)),
    [allRows]
  );

  const availableLanes = useMemo(() => {
    const lanes = new Set(
      allRows.filter((r) => r.rankTier === rankTier).map((r) => r.lane)
    );
    if (lanes.size > 0) {
      lanes.add("All");
    }
    return lanes;
  }, [allRows, rankTier]);

  const { activeScopeRows, effectiveRankTier, effectiveLane, fallbackReason } = useMemo(() => {
    const matchScope = (tier: string, targetLane: string) =>
      allRows.filter(
        (row) => row.rankTier === tier && (targetLane === "All" || row.lane === targetLane)
      );

    const direct = matchScope(rankTier, lane);
    if (direct.length > 0) {
      return {
        activeScopeRows: direct,
        effectiveRankTier: rankTier,
        effectiveLane: lane,
        fallbackReason: null as string | null,
      };
    }

    for (const altTier of RANK_FALLBACK_ORDER[rankTier] ?? []) {
      const altRows = matchScope(altTier, lane);
      if (altRows.length > 0) {
        return {
          activeScopeRows: altRows,
          effectiveRankTier: altTier,
          effectiveLane: lane,
          fallbackReason: `No ${RANK_TIER_LABELS[rankTier] ?? rankTier} data for ${lane} lane — showing ${RANK_TIER_LABELS[altTier] ?? altTier} (${lane}) instead.`,
        };
      }
    }

    if (lane !== "All") {
      const tierAllRows = matchScope(rankTier, "All");
      if (tierAllRows.length > 0) {
        return {
          activeScopeRows: tierAllRows,
          effectiveRankTier: rankTier,
          effectiveLane: "All",
          fallbackReason: `No ${lane} lane rows found in ${RANK_TIER_LABELS[rankTier] ?? rankTier} — showing all lanes for ${RANK_TIER_LABELS[rankTier] ?? rankTier}.`,
        };
      }
    }

    return {
      activeScopeRows: [] as CNMetaRankRow[],
      effectiveRankTier: rankTier,
      effectiveLane: lane,
      fallbackReason: null as string | null,
    };
  }, [allRows, rankTier, lane]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activeScopeRows.filter((row) => {
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.championId.toLowerCase().includes(q) ||
        row.lane.toLowerCase().includes(q) ||
        (row.class ?? "").toLowerCase().includes(q) ||
        (row.subclass ?? "").toLowerCase().includes(q)
      );
    });

    const deduped = Array.from(
      list.reduce((acc, row) => {
        const key = lane === "All" ? row.championId : `${row.championId}:${row.lane}`;
        const existing = acc.get(key);
        if (
          !existing ||
          row.pickRate > existing.pickRate ||
          (row.pickRate === existing.pickRate && row.winRate > existing.winRate)
        ) {
          acc.set(key, row);
        }
        return acc;
      }, new Map<string, CNMetaRankRow>()).values()
    );

    return [...deduped].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === "tier") {
        cmp = (TIER_ORDER[a.tier] ?? 0) - (TIER_ORDER[b.tier] ?? 0);
        if (cmp === 0) cmp = a.winRate - b.winRate;
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      return sortDir === "desc" ? -cmp : cmp;
    });
  }, [activeScopeRows, lane, search, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  const sortIndicator = (key: SortKey) =>
    sortKey === key ? (sortDir === "desc" ? " ▼" : " ▲") : "";

  const latestDate = filteredRows[0]?.statDate || metaRanks?.updatedAt?.slice(0, 10) || "";

  return (
    <section
      style={{
        padding: 18,
        background: "#1e293b",
        border: "1px solid #334155",
        borderRadius: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 14,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 20, color: "#f8fafc" }}>
            CN Server Ranked Meta Stats
          </h2>
          <small style={{ color: "#94a3b8" }}>
            Click any champion row to load them into the Build Optimizer &amp; Analyzer
            {latestDate ? ` • Data Date: ${latestDate}` : ""}
            {metaRanks?.patch ? ` • Patch ${metaRanks.patch}` : ""}
          </small>
        </div>

        <input
          type="text"
          placeholder="Search champion, class, subclass..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 240 }}
        />
      </div>

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <strong style={{ fontSize: 13, color: "#cbd5e1", marginRight: 4 }}>Rank Tier:</strong>
          {RANK_TIERS.map((rt) => {
            const active = rankTier === rt.id;
            const hasData = availableTiers.has(rt.id);
            return (
              <button
                key={rt.id}
                type="button"
                onClick={() => setRankTier(rt.id)}
                style={{
                  padding: "5px 12px",
                  minHeight: 32,
                  fontSize: 12.5,
                  cursor: "pointer",
                  borderRadius: 999,
                  background: active ? "#0369a1" : "#0f172a",
                  borderColor: active ? "#38bdf8" : "#475569",
                  color: active ? "#f8fafc" : hasData ? "#cbd5e1" : "#64748b",
                  fontWeight: active ? 700 : 500,
                }}
              >
                {rt.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <strong style={{ fontSize: 13, color: "#cbd5e1", marginRight: 4 }}>Lane:</strong>
          {LANES.map((ln) => {
            const active = lane === ln;
            const hasData = availableLanes.has(ln);
            return (
              <button
                key={ln}
                type="button"
                aria-pressed={active}
                onClick={() => setLane(ln)}
                style={{
                  padding: "5px 12px",
                  minHeight: 32,
                  fontSize: 12.5,
                  cursor: "pointer",
                  pointerEvents: "auto",
                  borderRadius: 999,
                  background: active ? "#0369a1" : "#0f172a",
                  borderColor: active ? "#38bdf8" : "#475569",
                  color: active ? "#f8fafc" : hasData ? "#cbd5e1" : "#94a3b8",
                  fontWeight: active ? 700 : 500,
                }}
              >
                {ln}
              </button>
            );
          })}
        </div>
      </div>

      {fallbackReason && (
        <div
          role="status"
          style={{
            marginBottom: 12,
            padding: "9px 13px",
            borderRadius: 8,
            background: "rgba(245, 158, 11, 0.12)",
            border: "1px solid rgba(245, 158, 11, 0.45)",
            color: "#fde68a",
            fontSize: 12.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span>{fallbackReason}</span>
          <span style={{ fontSize: 11.5, color: "#cbd5e1" }}>
            Active: {RANK_TIER_LABELS[effectiveRankTier] ?? effectiveRankTier} · {effectiveLane}
          </span>
        </div>
      )}

      {filteredRows.length === 0 ? (
        <div
          style={{
            padding: 24,
            background: "#0f172a",
            border: "1px solid #334155",
            borderRadius: 8,
            color: "#94a3b8",
            textAlign: "center",
          }}
        >
          {activeScopeRows.length > 0 && search.trim() ? (
            <>
              No champions match &ldquo;{search.trim()}&rdquo; in{" "}
              {RANK_TIER_LABELS[effectiveRankTier] ?? effectiveRankTier} · {effectiveLane}.{" "}
              <button
                type="button"
                onClick={() => setSearch("")}
                style={{
                  marginLeft: 8,
                  padding: "3px 10px",
                  minHeight: 28,
                  fontSize: 12,
                  cursor: "pointer",
                  borderColor: "#38bdf8",
                  color: "#38bdf8",
                }}
              >
                Clear search
              </button>
            </>
          ) : (
            <>
              No CN meta rows found for this Rank Tier / Lane filter. Run{" "}
              <code>python3 pipeline/fetch_cn.py</code> to refresh{" "}
              <code>meta_ranks.json</code>.
            </>
          )}
        </div>
      ) : (
        <div style={{ overflowX: "auto", borderRadius: 8, border: "1px solid #334155" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              background: "#0f172a",
              fontSize: 13.5,
            }}
          >
            <thead>
              <tr style={{ background: "#162032", borderBottom: "1px solid #334155", color: "#cbd5e1" }}>
                <th style={{ padding: "10px 12px", textAlign: "left", width: 48 }}>#</th>
                <th
                  onClick={() => toggleSort("name")}
                  style={{ padding: "10px 12px", textAlign: "left", cursor: "pointer" }}
                >
                  Champion{sortIndicator("name")}
                </th>
                <th style={{ padding: "10px 12px", textAlign: "center" }}>Lane</th>
                <th
                  onClick={() => toggleSort("tier")}
                  style={{ padding: "10px 12px", textAlign: "center", cursor: "pointer" }}
                >
                  Tier{sortIndicator("tier")}
                </th>
                <th
                  onClick={() => toggleSort("winRate")}
                  style={{ padding: "10px 12px", textAlign: "right", cursor: "pointer" }}
                >
                  Win Rate %{sortIndicator("winRate")}
                </th>
                <th
                  onClick={() => toggleSort("pickRate")}
                  style={{ padding: "10px 12px", textAlign: "right", cursor: "pointer" }}
                >
                  Pick Rate %{sortIndicator("pickRate")}
                </th>
                <th
                  onClick={() => toggleSort("banRate")}
                  style={{ padding: "10px 12px", textAlign: "right", cursor: "pointer" }}
                >
                  Ban Rate %{sortIndicator("banRate")}
                </th>
                <th style={{ padding: "10px 12px", textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, idx) => {
                const badge = tierBadgeStyle(row.tier);
                const laneStyle = laneBadgeStyle(row.lane);
                const isSelected = row.championId === selectedChampionId;
                return (
                  <tr
                    key={`${row.rankTier}-${row.lane}-${row.championId}-${idx}`}
                    onClick={() => onSelectChampion(row.championId)}
                    style={{
                      borderBottom: "1px solid #1e293b",
                      cursor: "pointer",
                      background: isSelected ? "#0c2d48" : idx % 2 === 0 ? "#0f172a" : "#111c30",
                    }}
                  >
                    <td style={{ padding: "9px 12px", color: "#64748b", fontWeight: 600 }}>
                      {idx + 1}
                    </td>
                    <td style={{ padding: "9px 12px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <GameIcon
                          src={row.avatar}
                          alt={row.name}
                          size={32}
                          rounded="full"
                          accent={isSelected ? "#38bdf8" : "#334155"}
                        />
                        <div>
                          <div style={{ fontWeight: 700, color: "#f8fafc" }}>{row.name}</div>
                          {(row.class || row.subclass) && (
                            <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
                              {[row.class, row.subclass].filter(Boolean).join(" • ")}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: "9px 12px", textAlign: "center" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "2px 9px",
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 700,
                          background: laneStyle.bg,
                          border: `1px solid ${laneStyle.border}`,
                          color: laneStyle.color,
                        }}
                      >
                        {row.lane}
                      </span>
                    </td>
                    <td style={{ padding: "9px 12px", textAlign: "center" }}>
                      <span
                        style={{
                          display: "inline-block",
                          minWidth: 32,
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 700,
                          background: badge.bg,
                          border: `1px solid ${badge.border}`,
                          color: badge.color,
                        }}
                      >
                        {row.tier}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: "9px 12px",
                        textAlign: "right",
                        fontWeight: 700,
                        color:
                          row.winRate >= 52
                            ? "#4ade80"
                            : row.winRate < 48.5
                            ? "#f87171"
                            : "#e2e8f0",
                      }}
                    >
                      {row.winRate.toFixed(2)}%
                    </td>
                    <td style={{ padding: "9px 12px", textAlign: "right", color: "#cbd5e1" }}>
                      {row.pickRate.toFixed(2)}%
                    </td>
                    <td
                      style={{
                        padding: "9px 12px",
                        textAlign: "right",
                        color: row.banRate >= 15 ? "#fbbf24" : "#cbd5e1",
                      }}
                    >
                      {row.banRate.toFixed(2)}%
                    </td>
                    <td style={{ padding: "9px 12px", textAlign: "right" }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectChampion(row.championId);
                        }}
                        style={{
                          padding: "4px 10px",
                          minHeight: 28,
                          fontSize: 12,
                          cursor: "pointer",
                          background: isSelected ? "#0284c7" : "#1e293b",
                          borderColor: "#38bdf8",
                          color: "#f8fafc",
                        }}
                      >
                        Optimize →
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
