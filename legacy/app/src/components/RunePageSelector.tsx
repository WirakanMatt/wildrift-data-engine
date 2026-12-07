import { useState } from "react";
import { formatRuneScaling } from "../engine/format";
import { getRuneTooltip } from "../engine/runes";
import type { BuildConfig, Rune, RunePage, RuneTree } from "../engine/types";
import { GameIcon } from "./GameIcon";

interface RunePageSelectorProps {
  config: BuildConfig;
  runes: Rune[];
  onChange: (next: BuildConfig) => void;
}

const TREES: RuneTree[] = ["Domination", "Precision", "Resolve", "Sorcery"];

function firstRuneFor(
  runes: Rune[],
  tree: RuneTree,
  row?: 1 | 2 | 3
): string {
  return (
    runes.find(
      (r) =>
        r.slot === "minor" &&
        r.tree === tree &&
        (row === undefined || r.row === row)
    )?.id ?? ""
  );
}

function resolveRunePage(config: BuildConfig, runes: Rune[]): RunePage {
  if (config.runePage) return config.runePage;

  const minors = config.minorRuneIds ?? [];
  const matchedMinors = minors
    .map((id) => runes.find((r) => r.id === id && r.slot === "minor"))
    .filter((r): r is Rune => Boolean(r));

  const inferredPrimary =
    (matchedMinors[0]?.tree as RuneTree | undefined) ?? "Domination";
  const defaultSecondary: RuneTree =
    TREES.find((t) => t !== inferredPrimary) ?? "Precision";
  const inferredSecondary =
    (matchedMinors.find((r) => r.tree && r.tree !== inferredPrimary)
      ?.tree as RuneTree | undefined) ?? defaultSecondary;

  return {
    primaryTree: inferredPrimary,
    primaryRow1:
      matchedMinors.find((r) => r.tree === inferredPrimary && r.row === 1)?.id ??
      firstRuneFor(runes, inferredPrimary, 1),
    primaryRow2:
      matchedMinors.find((r) => r.tree === inferredPrimary && r.row === 2)?.id ??
      firstRuneFor(runes, inferredPrimary, 2),
    primaryRow3:
      matchedMinors.find((r) => r.tree === inferredPrimary && r.row === 3)?.id ??
      firstRuneFor(runes, inferredPrimary, 3),
    secondaryTree: inferredSecondary,
    secondaryRune:
      matchedMinors.find((r) => r.tree === inferredSecondary)?.id ??
      firstRuneFor(runes, inferredSecondary),
  };
}

function syncMinorIds(page: RunePage): string[] {
  return [
    page.primaryRow1,
    page.primaryRow2,
    page.primaryRow3,
    page.secondaryRune,
  ].filter(Boolean);
}

export function RunePageSelector({
  config,
  runes,
  onChange,
}: RunePageSelectorProps) {
  const [expanded, setExpanded] = useState(true);

  const keystones = runes.filter((r) => r.slot === "keystone");
  const activeKeystone = keystones.find((r) => r.id === config.keystoneId);
  const page = resolveRunePage(config, runes);

  const keystoneGroups = ["Domination", "Precision", "Sorcery", "Resolve", "None"];

  function updatePage(nextPage: RunePage) {
    onChange({
      ...config,
      runePage: nextPage,
      minorRuneIds: syncMinorIds(nextPage),
    });
  }

  function handlePrimaryTreeChange(tree: RuneTree) {
    const nextSecondary =
      page.secondaryTree === tree
        ? TREES.find((t) => t !== tree) ?? "Precision"
        : page.secondaryTree;
    updatePage({
      primaryTree: tree,
      primaryRow1: firstRuneFor(runes, tree, 1),
      primaryRow2: firstRuneFor(runes, tree, 2),
      primaryRow3: firstRuneFor(runes, tree, 3),
      secondaryTree: nextSecondary,
      secondaryRune:
        nextSecondary !== page.secondaryTree
          ? firstRuneFor(runes, nextSecondary)
          : page.secondaryRune,
    });
  }

  function handleSecondaryTreeChange(tree: RuneTree) {
    updatePage({
      ...page,
      secondaryTree: tree,
      secondaryRune: firstRuneFor(runes, tree),
    });
  }

  const secondaryRunes = runes.filter(
    (r) => r.slot === "minor" && r.tree === page.secondaryTree
  );

  const activeMinorSlots: { slotLabel: string; rune: Rune | undefined }[] = [
    {
      slotLabel: `${page.primaryTree} R1`,
      rune: runes.find((r) => r.id === page.primaryRow1),
    },
    {
      slotLabel: `${page.primaryTree} R2`,
      rune: runes.find((r) => r.id === page.primaryRow2),
    },
    {
      slotLabel: `${page.primaryTree} R3`,
      rune: runes.find((r) => r.id === page.primaryRow3),
    },
    {
      slotLabel: `${page.secondaryTree} (2nd)`,
      rune: runes.find((r) => r.id === page.secondaryRune),
    },
  ];

  return (
    <div
      style={{
        marginBottom: 14,
        padding: 10,
        background: "#0f172a",
        border: "1px solid #334155",
        borderRadius: 6,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <GameIcon
            src={activeKeystone?.icon}
            alt={activeKeystone?.name ?? "Keystone"}
            size={26}
            rounded="full"
            accent="#38bdf8"
          />
          <label style={{ fontSize: 14, fontWeight: 600 }}>
            Keystone:{" "}
            <select
              value={config.keystoneId}
              onChange={(e) => {
                const nextRune = keystones.find((r) => r.id === e.target.value);
                onChange({
                  ...config,
                  keystoneId: e.target.value,
                  keystoneStacks: nextRune?.maxStacks ?? 0,
                });
              }}
            >
              {keystoneGroups.map((treeName) => {
                const groupRunes = keystones.filter(
                  (r) => (r.tree ?? "None") === treeName
                );
                if (groupRunes.length === 0) return null;
                return (
                  <optgroup key={treeName} label={treeName}>
                    {groupRunes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </label>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          style={{ fontSize: 12, cursor: "pointer" }}
        >
          {expanded ? "Hide Minor Runes" : `Edit Minor Runes (${page.primaryTree} / ${page.secondaryTree})`}
        </button>
      </div>

      {activeKeystone && activeKeystone.maxStacks > 0 && (
        <div style={{ marginTop: 6, fontSize: 12 }}>
          <label>
            Stacks ({config.keystoneStacks}/{activeKeystone.maxStacks}):{" "}
            <input
              type="range"
              min={0}
              max={activeKeystone.maxStacks}
              value={config.keystoneStacks}
              onChange={(e) =>
                onChange({ ...config, keystoneStacks: Number(e.target.value) })
              }
            />
          </label>
        </div>
      )}

      {expanded && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #1e293b" }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
            Primary Tree (3 Rows)
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {TREES.map((tree) => {
              const active = page.primaryTree === tree;
              return (
                <button
                  key={tree}
                  type="button"
                  onClick={() => handlePrimaryTreeChange(tree)}
                  style={{
                    fontSize: 12,
                    cursor: "pointer",
                    background: active ? "#0284c7" : "#1e293b",
                    borderColor: active ? "#38bdf8" : "#475569",
                    fontWeight: active ? 700 : 400,
                  }}
                >
                  {tree}
                </button>
              );
            })}
          </div>

          {([1, 2, 3] as const).map((rowNum) => {
            const rowRunes = runes.filter(
              (r) =>
                r.slot === "minor" &&
                r.tree === page.primaryTree &&
                r.row === rowNum
            );
            const selectedId =
              rowNum === 1
                ? page.primaryRow1
                : rowNum === 2
                ? page.primaryRow2
                : page.primaryRow3;

            return (
              <div
                key={rowNum}
                style={{
                  display: "flex",
                  gap: 6,
                  flexWrap: "wrap",
                  alignItems: "center",
                  marginBottom: 6,
                }}
              >
                <span style={{ fontSize: 11, color: "#94a3b8", minWidth: 42 }}>
                  Row {rowNum}:
                </span>
                {rowRunes.map((r) => {
                  const active = selectedId === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      title={getRuneTooltip(r)}
                      onClick={() => {
                        if (rowNum === 1) updatePage({ ...page, primaryRow1: r.id });
                        else if (rowNum === 2) updatePage({ ...page, primaryRow2: r.id });
                        else updatePage({ ...page, primaryRow3: r.id });
                      }}
                      style={{
                        fontSize: 14,
                        padding: "6px 12px",
                        cursor: "pointer",
                        background: active ? "#0369a1" : "#1e293b",
                        borderColor: active ? "#38bdf8" : "#334155",
                        color: active ? "#f8fafc" : "#cbd5e1",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                      }}
                    >
                      <GameIcon src={r.icon} alt={r.name} size={26} rounded="full" />
                      {r.name}
                    </button>
                  );
                })}
              </div>
            );
          })}

          <div style={{ fontSize: 12, fontWeight: 700, margin: "10px 0 6px" }}>
            Secondary Tree (Pick 1)
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {TREES.filter((t) => t !== page.primaryTree).map((tree) => {
              const active = page.secondaryTree === tree;
              return (
                <button
                  key={tree}
                  type="button"
                  onClick={() => handleSecondaryTreeChange(tree)}
                  style={{
                    fontSize: 12,
                    cursor: "pointer",
                    background: active ? "#0f766e" : "#1e293b",
                    borderColor: active ? "#2dd4bf" : "#475569",
                    fontWeight: active ? 700 : 400,
                  }}
                >
                  {tree}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {secondaryRunes.map((r) => {
              const active = page.secondaryRune === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                title={getRuneTooltip(r)}
                  onClick={() => updatePage({ ...page, secondaryRune: r.id })}
                  style={{
                    fontSize: 14,
                    padding: "6px 12px",
                    cursor: "pointer",
                    background: active ? "#115e59" : "#1e293b",
                    borderColor: active ? "#2dd4bf" : "#334155",
                    color: active ? "#f8fafc" : "#cbd5e1",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                  }}
                >
                  <GameIcon src={r.icon} alt={r.name} size={26} rounded="full" />
                  {r.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(activeKeystone || activeMinorSlots.some((s) => s.rune)) && (
        <div
          style={{
            marginTop: 8,
            padding: 8,
            background: "#1e293b",
            border: "1px solid #334155",
            borderRadius: 6,
            fontSize: 12,
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8" }}>
            Active Rune Details & Scalings
          </div>
          {activeKeystone && (
            <div style={{ lineHeight: 1.35 }}>
              <span style={{ fontWeight: 700, color: "#f8fafc" }}>
                {activeKeystone.name}
              </span>
              {formatRuneScaling(activeKeystone) && (
                <span style={{ color: "#93c5fd", marginLeft: 6 }}>
                  ({formatRuneScaling(activeKeystone)})
                </span>
              )}
              {activeKeystone.description && (
                <div style={{ color: "#cbd5e1", fontSize: 11, marginTop: 2 }}>
                  {activeKeystone.description}
                </div>
              )}
            </div>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: 6,
              paddingTop: activeKeystone ? 4 : 0,
              borderTop: activeKeystone ? "1px solid #334155" : "none",
            }}
          >
            {activeMinorSlots.map(({ slotLabel, rune }) => {
              if (!rune) return null;
              const scaling = formatRuneScaling(rune);
              return (
                <div
                  key={`${slotLabel}-${rune.id}`}
                  style={{
                    background: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: 4,
                    padding: "4px 6px",
                    fontSize: 11,
                    lineHeight: 1.3,
                  }}
                >
                  <div>
                    <span style={{ color: "#94a3b8" }}>{slotLabel}: </span>
                    <span style={{ fontWeight: 600, color: "#f8fafc" }}>
                      {rune.name}
                    </span>
                  </div>
                  {scaling && (
                    <div style={{ color: "#93c5fd", marginTop: 1 }}>{scaling}</div>
                  )}
                  {rune.description && (
                    <div style={{ color: "#cbd5e1", marginTop: 1 }}>
                      {rune.description}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
