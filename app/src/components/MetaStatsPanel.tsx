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

const LANES = ["All", "Solo", "Jungle", "Mid", "Duo", "Support"] as const;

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

  const availableLanes = useMemo(
    () => new Set(allRows.filter((r) => r.rankTier === rankTier).map((r) => r.lane)),
    [allRows, rankTier]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allRows.filter((row) => {
      if (row.rankTier !== rankTier) return false;
      if (lane !== "All" && row.lane !== lane) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.championId.toLowerCase().includes(q) ||
        (row.class ?? "").toLowerCase().includes(q) ||
        (row.subclass ?? "").toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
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
  }, [allRows, rankTier, lane, search, sortKey, sortDir]);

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
                onClick={() => setLane(ln)}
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
                {ln}
              </button>
            );
          })}
        </div>
      </div>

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
          No CN meta rows found for this Rank Tier / Lane filter. Run{" "}
          <code>python3 pipeline/fetch_cn.py</code> to refresh{" "}
          <code>meta_ranks.json</code>.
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
                const isSelected = row.championId === selectedChampionId;
                return (
                  <tr
                    key={`${row.rankTier}-${row.lane}-${row.championId}`}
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
