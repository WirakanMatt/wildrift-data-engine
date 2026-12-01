import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import { BuildAnalyzerPanel } from "./components/BuildAnalyzerPanel";
import { BuildResultCard } from "./components/BuildResultCard";
import { ChampionScalingPanel } from "./components/ChampionScalingPanel";
import { CombatTriangle } from "./components/CombatTriangle";
import { ComparisonTable } from "./components/ComparisonTable";
import { DraftAdvisorPanel } from "./components/DraftAdvisorPanel";
import { GameIcon } from "./components/GameIcon";
import { ItemPickerModal } from "./components/ItemPickerModal";
import { MetaStatsPanel } from "./components/MetaStatsPanel";
import { PowerSpikeTable } from "./components/PowerSpikeTable";
import { PracticeToolVerifier } from "./components/PracticeToolVerifier";
import {
  PresetBenchmarkBar,
  type BuildPreset,
  type SavedCookedBuild,
} from "./components/PresetBenchmarkBar";
import { RunePageSelector } from "./components/RunePageSelector";
import {
  computeSlotWPAAnalysis,
  evaluateBuild,
  inferChampionArchetype,
} from "./engine/calculator";
import { formatChampionRoles, formatItemStatsSummary } from "./engine/format";
import {
  analyzeUserBuild,
  generateHybridComparison,
  generateStarterBuilds,
} from "./engine/optimizer";
import type {
  BuildConfig,
  CNMetaRanksPayload,
  Champion,
  EvaluationResult,
  Item,
  Rune,
  SlotWPABreakdown,
  TargetDummy,
  ThreatProfile,
} from "./engine/types";

interface ApiMeta {
  patch: string;
  generatedAt: string;
  counts: { champions: number; items: number; runes: number; cnCatalogTotal: number };
}

const DUMMY_PRESETS: Record<string, TargetDummy> = {
  Squishy: { maxHP: 1900, bonusHP: 0, armor: 75, mr: 45 },
  Bruiser: { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 },
  Tank: { maxHP: 3800, bonusHP: 1600, armor: 210, mr: 110 },
  "Practice Dummy": { maxHP: 10000, bonusHP: 0, armor: 100, mr: 100 },
};

const GAME_STAGE_PRESETS: Array<{
  id: string;
  label: string;
  level: number;
  dummy: TargetDummy;
}> = [
  {
    id: "lane",
    label: "Lane Phase (Lv 7 · 2 Items)",
    level: 7,
    dummy: { maxHP: 1350, bonusHP: 150, armor: 55, mr: 42 },
  },
  {
    id: "mid",
    label: "Mid Game (Lv 11 · 3.5 Items)",
    level: 11,
    dummy: { maxHP: 2100, bonusHP: 450, armor: 95, mr: 65 },
  },
  {
    id: "late",
    label: "Late Game (Lv 15 · Full Build)",
    level: 15,
    dummy: { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 },
  },
];

const COOKED_STORAGE_KEY = "wr_cooked_builds_v1";

const STANDARD_THREAT_PRESETS: Array<{ button: string; value: ThreatProfile }> = [
  {
    button: "Standard Balanced (50/50, 2800 Burst, 10% Pen)",
    value: {
      label: "Standard Balanced",
      physicalShare: 0.5,
      magicShare: 0.5,
      incomingBurst: 2800,
      enemyArmorPenPct: 0.1,
      enemyMagicPenPct: 0.1,
    },
  },
  {
    button: "Standard AD-Heavy (75/25, 3000 Burst, 15% AR Pen)",
    value: {
      label: "Standard AD-Heavy",
      physicalShare: 0.75,
      magicShare: 0.25,
      incomingBurst: 3000,
      enemyArmorPenPct: 0.15,
      enemyMagicPenPct: 0.05,
    },
  },
  {
    button: "Standard AP-Heavy (25/75, 3000 Burst, 15% MR Pen)",
    value: {
      label: "Standard AP-Heavy",
      physicalShare: 0.25,
      magicShare: 0.75,
      incomingBurst: 3000,
      enemyArmorPenPct: 0.05,
      enemyMagicPenPct: 0.15,
    },
  },
];

const FED_THREAT_PRESETS: Array<{ button: string; value: ThreatProfile }> = [
  {
    button: "2–3 Fed AD Threats (80% AD, 4600 Burst, 35% AR Pen)",
    value: {
      label: "2–3 Fed AD Threats",
      physicalShare: 0.8,
      magicShare: 0.2,
      incomingBurst: 4600,
      enemyArmorPenPct: 0.35,
      enemyMagicPenPct: 0.1,
    },
  },
  {
    button: "2–3 Fed AP Threats (80% AP, 4600 Burst, 35% MR Pen)",
    value: {
      label: "2–3 Fed AP Threats",
      physicalShare: 0.2,
      magicShare: 0.8,
      incomingBurst: 4600,
      enemyArmorPenPct: 0.1,
      enemyMagicPenPct: 0.35,
    },
  },
  {
    button: "2–3 Fed Mixed Carries (50/50, 5000 Burst, 30% Both Pen)",
    value: {
      label: "2–3 Fed Mixed Carries",
      physicalShare: 0.5,
      magicShare: 0.5,
      incomingBurst: 5000,
      enemyArmorPenPct: 0.3,
      enemyMagicPenPct: 0.3,
    },
  },
];

function loadCookedBuilds(): SavedCookedBuild[] {
  try {
    const raw = window.localStorage.getItem(COOKED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cloneBuildConfig(cfg: BuildConfig): BuildConfig {
  return {
    ...cfg,
    itemIds: [...cfg.itemIds],
    runePage: cfg.runePage ? { ...cfg.runePage } : undefined,
    minorRuneIds: cfg.minorRuneIds ? [...cfg.minorRuneIds] : undefined,
  };
}

function pickDefaultBuilds(
  champion: Champion,
  starterBuilds: ReturnType<typeof generateStarterBuilds>
): { a: BuildConfig; b: BuildConfig } | null {
  if (starterBuilds.length === 0) return null;
  const archetype = starterBuilds[0]?.archetype ?? inferChampionArchetype(champion);
  const isTankOrEnchanter = archetype === "VanguardTank" || archetype === "Enchanter";
  const defaultA = starterBuilds[0];
  const defaultB = isTankOrEnchanter
    ? starterBuilds[3] ?? starterBuilds[1] ?? starterBuilds[0]
    : starterBuilds[1] ?? starterBuilds[0];
  return {
    a: cloneBuildConfig(defaultA.build),
    b: cloneBuildConfig(defaultB.build),
  };
}

export default function App() {
  const [meta, setMeta] = useState<ApiMeta | null>(null);
  const [metaRanks, setMetaRanks] = useState<CNMetaRanksPayload | null>(null);
  const [champions, setChampions] = useState<Champion[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [runes, setRunes] = useState<Rune[]>([]);
  const [presets, setPresets] = useState<BuildPreset[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [mainView, setMainView] = useState<"optimizer" | "draft" | "meta">("optimizer");
  const [allyPicks, setAllyPicks] = useState<(string | null)[]>([null, null, null, null, null]);
  const [enemyPicks, setEnemyPicks] = useState<(string | null)[]>([null, null, null, null, null]);
  const [champSearch, setChampSearch] = useState<string>("");
  const [champId, setChampId] = useState<string>("jayce");
  const [level, setLevel] = useState<number>(13);
  const [dummy, setDummy] = useState<TargetDummy>(DUMMY_PRESETS.Bruiser);
  const [threat, setThreat] = useState<ThreatProfile>(STANDARD_THREAT_PRESETS[0].value);
  const [cookedBuilds, setCookedBuilds] = useState<SavedCookedBuild[]>(() => loadCookedBuilds());
  const [triangleOpen, setTriangleOpen] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<"stats" | "spikes" | "verify" | "scaling">("stats");
  const [pickerTarget, setPickerTarget] = useState<{
    build: "A" | "B";
    slot: number;
  } | null>(null);

  const [buildA, setBuildA] = useState<BuildConfig>({
    itemIds: [],
    keystoneId: "conqueror",
    keystoneStacks: 0,
  });

  const [buildB, setBuildB] = useState<BuildConfig>({
    itemIds: [],
    keystoneId: "conqueror",
    keystoneStacks: 0,
  });

  useEffect(() => {
    async function loadApi() {
      try {
        const [mRes, cRes, iRes, rRes, pRes, mrRes] = await Promise.all([
          fetch("./api/latest/meta.json"),
          fetch("./api/latest/champions.json"),
          fetch("./api/latest/items.json"),
          fetch("./api/latest/runes.json"),
          fetch("./api/latest/presets.json"),
          fetch("./api/latest/meta_ranks.json").catch(() => null),
        ]);
        if (!mRes.ok || !cRes.ok || !iRes.ok || !rRes.ok) {
          throw new Error("Run `python3 pipeline/fetch_cn.py` first to generate API JSON.");
        }
        const [m, c, i, r] = await Promise.all([
          mRes.json(),
          cRes.json(),
          iRes.json(),
          rRes.json(),
        ]);
        setMeta(m);
        setChampions(c);
        setItems(i);
        setRunes(r);
        if (pRes.ok) {
          setPresets(await pRes.json());
        }
        if (mrRes && mrRes.ok) {
          setMetaRanks(await mrRes.json());
        }
        if (c.length > 0) {
          const initialChamp =
            c.find((ch: Champion) => ch.id === "jayce") ?? c[0];
          setChampId(initialChamp.id);
          if (i.length > 0 && r.length > 0) {
            const initialStarters = generateStarterBuilds(
              initialChamp,
              i,
              r,
              DUMMY_PRESETS.Bruiser,
              STANDARD_THREAT_PRESETS[0].value
            );
            const defaults = pickDefaultBuilds(initialChamp, initialStarters);
            if (defaults) {
              setBuildA(defaults.a);
              setBuildB(defaults.b);
            }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load static API.");
      }
    }
    loadApi();
  }, []);

  const filteredChampions = useMemo(() => {
    const q = champSearch.trim().toLowerCase();
    if (!q) return champions;
    return champions.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        formatChampionRoles(c.roles).toLowerCase().includes(q)
    );
  }, [champions, champSearch]);

  const champion = useMemo(
    () => champions.find((c) => c.id === champId) ?? champions[0],
    [champions, champId]
  );

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const starterBuilds = useMemo(
    () =>
      champion && items.length > 0 && runes.length > 0
        ? generateStarterBuilds(champion, items, runes, dummy, threat)
        : [],
    [champion, items, runes, dummy, threat]
  );

  function handleSelectChampion(nextChampId: string, overrideThreat?: ThreatProfile) {
    setChampId(nextChampId);
    const nextChamp = champions.find((c) => c.id === nextChampId);
    if (nextChamp && items.length > 0 && runes.length > 0) {
      const nextStarters = generateStarterBuilds(
        nextChamp,
        items,
        runes,
        dummy,
        overrideThreat ?? threat
      );
      const defaults = pickDefaultBuilds(nextChamp, nextStarters);
      if (defaults) {
        setBuildA(defaults.a);
        setBuildB(defaults.b);
      }
    }
  }

  const hybridComparison = useMemo(
    () =>
      champion && items.length > 0 && runes.length > 0
        ? generateHybridComparison(champion, items, runes, dummy, threat)
        : null,
    [champion, items, runes, dummy, threat]
  );

  const evalA: EvaluationResult | null = useMemo(
    () => (champion ? evaluateBuild(champion, level, buildA, items, runes, dummy, threat) : null),
    [champion, level, buildA, items, runes, dummy, threat]
  );

  const evalB: EvaluationResult | null = useMemo(
    () => (champion ? evaluateBuild(champion, level, buildB, items, runes, dummy, threat) : null),
    [champion, level, buildB, items, runes, dummy, threat]
  );

  const slotWpaA: SlotWPABreakdown[] = useMemo(
    () =>
      champion && items.length > 0
        ? [0, 1, 2, 3, 4, 5].map((slot) =>
            computeSlotWPAAnalysis(champion, buildA, slot, items, runes, dummy, threat)
          )
        : [],
    [champion, buildA, items, runes, dummy, threat]
  );

  const slotWpaB: SlotWPABreakdown[] = useMemo(
    () =>
      champion && items.length > 0
        ? [0, 1, 2, 3, 4, 5].map((slot) =>
            computeSlotWPAAnalysis(champion, buildB, slot, items, runes, dummy, threat)
          )
        : [],
    [champion, buildB, items, runes, dummy, threat]
  );

  const optimalRefBuild = starterBuilds[0]?.build;

  const analysisA = useMemo(
    () =>
      champion && items.length > 0 && runes.length > 0
        ? analyzeUserBuild(champion, buildA, items, runes, dummy, threat, optimalRefBuild)
        : null,
    [champion, buildA, items, runes, dummy, threat, optimalRefBuild]
  );

  const analysisB = useMemo(
    () =>
      champion && items.length > 0 && runes.length > 0
        ? analyzeUserBuild(champion, buildB, items, runes, dummy, threat, optimalRefBuild)
        : null,
    [champion, buildB, items, runes, dummy, threat, optimalRefBuild]
  );

  const selectedCnMeta = useMemo(() => {
    if (!champion) return null;
    if (champion.cnRankStats && champion.cnRankStats.winRate > 0) {
      return champion.cnRankStats;
    }
    const row = metaRanks?.rows.find(
      (r) => r.championId === champion.id && r.rankTier === "diamond_plus" && r.lane === "All"
    );
    return row
      ? { winRate: row.winRate, pickRate: row.pickRate, banRate: row.banRate, statDate: row.statDate }
      : null;
  }, [champion, metaRanks]);

  if (error) {
    return (
      <div style={{ padding: 24, fontFamily: "system-ui, sans-serif", color: "#f87171" }}>
        <h2>Data API Not Found</h2>
        <p>{error}</p>
      </div>
    );
  }

  if (!champion || !evalA || !evalB) {
    return <div style={{ padding: 24, fontFamily: "system-ui" }}>Loading Wild Rift API...</div>;
  }

  function handleSlotSelect(itemId: string) {
    if (!pickerTarget) return;
    const isA = pickerTarget.build === "A";
    const targetConfig = isA ? buildA : buildB;
    const setTarget = isA ? setBuildA : setBuildB;
    const next = [...targetConfig.itemIds];
    if (!itemId) {
      if (pickerTarget.slot < next.length) next.splice(pickerTarget.slot, 1);
    } else if (pickerTarget.slot >= next.length) {
      next.push(itemId);
    } else {
      next[pickerTarget.slot] = itemId;
    }
    setTarget({ ...targetConfig, itemIds: next });
  }

  function handleApplyAnalyzerUpgrade(
    target: "A" | "B",
    slotIndex: number,
    recommendedItemId: string
  ) {
    const targetConfig = target === "A" ? buildA : buildB;
    const setTarget = target === "A" ? setBuildA : setBuildB;
    const next = [...targetConfig.itemIds];
    while (next.length <= slotIndex) {
      next.push("");
    }
    next[slotIndex] = recommendedItemId;
    setTarget({ ...targetConfig, itemIds: next.filter(Boolean) });
  }

  function handleSaveCooked(label: string, build: BuildConfig) {
    const cleanLabel = label.trim() || `${champion.name} Build`;
    const entry: SavedCookedBuild = {
      id: `${champion.id}_${Date.now()}`,
      championId: champion.id,
      label: cleanLabel,
      createdAt: new Date().toLocaleDateString(),
      build: {
        ...build,
        itemIds: [...build.itemIds],
        runePage: build.runePage ? { ...build.runePage } : undefined,
        minorRuneIds: build.minorRuneIds ? [...build.minorRuneIds] : undefined,
      },
    };
    const next = [entry, ...cookedBuilds];
    setCookedBuilds(next);
    try {
      window.localStorage.setItem(COOKED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  function handleDeleteCooked(id: string) {
    const next = cookedBuilds.filter((c) => c.id !== id);
    setCookedBuilds(next);
    try {
      window.localStorage.setItem(COOKED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  const pickerEquippedIds = pickerTarget
    ? (pickerTarget.build === "A" ? buildA : buildB).itemIds
    : [];

  return (
    <div style={{ maxWidth: 1360, margin: "0 auto", padding: "28px 32px", fontFamily: "system-ui, sans-serif" }}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
          marginBottom: 22,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <GameIcon
            src={champion.avatar}
            alt={champion.name}
            size={56}
            rounded="full"
            accent="#38bdf8"
          />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1 style={{ margin: 0 }}>Wild Rift Build Comparator</h1>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "3px 10px",
                  borderRadius: 999,
                  background: "#0f172a",
                  border: "1px solid #38bdf8",
                  color: "#38bdf8",
                }}
              >
                {champion.name} ·{" "}
                {champion.championClass && champion.subclass
                  ? `${champion.championClass} (${champion.subclass})`
                  : inferChampionArchetype(champion)}
                {champion.upcoming ? " • Upcoming" : ""}
              </span>
              {selectedCnMeta && selectedCnMeta.winRate > 0 && (
                <span
                  title={`CN Ranked Stats (${selectedCnMeta.statDate || "Latest"})`}
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: "#0f172a",
                    border: "1px solid #22c55e",
                    color: "#86efac",
                  }}
                >
                  CN: {selectedCnMeta.winRate.toFixed(1)}% WR • {selectedCnMeta.pickRate.toFixed(1)}% PR •{" "}
                  {selectedCnMeta.banRate.toFixed(1)}% BR
                </span>
              )}
            </div>
            <small style={{ color: "#94a3b8" }}>
              Patch {meta?.patch} • {champions.length} Champions • {items.length} English Items •{" "}
              {champion.abilities.length > 0
                ? "Verified Ability Kit"
                : `Archetype Rotation (${
                    champion.championClass && champion.subclass
                      ? `${champion.championClass} · ${champion.subclass}`
                      : inferChampionArchetype(champion)
                  })`}
            </small>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="text"
            placeholder="Search champion..."
            value={champSearch}
            onChange={(e) => {
              const val = e.target.value;
              setChampSearch(val);
              const q = val.trim().toLowerCase();
              if (q) {
                const match = champions.find(
                  (c) =>
                    c.name.toLowerCase().includes(q) ||
                    c.id.toLowerCase().includes(q)
                );
                if (match && match.id !== champId) {
                  handleSelectChampion(match.id);
                }
              }
            }}
            style={{ width: 160 }}
          />
          <select value={champId} onChange={(e) => handleSelectChampion(e.target.value)}>
            {filteredChampions.map((c) => {
              const roleLabel = formatChampionRoles(c.roles);
              const wr =
                c.cnRankStats && c.cnRankStats.winRate > 0
                  ? ` • ${c.cnRankStats.winRate.toFixed(1)}% WR`
                  : "";
              return (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {roleLabel ? ` (${roleLabel})` : ""}
                  {wr}
                </option>
              );
            })}
          </select>
          <label>
            Level ({level}):{" "}
            <input
              type="range"
              min={1}
              max={15}
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
            />
          </label>
        </div>
      </header>

      <nav
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 18,
          borderBottom: "1px solid #334155",
          paddingBottom: 12,
        }}
      >
        <button
          type="button"
          onClick={() => setMainView("optimizer")}
          style={{
            padding: "8px 16px",
            cursor: "pointer",
            borderRadius: 8,
            background: mainView === "optimizer" ? "#0284c7" : "#1e293b",
            borderColor: mainView === "optimizer" ? "#38bdf8" : "#475569",
            color: "#f8fafc",
            fontWeight: mainView === "optimizer" ? 700 : 500,
          }}
        >
          Build Optimizer &amp; Analyzer
        </button>
        <button
          type="button"
          onClick={() => setMainView("draft")}
          style={{
            padding: "8px 16px",
            cursor: "pointer",
            borderRadius: 8,
            background: mainView === "draft" ? "#0284c7" : "#1e293b",
            borderColor: mainView === "draft" ? "#38bdf8" : "#475569",
            color: "#f8fafc",
            fontWeight: mainView === "draft" ? 700 : 500,
          }}
        >
          Draft Advisor (5v5)
        </button>
        <button
          type="button"
          onClick={() => setMainView("meta")}
          style={{
            padding: "8px 16px",
            cursor: "pointer",
            borderRadius: 8,
            background: mainView === "meta" ? "#0284c7" : "#1e293b",
            borderColor: mainView === "meta" ? "#38bdf8" : "#475569",
            color: "#f8fafc",
            fontWeight: mainView === "meta" ? 700 : 500,
          }}
        >
          CN Meta Stats (Win / Pick / Ban Rates)
        </button>
      </nav>

      {mainView === "draft" ? (
        <DraftAdvisorPanel
          champions={champions}
          metaRanks={metaRanks}
          allyPicks={allyPicks}
          enemyPicks={enemyPicks}
          onChangeAllyPicks={setAllyPicks}
          onChangeEnemyPicks={setEnemyPicks}
          selectedChampionId={champId}
          onSyncToOptimizer={(nextChampId, derivedThreat) => {
            setThreat(derivedThreat);
            handleSelectChampion(nextChampId, derivedThreat);
            setMainView("optimizer");
          }}
        />
      ) : mainView === "meta" ? (
        <MetaStatsPanel
          metaRanks={metaRanks}
          champions={champions}
          selectedChampionId={champId}
          onSelectChampion={(id) => {
            handleSelectChampion(id);
            setMainView("optimizer");
          }}
        />
      ) : (
        <>
      <section
        style={{
          padding: 14,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
          marginBottom: 20,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: 16,
        }}
      >
        <div>
          <div style={{ marginBottom: 10 }}>
            <strong>Game Stage: </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              {GAME_STAGE_PRESETS.map((stage) => {
                const active =
                  level === stage.level &&
                  dummy.maxHP === stage.dummy.maxHP &&
                  dummy.armor === stage.dummy.armor &&
                  dummy.mr === stage.dummy.mr;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => {
                      setLevel(stage.level);
                      setDummy(stage.dummy);
                    }}
                    style={{
                      padding: "4px 10px",
                      minHeight: 30,
                      cursor: "pointer",
                      fontSize: 12,
                      borderRadius: 999,
                      background: active ? "#0369a1" : "#0f172a",
                      borderColor: active ? "#38bdf8" : "#475569",
                      color: active ? "#f8fafc" : "#cbd5e1",
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    {stage.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ marginBottom: 8 }}>
            <strong>Target Dummy: </strong>
            {Object.entries(DUMMY_PRESETS).map(([label, preset]) => (
              <button
                key={label}
                type="button"
                onClick={() => setDummy(preset)}
                style={{ marginRight: 6, marginBottom: 4, padding: "4px 10px", cursor: "pointer", fontSize: 12 }}
              >
                {label}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 13 }}>
            {(["maxHP", "bonusHP", "armor", "mr"] as const).map((field) => (
              <label key={field}>
                {field}:{" "}
                <input
                  type="number"
                  value={dummy[field]}
                  onChange={(e) => setDummy({ ...dummy, [field]: Number(e.target.value) })}
                  style={{ width: 80 }}
                />
              </label>
            ))}
          </div>
        </div>

        <div style={{ borderLeft: "1px solid #334155", paddingLeft: 18 }}>
          <div style={{ marginBottom: 6, fontSize: 14 }}>
            <strong>Standard 5v5 Team: </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              {STANDARD_THREAT_PRESETS.map((p) => (
                <button
                  key={p.button}
                  type="button"
                  onClick={() =>
                    setThreat({
                      ...p.value,
                      enemyComposition: threat.enemyComposition,
                      hasHeavyHealing: threat.hasHeavyHealing,
                    })
                  }
                  style={{
                    fontSize: 12.5,
                    padding: "4px 10px",
                    minHeight: 32,
                    cursor: "pointer",
                    background: threat.label === p.value.label ? "#0369a1" : "#1e293b",
                    borderColor: threat.label === p.value.label ? "#38bdf8" : "#475569",
                  }}
                >
                  {p.button}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: 10, fontSize: 14 }}>
            <strong style={{ color: "#fbbf24" }}>Menacing: 2–3 Fed Threats: </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              {FED_THREAT_PRESETS.map((p) => (
                <button
                  key={p.button}
                  type="button"
                  onClick={() =>
                    setThreat({
                      ...p.value,
                      enemyComposition: threat.enemyComposition,
                      hasHeavyHealing: threat.hasHeavyHealing,
                    })
                  }
                  style={{
                    fontSize: 12.5,
                    padding: "4px 10px",
                    minHeight: 32,
                    cursor: "pointer",
                    background: threat.label === p.value.label ? "#7c2d12" : "#1e293b",
                    borderColor: threat.label === p.value.label ? "#f59e0b" : "#475569",
                  }}
                >
                  {p.button}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", fontSize: 14 }}>
            <label>
              Damage Split ({Math.round((threat.physicalShare ?? 1 - threat.magicShare) * 100)}% AD /{" "}
              {Math.round(threat.magicShare * 100)}% AP):{" "}
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(threat.magicShare * 100)}
                onChange={(e) => {
                  const magic = Number(e.target.value) / 100;
                  setThreat({
                    ...threat,
                    label: "Custom",
                    magicShare: magic,
                    physicalShare: 1 - magic,
                  });
                }}
              />
            </label>
            <label>
              Incoming Burst Dmg:{" "}
              <input
                type="number"
                value={threat.incomingBurst}
                onChange={(e) =>
                  setThreat({ ...threat, label: "Custom", incomingBurst: Number(e.target.value) })
                }
                style={{ width: 96 }}
              />
            </label>
            <label>
              Enemy AR Pen %:{" "}
              <input
                type="number"
                min={0}
                max={60}
                value={Math.round((threat.enemyArmorPenPct ?? 0) * 100)}
                onChange={(e) =>
                  setThreat({
                    ...threat,
                    label: "Custom",
                    enemyArmorPenPct: Math.max(0, Math.min(60, Number(e.target.value))) / 100,
                  })
                }
                style={{ width: 72 }}
              />
            </label>
            <label>
              Enemy MR Pen %:{" "}
              <input
                type="number"
                min={0}
                max={60}
                value={Math.round((threat.enemyMagicPenPct ?? 0) * 100)}
                onChange={(e) =>
                  setThreat({
                    ...threat,
                    label: "Custom",
                    enemyMagicPenPct: Math.max(0, Math.min(60, Number(e.target.value))) / 100,
                  })
                }
                style={{ width: 72 }}
              />
            </label>
          </div>

          <div style={{ marginTop: 10, fontSize: 13.5 }}>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
                color: threat.hasHeavyHealing ? "#fca5a5" : "#cbd5e1",
                fontWeight: threat.hasHeavyHealing ? 600 : 500,
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(threat.hasHeavyHealing)}
                onChange={(e) =>
                  setThreat({
                    ...threat,
                    hasHeavyHealing: e.target.checked,
                  })
                }
              />
              Enemy Heavy Healing (Anti-Heal Needed)
            </label>
          </div>
        </div>
      </section>

      <section
        style={{
          padding: 14,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
          marginBottom: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: triangleOpen ? 12 : 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 16, color: "#f8fafc" }}>
              Combat Triangle &amp; Subclass Draft Map
            </strong>
            <span
              style={{
                fontSize: 12,
                padding: "2px 9px",
                borderRadius: 999,
                background: "#0f172a",
                border: "1px solid #475569",
                color: "#38bdf8",
                fontWeight: 600,
              }}
            >
              Enemy Comp: {threat.enemyComposition ?? "Balanced"}
            </span>
          </div>
          <button
            type="button"
            aria-expanded={triangleOpen}
            onClick={() => setTriangleOpen((open) => !open)}
            style={{
              padding: "4px 12px",
              minHeight: 30,
              fontSize: 12.5,
              cursor: "pointer",
              background: "#0f172a",
              borderColor: "#38bdf8",
              color: "#38bdf8",
              fontWeight: 600,
            }}
          >
            {triangleOpen ? "Hide Draft Map" : "Show Draft Map"}
          </button>
        </div>

        {triangleOpen && (
          <CombatTriangle
            champions={champions}
            selectedChampion={champion}
            onSelectChampion={handleSelectChampion}
            enemyComposition={threat.enemyComposition ?? "Balanced"}
            onChangeEnemyComposition={(comp) =>
              setThreat((prev) => ({ ...prev, enemyComposition: comp }))
            }
          />
        )}
      </section>

      <section
        style={{
          padding: 14,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
          marginBottom: 20,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 8 }}>
          Limit-Testing Strategy Builds (Auto-Calculated for {champion.name})
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 10 }}>
          {starterBuilds.map((sb) => (
            <div
              key={sb.id}
              style={{
                background: "#0f172a",
                border: "1px solid #334155",
                borderRadius: 6,
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#38bdf8" }}>
                  {sb.label}
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
                  {sb.description}
                </div>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", margin: "6px 0 8px" }}>
                  {sb.build.itemIds.map((id, idx) => {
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
                <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                  {sb.build.itemIds
                    .map((id) => itemMap.get(id)?.name ?? id)
                    .join(" → ")}
                </div>
                <BuildResultCard
                  evaluation={sb.evaluation}
                  archetype={sb.archetype}
                  isSupportRole={champion.championClass === "Controller" || champion.subclass === "Catcher"}
                />
                {sb.explanation && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "8px 10px",
                      background: "#162032",
                      border: "1px solid #334155",
                      borderRadius: 6,
                      fontSize: 12,
                      color: "#cbd5e1",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ fontWeight: 700, color: "#93c5fd" }}>
                      {sb.explanation.headline}
                    </div>
                    <div>
                      <strong style={{ color: "#e2e8f0" }}>Core:</strong>{" "}
                      {sb.explanation.coreSynergy}
                    </div>
                    <div>
                      <strong style={{ color: "#e2e8f0" }}>Threat:</strong>{" "}
                      {sb.explanation.threatAdaptation}
                    </div>
                    <div>
                      <strong style={{ color: "#e2e8f0" }}>Curve &amp; Rune:</strong>{" "}
                      {sb.explanation.powerCurveNote} {sb.explanation.runeSynergy}
                    </div>
                  </div>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>
                  {sb.archetype === "Enchanter"
                    ? `H&S/s ${sb.evaluation.healShieldPerSec.toFixed(0)} • Burst ${sb.evaluation.comboBurst.toFixed(0)} • EHP ${sb.evaluation.weightedEHP.toFixed(0)}`
                    : sb.archetype === "VanguardTank"
                    ? `Burst ${sb.evaluation.comboBurst.toFixed(0)} • DPS ${sb.evaluation.autoDps.toFixed(0)} • EHP ${sb.evaluation.weightedEHP.toFixed(0)} • Peel ${sb.evaluation.peelScore.toFixed(0)}`
                    : `Burst ${sb.evaluation.comboBurst.toFixed(0)} • DPS ${sb.evaluation.autoDps.toFixed(0)} • EHP ${sb.evaluation.weightedEHP.toFixed(0)}`}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setBuildA(sb.build)}
                    style={{ padding: "3px 8px", fontSize: 12, cursor: "pointer" }}
                  >
                    Load → Build A
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuildB(sb.build)}
                    style={{ padding: "3px 8px", fontSize: 12, cursor: "pointer" }}
                  >
                    Load → Build B
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {hybridComparison && (
        <section
          style={{
            padding: 16,
            background: "#1e293b",
            border: "1px solid #334155",
            borderRadius: 10,
            marginBottom: 22,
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
            <div style={{ fontSize: 16, fontWeight: 700, color: "#f8fafc" }}>
              Hybrid Strategy Lab ({champion.name}: Optimal AD vs. Optimal AP vs. Optimal Hybrid)
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  setBuildA(hybridComparison.adBuild.build);
                  setBuildB(hybridComparison.apBuild.build);
                }}
                style={{ fontSize: 13, cursor: "pointer", background: "#0f172a", borderColor: "#38bdf8" }}
              >
                Compare AD (A) vs AP (B)
              </button>
              <button
                type="button"
                onClick={() => {
                  setBuildA(hybridComparison.adBuild.build);
                  setBuildB(hybridComparison.hybridBuild.build);
                }}
                style={{ fontSize: 13, cursor: "pointer", background: "#0f172a", borderColor: "#38bdf8" }}
              >
                Compare AD (A) vs Hybrid (B)
              </button>
              <button
                type="button"
                onClick={() => {
                  setBuildA(hybridComparison.apBuild.build);
                  setBuildB(hybridComparison.hybridBuild.build);
                }}
                style={{ fontSize: 13, cursor: "pointer", background: "#0f172a", borderColor: "#38bdf8" }}
              >
                Compare AP (A) vs Hybrid (B)
              </button>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: 12,
            }}
          >
            {[
              hybridComparison.adBuild,
              hybridComparison.apBuild,
              hybridComparison.hybridBuild,
            ].map((hb) => (
              <div
                key={hb.id}
                style={{
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: 8,
                  padding: "12px 14px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#38bdf8" }}>
                    {hb.label}
                  </div>
                  <div style={{ fontSize: 12.5, color: "#94a3b8", marginBottom: 6 }}>
                    {hb.description}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0 8px" }}>
                    {hb.build.itemIds.map((id, idx) => {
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
                  <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                    {hb.build.itemIds
                      .map((id) => itemMap.get(id)?.name ?? id)
                      .join(" → ")}
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12.5, color: "#cbd5e1" }}>
                    Burst {hb.evaluation.comboBurst.toFixed(0)} • DPS {hb.evaluation.autoDps.toFixed(0)} • EHP {hb.evaluation.weightedEHP.toFixed(0)}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setBuildA(hb.build)}
                      style={{ padding: "4px 10px", fontSize: 12.5, minHeight: 32, cursor: "pointer" }}
                    >
                      Load → Build A
                    </button>
                    <button
                      type="button"
                      onClick={() => setBuildB(hb.build)}
                      style={{ padding: "4px 10px", fontSize: 12.5, minHeight: 32, cursor: "pointer" }}
                    >
                      Load → Build B
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <PresetBenchmarkBar
        championId={champion.id}
        cookedBuilds={cookedBuilds}
        itemMap={itemMap}
        onDeleteCooked={handleDeleteCooked}
        onLoadA={setBuildA}
        onLoadB={setBuildB}
        presets={presets}
      />

      <div className="build-editors-row">
        <BuildEditor
          championName={champion.name}
          config={buildA}
          evalResult={evalA}
          itemMap={itemMap}
          level={level}
          onChange={setBuildA}
          onPickSlot={(slot) => setPickerTarget({ build: "A", slot })}
          onSaveCooked={handleSaveCooked}
          runes={runes}
          saveButtonLabel="Save Build A"
          slotWpa={slotWpaA}
          title="Build A"
          warnings={evalA.stats.warnings}
        />
        <div
          className="swap-builds-col"
          style={{ display: "flex", flexDirection: "column", gap: 8 }}
        >
          <button
            type="button"
            title="Swap Build A and Build B (including rune pages)"
            onClick={() => {
              setBuildA(buildB);
              setBuildB(buildA);
            }}
            style={{
              cursor: "pointer",
              background: "#0f172a",
              borderColor: "#38bdf8",
              color: "#38bdf8",
              fontWeight: 700,
              whiteSpace: "nowrap",
              padding: "8px 12px",
            }}
          >
            Swap A ↔ B
          </button>
          <button
            type="button"
            title="Reset Build A and Build B to live kit-tailored optimizer builds"
            onClick={() => {
              const defaults = pickDefaultBuilds(champion, starterBuilds);
              if (defaults) {
                setBuildA(defaults.a);
                setBuildB(defaults.b);
              }
            }}
            style={{
              cursor: "pointer",
              background: "#0f172a",
              borderColor: "#475569",
              color: "#cbd5e1",
              fontWeight: 600,
              fontSize: 12,
              whiteSpace: "nowrap",
              padding: "6px 10px",
            }}
          >
            Reset A/B to Optimal
          </button>
        </div>
        <BuildEditor
          championName={champion.name}
          config={buildB}
          evalResult={evalB}
          itemMap={itemMap}
          level={level}
          onChange={setBuildB}
          onPickSlot={(slot) => setPickerTarget({ build: "B", slot })}
          onSaveCooked={handleSaveCooked}
          runes={runes}
          saveButtonLabel="Save Build B"
          slotWpa={slotWpaB}
          title="Build B"
          warnings={evalB.stats.warnings}
        />
      </div>

      {analysisA && analysisB && (
        <BuildAnalyzerPanel
          championName={champion.name}
          analysisA={analysisA}
          analysisB={analysisB}
          itemMap={itemMap}
          onApplyUpgrade={handleApplyAnalyzerUpgrade}
        />
      )}

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {(
          [
            ["stats", "Stats & Survivability Comparison"],
            ["spikes", "1-, 2-, and 3-Item Power Spikes"],
            ["verify", "Practice Tool Verification"],
            ["scaling", "Champion Scaling & Abilities"],
          ] as const
        ).map(([tabKey, tabLabel]) => {
          const active = activeTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              style={{
                padding: "8px 14px",
                cursor: "pointer",
                background: active ? "#0284c7" : "#1e293b",
                borderColor: active ? "#38bdf8" : "#475569",
                fontWeight: active ? 700 : 500,
              }}
            >
              {tabLabel}
            </button>
          );
        })}
      </div>

      {activeTab === "stats" && (
        <>
          <ComparisonTable
            evalA={evalA}
            evalB={evalB}
            itemMap={itemMap}
            slotWpaA={slotWpaA}
            slotWpaB={slotWpaB}
          />

          <section
            style={{
              marginTop: 18,
              padding: 16,
              background: "#1e293b",
              border: "1px solid #334155",
              borderRadius: 10,
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 16,
            }}
          >
            {[
              { label: "Build A Utility & Peel Coverage", tags: evalA.stats.utilityTags },
              { label: "Build B Utility & Peel Coverage", tags: evalB.stats.utilityTags },
            ].map(({ label, tags }) => (
              <div key={label}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{label}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {tags.length > 0 ? (
                    tags.map((tag) => (
                      <span
                        key={tag}
                        style={{
                          padding: "3px 10px",
                          borderRadius: 999,
                          fontSize: 13,
                          background: "#0f172a",
                          border: "1px solid #475569",
                          color: "#e2e8f0",
                        }}
                      >
                        {tag}
                      </span>
                    ))
                  ) : (
                    <span style={{ fontSize: 13, color: "#94a3b8" }}>No utility/peel passives</span>
                  )}
                </div>
              </div>
            ))}
          </section>
        </>
      )}

      {activeTab === "spikes" && (
        <PowerSpikeTable buildA={buildA} buildB={buildB} champion={champion} items={items} runes={runes} targetDummy={dummy} />
      )}

      {activeTab === "verify" && (
        <PracticeToolVerifier evalA={evalA} evalB={evalB} />
      )}

      {activeTab === "scaling" && (
        <ChampionScalingPanel
          champion={champion}
          activeLevel={level}
          evalA={evalA}
          evalB={evalB}
        />
      )}
        </>
      )}

      <ItemPickerModal
        isOpen={pickerTarget !== null}
        slotIndex={pickerTarget?.slot ?? 0}
        buildLabel={pickerTarget?.build ?? "A"}
        champion={champion}
        equippedItemIds={pickerEquippedIds}
        activeBuild={pickerTarget?.build === "B" ? buildB : buildA}
        level={level}
        dummy={dummy}
        threat={threat}
        runes={runes}
        items={items}
        onSelect={handleSlotSelect}
        onClear={handleSlotSelect.bind(null, "")}
        onClose={() => setPickerTarget(null)}
      />
    </div>
  );
}

function BuildEditor({
  title,
  saveButtonLabel,
  championName,
  level,
  evalResult,
  config,
  onChange,
  onPickSlot,
  onSaveCooked,
  itemMap,
  runes,
  slotWpa,
  warnings,
}: {
  title: string;
  saveButtonLabel: string;
  championName: string;
  level: number;
  evalResult: EvaluationResult;
  config: BuildConfig;
  onChange: (next: BuildConfig) => void;
  onPickSlot: (slot: number) => void;
  onSaveCooked: (label: string, config: BuildConfig) => void;
  itemMap: Map<string, Item>;
  runes: Rune[];
  slotWpa?: SlotWPABreakdown[];
  warnings: string[];
}) {
  const [cookName, setCookName] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  function clearSlot(index: number) {
    if (index >= config.itemIds.length) return;
    const next = [...config.itemIds];
    next.splice(index, 1);
    onChange({ ...config, itemIds: next });
  }

  function handleClearAll() {
    onChange({ ...config, itemIds: [] });
  }

  async function handleCopyBuild() {
    const runeName = (id: string | undefined) =>
      id ? runes.find((r) => r.id === id)?.name ?? id : "None";
    const minorIds = config.runePage
      ? [
          config.runePage.primaryRow1,
          config.runePage.primaryRow2,
          config.runePage.primaryRow3,
          config.runePage.secondaryRune,
        ].filter(Boolean)
      : config.minorRuneIds ?? [];
    const minorNames = minorIds.map((id) => runeName(id)).join(", ") || "None";
    const itemsLine = [0, 1, 2, 3, 4, 5]
      .map((slot) => {
        const id = config.itemIds[slot];
        return `${slot + 1}. ${id ? itemMap.get(id)?.name ?? id : "(Empty)"}`;
      })
      .join(" → ");

    const summary = [
      `${championName} (Lv ${level}) — ${title}`,
      `Keystone: ${runeName(config.keystoneId)} | Minor Runes: ${minorNames}`,
      `Items: ${itemsLine}`,
      `Combo Burst: ${evalResult.comboBurst.toFixed(0)} | Sustained DPS: ${evalResult.autoDps.toFixed(0)} | Weighted EHP: ${evalResult.weightedEHP.toFixed(0)}`,
    ].join("\n");

    try {
      await navigator.clipboard?.writeText(summary);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  return (
    <div style={{ border: "1px solid #334155", background: "#1e293b", borderRadius: 10, padding: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          {evalResult.wpa && (
            <span
              title="Simulated Win Probability Added (Baseline -> Post-Build Win Prob)"
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: "2px 9px",
                borderRadius: 999,
                background:
                  evalResult.wpa.wpaPoints > 0
                    ? "#14532d"
                    : evalResult.wpa.wpaPoints < 0
                    ? "#7f1d1d"
                    : "#0f172a",
                border: `1px solid ${
                  evalResult.wpa.wpaPoints > 0
                    ? "#22c55e"
                    : evalResult.wpa.wpaPoints < 0
                    ? "#ef4444"
                    : "#475569"
                }`,
                color:
                  evalResult.wpa.wpaPoints > 0
                    ? "#4ade80"
                    : evalResult.wpa.wpaPoints < 0
                    ? "#fca5a5"
                    : "#cbd5e1",
              }}
            >
              WPA {evalResult.wpa.wpaPoints >= 0 ? "+" : ""}
              {evalResult.wpa.wpaPoints.toFixed(1)} pp (
              {evalResult.wpa.baselineWinProb.toFixed(1)}% →{" "}
              {evalResult.wpa.postBuildWinProb.toFixed(1)}%)
            </span>
          )}
          <button
            type="button"
            onClick={handleCopyBuild}
            style={{
              cursor: "pointer",
              fontSize: 12.5,
              padding: "4px 10px",
              minHeight: 30,
              background: copied ? "#14532d" : "#0f172a",
              borderColor: copied ? "#22c55e" : "#475569",
              color: copied ? "#86efac" : "#e2e8f0",
            }}
          >
            {copied ? "Copied!" : "Copy Build"}
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            style={{
              cursor: "pointer",
              fontSize: 12.5,
              padding: "4px 10px",
              minHeight: 30,
              background: "#0f172a",
              borderColor: "#7f1d1d",
              color: "#fca5a5",
            }}
          >
            Clear All
          </button>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flex: 1, justifyContent: "flex-end", minWidth: 230 }}>
          <input
            type="text"
            placeholder="Cooked build name..."
            value={cookName}
            onChange={(e) => setCookName(e.target.value)}
            style={{ width: 170, fontSize: 13.5 }}
          />
          <button
            type="button"
            onClick={() => {
              onSaveCooked(cookName || `${title} (${new Date().toLocaleTimeString()})`, config);
              setCookName("");
            }}
            style={{ cursor: "pointer", fontSize: 13.5, whiteSpace: "nowrap", background: "#0369a1", borderColor: "#38bdf8" }}
          >
            {saveButtonLabel}
          </button>
        </div>
      </div>

      <RunePageSelector config={config} onChange={onChange} runes={runes} />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {[0, 1, 2, 3, 4, 5].map((slot) => {
          const itemId = config.itemIds[slot];
          const item = itemId ? itemMap.get(itemId) : undefined;
          const slotBreakdown = slotWpa?.[slot];
          const selectedCandidate =
            item && slotBreakdown
              ? slotBreakdown.candidates.find((c) => c.itemId === item.id)
              : undefined;
          return (
            <div
              key={slot}
              onClick={() => onPickSlot(slot)}
              title={
                item
                  ? `${formatItemStatsSummary(item)}${item.englishDescription ? `\n${item.englishDescription}` : ""}`
                  : "Click to pick item"
              }
              style={{
                background: "#0f172a",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: "10px 12px",
                cursor: "pointer",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 10,
              }}
            >
              {item && <GameIcon src={item.icon} alt={item.name} size={40} />}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 12,
                    color: "#94a3b8",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    flexWrap: "wrap",
                  }}
                >
                  <span>
                    Slot {slot + 1} {item ? `• ${item.cost}g` : ""}
                  </span>
                  {item && slotBreakdown && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "0px 6px",
                        borderRadius: 999,
                        background:
                          slotBreakdown.selectedMarginalWpa > 0
                            ? "#14532d"
                            : slotBreakdown.selectedMarginalWpa < 0
                            ? "#7f1d1d"
                            : "#1e293b",
                        color:
                          slotBreakdown.selectedMarginalWpa > 0
                            ? "#4ade80"
                            : slotBreakdown.selectedMarginalWpa < 0
                            ? "#fca5a5"
                            : "#cbd5e1",
                        border: "1px solid #334155",
                      }}
                    >
                      {slotBreakdown.selectedMarginalWpa >= 0 ? "+" : ""}
                      {slotBreakdown.selectedMarginalWpa.toFixed(1)} pp
                      {selectedCandidate
                        ? ` · ${selectedCandidate.slotWinProb.toFixed(1)}%`
                        : ""}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: item ? 700 : 400,
                    color: item ? "#f8fafc" : "#64748b",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {item ? item.name : "+ Pick Item"}
                </div>
                {item && (
                  <div style={{ fontSize: 13, color: "#93c5fd", marginTop: 2 }}>
                    {formatItemStatsSummary(item)}
                  </div>
                )}
                {item?.englishDescription && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "#cbd5e1",
                      marginTop: 3,
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                      lineHeight: 1.35,
                    }}
                  >
                    {item.englishDescription}
                  </div>
                )}
              </div>
              {item && (
                <button
                  type="button"
                  title="Clear slot"
                  onClick={(e) => {
                    e.stopPropagation();
                    clearSlot(slot);
                  }}
                  style={{
                    padding: "2px 8px",
                    minHeight: 28,
                    fontSize: 14,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>

      {warnings.map((w, idx) => (
        <p key={idx} style={{ color: "#fbbf24", fontSize: 14, marginBottom: 0, marginTop: 10 }}>
          Warning: {w}
        </p>
      ))}
    </div>
  );
}
