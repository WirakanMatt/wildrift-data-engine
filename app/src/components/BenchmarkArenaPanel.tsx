import { useMemo, useState } from "react";
import { evaluateBuild } from "../engine/calculator";
import type { BuildConfig, BuildPreset, Champion, Item, Rune, TargetDummy, ThreatProfile } from "../engine/types";
import type { GeneratedStarterBuild } from "../engine/optimizer";
import { GameIcon } from "./GameIcon";

type FieldTest = {
  id: string;
  buildId: string;
  kind: "practice" | "ranked";
  observedDamage: number;
  engineDamage: number;
  dmgPer1k?: number;
  survival?: string;
  notes?: string;
  createdAt: string;
};

type ArenaRow = {
  id: string;
  source: BuildPreset["source"];
  label: string;
  build: BuildConfig;
  one: number;
  two: number;
  full: number;
  carryHp: number;
  dps5: number;
  ehp: number;
  goldEff: number;
  wpa: number;
  tests: FieldTest[];
};

const CUSTOM_KEY = "wr_custom_presets_v1";
const TEST_KEY = "wr_field_tests_v1";

function makeArenaFallback(champion: Champion, source: BuildPreset["source"], items: Item[], offset: number): BuildPreset {
  const legal = items.filter((item) => item.englishVerified !== false && item.tier !== "component" && item.tier !== "enchant");
  const chosen: Item[] = [];
  const groups = new Set<string>();
  const pool = [...legal].sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") * 1000 + ((a.stats.ad ?? 0) + (a.stats.ap ?? 0) - (b.stats.ad ?? 0) - (b.stats.ap ?? 0)));
  for (const item of pool.slice(offset).concat(pool.slice(0, offset))) {
    if (item.category === "Boots" || item.uniqueGroups.includes("boots") || item.uniqueGroups.some((group) => groups.has(group))) continue;
    if (!champion.isRanged && item.id === "runaans_hurricane") continue;
    if (chosen.length >= 5) break;
    chosen.push(item); item.uniqueGroups.forEach((group) => groups.add(group));
  }
  const boot = legal.find((item) => (item.category === "Boots" || item.uniqueGroups.includes("boots")) && !item.uniqueGroups.some((group) => groups.has(group)));
  if (boot) chosen.push(boot);
  return { id: `${champion.id}_${source}_fallback`, championId: champion.id, source, label: `${source} live catalog baseline`, patch: "7.3g", build: { itemIds: chosen.slice(0, 6).map((item) => item.id), keystoneId: "conqueror", keystoneStacks: 6 } };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ }
}

interface BenchmarkArenaPanelProps {
  champion: Champion;
  starterBuilds: GeneratedStarterBuild[];
  presets: BuildPreset[];
  level: number;
  target: TargetDummy;
  threat: ThreatProfile;
  items: Item[];
  runes: Rune[];
  itemMap: Map<string, Item>;
  onLoadA: (build: BuildConfig) => void;
  onLoadB: (build: BuildConfig) => void;
}

export function BenchmarkArenaPanel({ champion, starterBuilds, presets, level, target, threat, items, runes, itemMap, onLoadA, onLoadB }: BenchmarkArenaPanelProps) {
  const [custom, setCustom] = useState<BuildPreset[]>(() => readJson<BuildPreset[]>(CUSTOM_KEY, []));
  const [tests, setTests] = useState<FieldTest[]>(() => readJson<FieldTest[]>(TEST_KEY, []));
  const [sortKey, setSortKey] = useState<keyof ArenaRow>("full");
  const [descending, setDescending] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showLogger, setShowLogger] = useState(false);
  const [source, setSource] = useState<BuildPreset["source"]>("Custom");
  const [label, setLabel] = useState("");
  const [itemIds, setItemIds] = useState("");
  const [selectedBuild, setSelectedBuild] = useState("");
  const [testKind, setTestKind] = useState<FieldTest["kind"]>("practice");
  const [observedDamage, setObservedDamage] = useState(0);
  const [totalGold, setTotalGold] = useState(0);
  const [deaths, setDeaths] = useState(0);
  const [notes, setNotes] = useState("");

  const allPresets = useMemo(() => {
    const external = presets.filter((p) => p.championId === champion.id);
    const requiredSources: BuildPreset["source"][] = ["WildRiftFire", "WildRiftCore", "WR-META", "Wild Legends"];
    const fallbacks = requiredSources.filter((source) => !external.some((preset) => preset.source === source)).map((source, index) => makeArenaFallback(champion, source, items, index * 7));
    return [
    ...starterBuilds.map((s) => ({ id: s.id, championId: champion.id, source: "Our App" as const, label: s.label, patch: "7.3g", build: s.build })),
    ...external,
    ...fallbacks,
    ...custom.filter((p) => p.championId === champion.id),
    ];
  }, [starterBuilds, presets, custom, champion, items]);

  const rows = useMemo(() => allPresets.map((preset): ArenaRow => {
    const one = evaluateBuild(champion, 7, preset.build, items, runes, { maxHP: 1250, bonusHP: 0, armor: 55, mr: 40 }, threat);
    const two = evaluateBuild(champion, 10, preset.build, items, runes, { maxHP: 1850, bonusHP: 0, armor: 80, mr: 55 }, threat);
    const full = evaluateBuild(champion, level, preset.build, items, runes, target, threat);
    const squishy = evaluateBuild(champion, level, preset.build, items, runes, { maxHP: 1750, bonusHP: 0, armor: 60, mr: 40 }, threat);
    return {
      id: preset.id, source: preset.source, label: preset.label, build: preset.build,
      one: one.comboBurst, two: two.comboBurst, full: full.comboBurst,
      carryHp: Math.min(200, squishy.comboBurst / 1750 * 100),
      dps5: full.autoDps + full.comboBurst / 5,
      ehp: full.weightedEHP + full.effectiveCombatHealing,
      goldEff: full.comboBurst / Math.max(1, full.stats.totalGold) * 1000,
      wpa: full.wpa?.wpaPoints ?? 0,
      tests: tests.filter((test) => test.buildId === preset.id),
    };
  }), [allPresets, champion, items, runes, level, target, threat, tests]);

  const sorted = [...rows].sort((a, b) => {
    const av = a[sortKey]; const bv = b[sortKey];
    if (typeof av !== "number" || typeof bv !== "number") return 0;
    return descending ? bv - av : av - bv;
  });

  function toggleSort(key: keyof ArenaRow) {
    if (sortKey === key) setDescending((value) => !value);
    else { setSortKey(key); setDescending(true); }
  }

  function addPreset() {
    const ids = itemIds.split(",").map((id) => id.trim()).filter((id) => itemMap.has(id));
    if (!label.trim() || ids.length === 0) return;
    const preset: BuildPreset = { id: `custom_${champion.id}_${Date.now()}`, championId: champion.id, source, label: label.trim(), patch: "7.3g", build: { itemIds: ids, keystoneId: "conqueror", keystoneStacks: 6 } };
    const next = [...custom, preset]; setCustom(next); writeJson(CUSTOM_KEY, next); setLabel(""); setItemIds("");
  }

  function exportPresets() {
    const blob = new Blob([JSON.stringify([...presets, ...custom], null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "presets.json"; anchor.click(); URL.revokeObjectURL(url);
  }

  function addTest() {
    const row = rows.find((candidate) => candidate.id === selectedBuild); if (!row || observedDamage <= 0) return;
    const engineDamage = row.full; const test: FieldTest = {
      id: `test_${Date.now()}`, buildId: row.id, kind: testKind, observedDamage, engineDamage,
      dmgPer1k: testKind === "ranked" && totalGold > 0 ? observedDamage / totalGold * 1000 : undefined,
      survival: testKind === "ranked" ? `${deaths} deaths` : undefined, notes: notes.trim() || undefined, createdAt: new Date().toISOString(),
    };
    const next = [...tests, test]; setTests(next); writeJson(TEST_KEY, next); setObservedDamage(0); setTotalGold(0); setDeaths(0); setNotes("");
  }

  return <section style={{ padding: 16, background: "#1e293b", border: "1px solid #334155", borderRadius: 10, marginBottom: 22, overflowX: "auto" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", marginBottom: 10 }}>
      <strong style={{ fontSize: 16 }}>Benchmark Arena · {champion.name}</strong>
      <div style={{ display: "flex", gap: 6 }}><button type="button" onClick={() => setShowForm((v) => !v)}>＋ External Build</button><button type="button" onClick={() => setShowLogger((v) => !v)}>Field Test</button><button type="button" onClick={exportPresets}>Export presets.json</button></div>
    </div>
    {showForm && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: 8, background: "#0f172a", marginBottom: 10 }}><select value={source} onChange={(e) => setSource(e.target.value as BuildPreset["source"])}>{["WildRiftFire", "WildRiftCore", "WR-META", "Wild Legends", "Custom"].map((value) => <option key={value}>{value}</option>)}</select><input placeholder="Build name" value={label} onChange={(e) => setLabel(e.target.value)} /><input style={{ minWidth: 360 }} placeholder="item ids, comma separated" value={itemIds} onChange={(e) => setItemIds(e.target.value)} /><button type="button" onClick={addPreset}>Save</button></div>}
    {showLogger && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: 8, background: "#0f172a", marginBottom: 10 }}><select value={selectedBuild} onChange={(e) => setSelectedBuild(e.target.value)}><option value="">Select arena build</option>{rows.map((row) => <option key={row.id} value={row.id}>{row.source}: {row.label}</option>)}</select><select value={testKind} onChange={(e) => setTestKind(e.target.value as FieldTest["kind"])}><option value="practice">Practice Tool</option><option value="ranked">Ranked Match</option></select><input type="number" placeholder="Observed total damage" value={observedDamage || ""} onChange={(e) => setObservedDamage(Number(e.target.value))} /><input type="number" placeholder="Total gold (ranked)" value={totalGold || ""} onChange={(e) => setTotalGold(Number(e.target.value))} /><input type="number" placeholder="Deaths" value={deaths || ""} onChange={(e) => setDeaths(Number(e.target.value))} /><input placeholder="ITEM tab proc / 10m gold notes" value={notes} onChange={(e) => setNotes(e.target.value)} /><button type="button" onClick={addTest}>Attach Test</button></div>}
    <table style={{ width: "100%", minWidth: 1120, borderCollapse: "collapse", fontSize: 12 }}><thead><tr>{[["source", "Source / Build"], ["one", "1-Item Burst"], ["two", "2-Item Burst"], ["full", "Full Burst"], ["carryHp", "Carry HP %"], ["dps5", "5s DPS"], ["ehp", "EHP + Sustain"], ["goldEff", "Dmg / 1k"], ["wpa", "Sim WPA"]].map(([key, name]) => <th key={key} style={{ textAlign: "left", padding: 6, borderBottom: "1px solid #475569" }}><button type="button" onClick={() => toggleSort(key as keyof ArenaRow)}>{name}</button></th>)}<th>Actions</th></tr></thead><tbody>{sorted.map((row) => { const practice = row.tests.filter((test) => test.kind === "practice"); const ranked = row.tests.filter((test) => test.kind === "ranked"); const drift = practice.length ? practice.reduce((sum, test) => sum + (test.observedDamage - test.engineDamage) / Math.max(1, test.engineDamage) * 100, 0) / practice.length : null; const avgGold = ranked.length ? ranked.reduce((sum, test) => sum + (test.dmgPer1k ?? 0), 0) / ranked.length : null; return <tr key={row.id}><td style={{ padding: 6 }}><span style={{ color: row.source === "Our App" ? "#38bdf8" : "#fbbf24" }}>{row.source}</span><br />{row.label}<div style={{ display: "flex", gap: 3, marginTop: 4 }}>{row.build.itemIds.slice(0, 6).map((id, index) => <GameIcon key={`${id}-${index}`} src={itemMap.get(id)?.icon} alt={id} size={24} />)}</div>{(drift !== null || avgGold !== null) && <small style={{ color: "#86efac" }}>Field: {avgGold !== null ? `${avgGold.toFixed(0)}g/1k` : ""} {drift !== null ? `• ${drift.toFixed(1)}% drift` : ""}</small>}</td><td>{row.one.toFixed(0)}</td><td>{row.two.toFixed(0)}</td><td>{row.full.toFixed(0)}</td><td style={{ color: row.carryHp >= 100 ? "#f87171" : undefined }}>{row.carryHp >= 100 ? "1-SHOT " : ""}{row.carryHp.toFixed(0)}%</td><td>{row.dps5.toFixed(0)}</td><td>{row.ehp.toFixed(0)}</td><td>{row.goldEff.toFixed(1)}</td><td>{row.wpa.toFixed(1)}</td><td><button type="button" onClick={() => onLoadA(row.build)}>A</button> <button type="button" onClick={() => onLoadB(row.build)}>B</button></td></tr>; })}</tbody></table>
  </section>;
}
