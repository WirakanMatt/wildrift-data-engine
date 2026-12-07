import { useId, useState } from "react";
import type { Champion, ChampionSubclass, CompArchetype } from "../engine/types";
import { COMBAT_CORNERS, COMP_ARCHETYPE_RULES, MICRO_EDGES, getCompMatchup, getSecondaryCombatProfile, getSubclassGuide } from "../engine/taxonomy";
import { GameIcon } from "./GameIcon";

export type EnemyComposition = "Balanced" | "HeavyFrontline" | "DiveAssassin" | "PokeKite";

export interface CombatTriangleProps {
  champions: Champion[];
  selectedChampion: Champion;
  onSelectChampion: (championId: string) => void;
  enemyComposition: EnemyComposition;
  onChangeEnemyComposition: (comp: EnemyComposition) => void;
}

const cornerLabels = {
  Frontline: "Frontline",
  BurstMobility: "Burst Mobility",
  RangedSustained: "Ranged Sustained",
  ForceMultiplier: "Controller",
  Specialist: "Specialist",
};
const positions = [[320, 35], [517, 220], [123, 220]] as const;
const macroCorners = ["Dive", "Poke / Siege", "Front-to-Back"] as const;
const row = { display: "flex", flexWrap: "wrap", gap: 8 } as const;
const panel = { background: "#0f172a", border: "1px solid #334155", borderRadius: 10, padding: 14 } as const;

export function CombatTriangle({ champions, selectedChampion, onSelectChampion, enemyComposition, onChangeEnemyComposition }: CombatTriangleProps) {
  const [mode, setMode] = useState<"subclass" | "macro">("subclass");
  const [selection, setSelection] = useState<{ forChampion: string; subclass: ChampionSubclass }>();
  const [macroSelection, setMacroSelection] = useState<CompArchetype>("Dive");
  const arrow = useId();
  const active = selection?.forChampion === selectedChampion.id ? selection.subclass : selectedChampion.subclass ?? "Specialist";
  const guide = getSubclassGuide(active);
  const specialist = getSecondaryCombatProfile(selectedChampion);
  const selectSubclass = (subclass: ChampionSubclass) => setSelection({ forChampion: selectedChampion.id, subclass });
  const microCorners = MICRO_EDGES.map(([winner]) => winner);
  const corners: readonly string[] = mode === "macro" ? macroCorners : microCorners;
  const edges = mode === "macro"
    ? macroCorners.flatMap((winner) => macroCorners.filter((loser) => getCompMatchup(winner, loser) > 0).map((loser) => [winner, loser] as const))
    : MICRO_EDGES.map(([winner, loser]) => [winner, loser] as const);

  function diagramButton(label: string, x: number, y: number, selected: boolean, select: () => void) {
    return <g key={label} tabIndex={0} role="button" aria-pressed={selected}
      onClick={select} onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); }
      }} style={{ cursor: "pointer" }}>
      <rect x={x - 99} y={y - 19} width={198} height={38} rx={12} fill={selected ? "#164e63" : "#1e293b"} stroke={selected ? "#67e8f9" : "#475569"} />
      <text x={x} y={y + 5} textAnchor="middle" fill="#f8fafc" fontSize={16}>{label}</text>
    </g>;
  }

  return <div style={{ display: "grid", gap: 12 }}>
    <div role="group" aria-label="Combat triangle mode" style={{ ...row, gap: 2 }}>
      <button type="button" style={{ background: mode === "subclass" ? "#164e63" : "#1e293b" }} aria-pressed={mode === "subclass"} onClick={() => setMode("subclass")}>Subclass Combat Triangle (1v1 &amp; Role Identity)</button>
      <button type="button" style={{ background: mode === "macro" ? "#164e63" : "#1e293b" }} aria-pressed={mode === "macro"} onClick={() => setMode("macro")}>5v5 Team Comp Triangle (Macro Win Conditions)</button>
    </div>
    <div style={panel}>
      <svg viewBox="0 0 640 250" aria-label={mode === "macro" ? "Team comp counter diagram" : "Subclass counter diagram"} style={{ width: "100%", maxHeight: 300 }}>
        <defs><marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#67e8f9" /></marker></defs>
        {edges.map(([winner, loser]) => {
          const [x1, y1] = positions[corners.indexOf(winner)];
          const [x2, y2] = positions[corners.indexOf(loser)];
          return <line key={winner + loser} x1={x1 + (x2 - x1) * .27} y1={y1 + (y2 - y1) * .27}
            x2={x1 + (x2 - x1) * .73} y2={y1 + (y2 - y1) * .73} stroke="#67e8f9" strokeWidth="2" markerEnd={`url(#${arrow})`} />;
        })}
        {mode === "macro" ? macroCorners.map((corner, index) =>
          diagramButton(corner, positions[index][0], positions[index][1], macroSelection === corner, () => setMacroSelection(corner))
        ) : <>
          {microCorners.map((corner, index) =>
            diagramButton(cornerLabels[corner], positions[index][0], positions[index][1], guide.corner === corner, () => selectSubclass(COMBAT_CORNERS[corner][0]))
          )}
          {diagramButton("Controller", 320, 145, guide.corner === "ForceMultiplier", () => selectSubclass("Enchanter"))}
        </>}
      </svg>
      {mode === "macro" ? <>
        <div style={row}>{(["Pick / Catch", "Split-Push"] as const).map((archetype) => <button type="button" key={archetype}
          aria-pressed={macroSelection === archetype} onClick={() => setMacroSelection(archetype)}>{archetype}</button>)}</div>
        <h3>{macroSelection}</h3>
        <p>{COMP_ARCHETYPE_RULES[macroSelection].plan}</p>
        <div style={row}>{Object.entries(COMP_ARCHETYPE_RULES[macroSelection].matchups).map(([opponent, weight]) =>
          <span key={opponent}>{weight > 0 ? "+" : ""}{weight} vs {opponent}</span>)}</div>
      </> : <>
        <div style={{ display: "grid", gap: 8 }}>{Object.entries(COMBAT_CORNERS).map(([corner, subclasses]) =>
          <div key={corner} style={row}><strong>{cornerLabels[corner as keyof typeof cornerLabels]}</strong>
            {subclasses.map((subclass) => <button type="button" key={subclass} aria-pressed={active === subclass} onClick={() => selectSubclass(subclass)}>{subclass}</button>)}
          </div>)}</div>
      </>}
    </div>
    {mode === "subclass" && <section style={panel}>
      <h3>{active}</h3>
      <p>{guide.coreRule}</p>
      {active === "Specialist" && specialist.length > 0 && <p>{selectedChampion.name} · {specialist.map(({ subclass, corner }) => `${subclass} (${cornerLabels[corner]})`).join(" / ")}</p>}
      <div style={row}>
        <div><strong>Beats</strong><p>{guide.beats.map((rule) => `${rule.opponent} +${rule.weight}`).join(" · ") || "Varies by kit"}</p></div>
        <div><strong>Vulnerable To</strong><p>{guide.losesTo.map((rule) => `${rule.opponent} ${rule.weight}`).join(" · ") || "Varies by kit"}</p></div>
      </div>
      <strong>Intra-Class Reversals</strong>
      {guide.reversalNote.length > 0
        ? <ul>{guide.reversalNote.map(({ winner, loser, explanation }) => <li key={winner + loser}><b>{winner} over {loser}</b> · {explanation}</li>)}</ul>
        : <p>Open a secondary subclass to see how its matchups work.</p>}
      <strong>Recommended Build Adaptation</strong>
      <p>{guide.buildAdaptation}</p>
      <label>Enemy composition <select value={enemyComposition} onChange={(event) => onChangeEnemyComposition(event.target.value as EnemyComposition)}>
        <option value="Balanced">Balanced</option><option value="HeavyFrontline">Heavy Frontline</option>
        <option value="DiveAssassin">Dive / Assassin</option><option value="PokeKite">Poke / Kite</option>
      </select></label>
      <div style={{ ...row, marginTop: 12 }}>
        {champions.filter((champion) => champion.subclass === active).map((champion) =>
          <button key={champion.id} type="button" onClick={() => onSelectChampion(champion.id)} style={row}>
            <GameIcon src={champion.avatar} alt="" size={22} />{champion.name}
          </button>)}
      </div>
    </section>}
  </div>;
}
