import type { BuildConfig, Item } from "../engine/types";
import { GameIcon } from "./GameIcon";

export interface BuildPreset {
  id: string;
  championId: string;
  source: "WildRiftFire" | "WildRiftCore" | "WR-META" | "Custom";
  label: string;
  patch: string;
  build: BuildConfig;
}

export interface SavedCookedBuild {
  id: string;
  championId: string;
  label: string;
  createdAt: string;
  build: BuildConfig;
}

interface PresetBenchmarkBarProps {
  championId: string;
  presets: BuildPreset[];
  cookedBuilds?: SavedCookedBuild[];
  itemMap?: Map<string, Item>;
  onLoadA: (build: BuildConfig) => void;
  onLoadB: (build: BuildConfig) => void;
  onDeleteCooked?: (id: string) => void;
}

export function PresetBenchmarkBar({
  championId,
  presets,
  cookedBuilds = [],
  itemMap,
  onLoadA,
  onLoadB,
  onDeleteCooked,
}: PresetBenchmarkBarProps) {
  const matching = presets.filter((p) => p.championId === championId);
  const matchingCooked = cookedBuilds.filter((c) => c.championId === championId);
  if (matching.length === 0 && matchingCooked.length === 0) return null;

  return (
    <section
      style={{
        padding: 16,
        background: "#1e293b",
        border: "1px solid #334155",
        borderRadius: 10,
        marginBottom: 22,
      }}
    >
      <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>
        Benchmark Against Meta Sites & My Cooked Builds
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {matching.map((preset) => (
          <div
            key={preset.id}
            style={{
              background: "#0f172a",
              border: "1px solid #334155",
              borderRadius: 8,
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {preset.source}: {preset.label}
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>
                Patch {preset.patch} • {preset.build.itemIds.length} items
              </div>
              {itemMap && preset.build.itemIds.length > 0 && (
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
                  {preset.build.itemIds.map((id, idx) => {
                    const item = itemMap.get(id);
                    return (
                      <GameIcon
                        key={`${id}-${idx}`}
                        src={item?.icon}
                        alt={item?.name ?? id}
                        size={28}
                      />
                    );
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onLoadA(preset.build)}
              style={{ cursor: "pointer" }}
            >
              Load A
            </button>
            <button
              type="button"
              onClick={() => onLoadB(preset.build)}
              style={{ cursor: "pointer" }}
            >
              Load B
            </button>
          </div>
        ))}

        {matchingCooked.map((cooked) => (
          <div
            key={cooked.id}
            style={{
              background: "#0f172a",
              border: "1px solid #0284c7",
              borderRadius: 8,
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#38bdf8" }}>
                Cooked: {cooked.label}
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>
                {cooked.build.itemIds.length} items • Saved {cooked.createdAt}
              </div>
              {itemMap && cooked.build.itemIds.length > 0 && (
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
                  {cooked.build.itemIds.map((id, idx) => {
                    const item = itemMap.get(id);
                    return (
                      <GameIcon
                        key={`${id}-${idx}`}
                        src={item?.icon}
                        alt={item?.name ?? id}
                        size={28}
                      />
                    );
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onLoadA(cooked.build)}
              style={{ cursor: "pointer" }}
            >
              Load A
            </button>
            <button
              type="button"
              onClick={() => onLoadB(cooked.build)}
              style={{ cursor: "pointer" }}
            >
              Load B
            </button>
            {onDeleteCooked && (
              <button
                type="button"
                onClick={() => onDeleteCooked(cooked.id)}
                style={{
                  cursor: "pointer",
                  background: "#7f1d1d",
                  borderColor: "#ef4444",
                }}
              >
                Delete
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
