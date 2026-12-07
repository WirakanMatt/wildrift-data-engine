import { useMemo, useState } from "react";
import {
  buildThreatProfileFromEnemyTeam, computeCalibrationProfile, derivePersonalMastery,
  clearDuplicateSeeds, deduplicateMatches, resolveMatchChampion, loadMatchHistory, runDraftBacktest, saveMatchHistory, validateAndNormalizeMatchImport,
  type CalibrationProfile, type LoggedMatch,
} from "../engine/matchLog";
import type { Champion, Item, ThreatProfile } from "../engine/types";

import { GameIcon } from "./GameIcon";

const flow = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 } as const;
const muted = { color: "#cbd5e1", fontSize: 13 } as const;
const badge = (color: string) => ({ color, border: `1px solid ${color}`, padding: "2px 8px", borderRadius: 999, fontSize: 12 });
const roles = ["Solo", "Jungle", "Mid", "Duo", "Support"] as const;

interface Props { champions: Champion[]; items: Item[]; calibration: CalibrationProfile; onCalibrationChange: (profile: CalibrationProfile) => void; onAuditBuild: (threat: ThreatProfile, championId?: string) => void; onLoadDraft: (ally: (string | null)[], enemy: (string | null)[]) => void; }
const panel = { padding: 16, background: "#1e293b", border: "1px solid #334155", borderRadius: 10 } as const;

export function MatchLogPanel({ champions, items, calibration, onCalibrationChange, onAuditBuild, onLoadDraft }: Props) {
  const [matches, setMatches] = useState<LoggedMatch[]>(() => loadMatchHistory());
  const [pasteOpen, setPasteOpen] = useState(false); const [paste, setPaste] = useState(""); const [message, setMessage] = useState("");
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);
  const [championDrafts, setChampionDrafts] = useState<Record<string, string>>({});
  const profile = useMemo(() => computeCalibrationProfile(matches, champions, calibration.enabled), [matches, champions, calibration.enabled]);
  const backtest = useMemo(() => runDraftBacktest(matches, champions), [matches, champions]);
  const mastery = useMemo(() => derivePersonalMastery(matches), [matches]);
  const championById = useMemo(() => new Map(champions.map((champion) => [champion.id, champion])), [champions]);
  function commitHistory(next: LoggedMatch[], removed?: LoggedMatch) {
    setMatches(next);
    saveMatchHistory(next, removed);
    onCalibrationChange(computeCalibrationProfile(next, champions, calibration.enabled));
  }
  function updatePlayer(matchId: string, playerIndex: number, patch: Partial<LoggedMatch["players"][number]>) {
    const next = matches.map((match) => {
      if (match.id !== matchId) return match;
      const original = match.players[playerIndex];
      const players = match.players.map((player, index) => index === playerIndex ? { ...player, ...patch } : player);
      const myChampionId = original.isMe && patch.championId ? patch.championId : match.myChampionId;
      const teamKills = players.filter((player) => player.team === original.team).reduce((sum, player) => sum + player.kills, 0);
      const teamScore = original.team === "blue" ? match.blueScore : match.redScore;
      const parseWarnings = (match.parseWarnings ?? []).filter((warning) => {
        if (patch.championId && warning.startsWith(`Low-confidence champion portrait for ${original.summonerName}:`)) {
          return players.some((player, index) => index !== playerIndex && player.summonerName === original.summonerName);
        }
        if (patch.championId && warning === `Unknown champion ID: ${original.championId}`) {
          return players.some((player) => player.championId === original.championId);
        }
        if (myChampionId !== match.myChampionId && warning === `Unknown player champion ID: ${match.myChampionId}`) return false;
        return !(patch.kills !== undefined && teamKills === teamScore && warning.toLowerCase().startsWith(`${original.team} kill sum`));
      });
      return { ...match, players, myChampionId, parseWarnings };
    });
    commitHistory(next);
  }
  function championName(id: string) { return resolveMatchChampion(id, championById)?.name ?? "Unknown champion"; }
  function renderPlayerEditor(match: LoggedMatch) {
    return <section style={{ ...panel, marginTop: 10, overflowX: "auto" }}>
      <table style={{ width: "100%", fontSize: 12 }}><thead><tr><th>Team</th><th>Role</th><th>Summoner</th><th>Champion</th><th>K/D/A</th><th>Gold</th><th>Damage</th></tr></thead><tbody>
        {match.players.map((player, index) => {
          const draftKey = `${match.id}:${index}`;
          return <tr key={`${match.id}-${index}`}>
            <td>{player.team}</td><td>{player.role}</td><td>{player.summonerName}</td>
            <td><input list="match-champion-options" value={championDrafts[draftKey] ?? championName(player.championId)} aria-label={`Champion for ${player.summonerName}`} onChange={(event) => {
              const value = event.target.value;
              setChampionDrafts((drafts) => ({ ...drafts, [draftKey]: value }));
              const selected = champions.find((champion) => champion.name.toLowerCase() === value.toLowerCase() || champion.id.toLowerCase() === value.toLowerCase());
              if (selected) { updatePlayer(match.id, index, { championId: selected.id }); setChampionDrafts((drafts) => { const next = { ...drafts }; delete next[draftKey]; return next; }); }
            }} onBlur={() => setChampionDrafts((drafts) => { const next = { ...drafts }; delete next[draftKey]; return next; })} style={{ maxWidth: 150 }} /></td>
            <td style={{ whiteSpace: "nowrap" }}>{(["kills", "deaths", "assists"] as const).map((key) => <input key={key} type="number" min={0} value={player[key]} aria-label={`${key} for ${player.summonerName}`} onChange={(event) => updatePlayer(match.id, index, { [key]: Math.max(0, Number(event.target.value) || 0) })} style={{ width: 42, marginRight: 3 }} />)}</td>
            <td>{player.gold.toLocaleString()}</td><td>{player.damageDealt.toLocaleString()}</td>
          </tr>;
        })}
      </tbody></table>
      <datalist id="match-champion-options">{champions.map((champion) => <option key={champion.id} value={champion.name}>{champion.id}</option>)}</datalist>
      {Boolean(match.parseWarnings?.length) && <ul style={muted}>{match.parseWarnings?.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
    </section>;
  }
  function portrait(id: string, size: number) {
    return <GameIcon src={resolveMatchChampion(id, championById)?.avatar} alt={championName(id)} size={size} />;
  }

  const predictions = new Map(backtest.rows.map((row) => [row.matchId, row]));
  function renderMatchCard(match: LoggedMatch) {
    const me = match.players.find((player) => player.isMe)
      ?? match.players.find((player) => player.team === match.myTeam && player.role === match.myRole);
    const championId = me?.championId ?? match.myChampionId;
    const prediction = predictions.get(match.id);
    const expanded = expandedMatchId === match.id;
    const date = new Date(match.playedAt);
    const dateLabel = Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
    const teamPicks = (team: LoggedMatch["myTeam"]) => match.players.filter((player) => player.team === team);
    const enemyTeam = match.myTeam === "blue" ? "red" : "blue";
    const draftPicks = (team: LoggedMatch["myTeam"]) => teamPicks(team)
      .sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role))
      .map((player) => resolveMatchChampion(player.championId, championById)?.id ?? null);
    return <article key={match.id} style={{ ...panel, background: "#0f172a", display: "grid", gap: 12 }}>
      <div style={flow}>
        {portrait(championId, 44)}
        <div>
          <strong>{championName(championId)} · {me?.role ?? match.myRole}</strong>
          <div style={muted}>{match.queue} · {match.durationMinutes.toFixed(1)}m{dateLabel && ` · ${dateLabel}`}</div>
        </div>
        <span style={badge(match.result === "WIN" ? "#86efac" : "#fca5a5")}>{match.result}</span>
        <strong aria-label="Blue to Red score">{match.blueScore}–{match.redScore}</strong>
        {prediction && <span style={badge(prediction.missingPicks || prediction.predictedWinProbPct === 50 ? "#cbd5e1" : prediction.predictionCorrect ? "#86efac" : "#fbbf24")}>
          Draft Predicted: {prediction.predictedWinProbPct.toFixed(1)}% {prediction.predictedWinProbPct === 50 ? "Even" : prediction.predictedFavored ? "Favored" : "Unfavored"} {prediction.missingPicks ? "(partial)" : prediction.predictedWinProbPct !== 50 && (prediction.predictionCorrect ? "✓" : "✕")}
        </span>}
      </div>
      <div style={muted}>{me ? `${me.kills}/${me.deaths}/${me.assists} K/D/A · ${me.gold.toLocaleString()} gold · ${Math.round(me.damageDealt * 20 / Math.max(8, match.durationMinutes)).toLocaleString()} 20m damage` : "Personal stats unavailable"}</div>
      <div style={flow}>
        <span style={muted}>Blue</span>
        <span style={{ display: "inline-flex", gap: 3 }}>{teamPicks("blue").map((player, i) => <span key={i}>{portrait(player.championId, 25)}</span>)}</span>
        <span style={muted}>vs.</span>
        <span style={{ display: "inline-flex", gap: 3 }}>{teamPicks("red").map((player, i) => <span key={i}>{portrait(player.championId, 25)}</span>)}</span>
        <span style={muted}>Red</span>
      </div>
      {prediction && <div style={muted}>{prediction.keyDiagnostic}</div>}
      <div style={flow}>
        <button type="button" onClick={() => onLoadDraft(draftPicks(match.myTeam), draftPicks(enemyTeam))}>Load 5v5 → Draft</button>
        <button type="button" onClick={() => onAuditBuild(buildThreatProfileFromEnemyTeam(teamPicks(enemyTeam).map((player) => player.championId), champions), resolveMatchChampion(championId, championById)?.id)}>Audit Build → Optimizer</button>
        <button type="button" aria-expanded={expanded} onClick={() => setExpandedMatchId(expanded ? null : match.id)}>Edit / Fix Players</button>
        <button type="button" style={{ background: "transparent", color: "#fca5a5" }} aria-label={`Delete match as ${championName(championId)}, ${match.blueScore}–${match.redScore}`} onClick={() => {
          commitHistory(matches.filter((entry) => entry.id !== match.id), match);
          setMessage("Match deleted.");
        }}>Delete</button>
      </div>
      {expanded && renderPlayerEditor(match)}
    </article>;
  }
  function applyImported(raw: unknown) { const parsed = validateAndNormalizeMatchImport(raw, new Set(champions.map((c) => c.id)), new Set(items.map((i) => i.id))); if (parsed.matches.length) { const next = deduplicateMatches([...matches, ...parsed.matches]); commitHistory(next); } setMessage(parsed.errors.concat(parsed.matches.flatMap((m) => m.parseWarnings ?? [])).join(" ") || `Imported ${parsed.matches.length} match${parsed.matches.length === 1 ? "" : "es"}.`); }
  function toggleCalibration() { const next = computeCalibrationProfile(matches, champions, !calibration.enabled); onCalibrationChange(next); try { localStorage.setItem("wr_calibration_enabled", String(next.enabled)); } catch { /* ignore */ } }
  function syncComfort() { const ids = mastery.filter((m) => m.suggestedTier === "S" || m.suggestedTier === "A").map((m) => m.championId); localStorage.setItem("wr_comfort_pool", JSON.stringify(ids)); window.dispatchEvent(new CustomEvent("wr:comfort-pool-updated", { detail: ids })); setMessage(`Synced ${ids.length} champion${ids.length === 1 ? "" : "s"} to Draft Comfort Pool.`); }
  function exportBackup() { const blob = new Blob([JSON.stringify({ matches }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "wr-match-history.json"; a.click(); URL.revokeObjectURL(url); }
  return <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <section style={{ ...panel, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <label style={{ color: "#f8fafc", fontWeight: 700 }}><input type="checkbox" checked={calibration.enabled} onChange={toggleCalibration} /> Apply Empirical Calibration to Optimizer</label>
      <span style={{ color: "#94a3b8", fontSize: 12 }}>{matches.length} matches · {profile.totalPlayerSamples} player samples · Median {profile.medianDurationMinutes.toFixed(1)}m</span>
      <button type="button" onClick={syncComfort}>Sync Ranked Pool → Draft Comfort Pool</button>
      <label style={{ cursor: "pointer" }}>Upload JSON<input hidden type="file" accept=".json,application/json" onChange={async (e) => { const file = e.target.files?.[0]; if (file) applyImported(JSON.parse(await file.text())); }} /></label>
      <button type="button" onClick={() => setPasteOpen(true)}>Paste JSON</button><button type="button" onClick={() => applyImported({ id: `manual_${Date.now()}`, playedAt: new Date().toISOString(), patch: "unknown", queue: "Ranked", durationMinutes: 20, result: "WIN", blueScore: 0, redScore: 0, myTeam: "blue", myRole: "Solo", myChampionId: "", players: [], source: "manual_json" })}>Quick Manual Match Entry</button><button type="button" onClick={exportBackup}>Export JSON Backup</button>
    </section>
    {pasteOpen && <section style={panel}><textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste a match object, array, or { matches: [...] }" style={{ width: "100%", minHeight: 130 }} /><button type="button" onClick={() => { try { applyImported(JSON.parse(paste)); setPasteOpen(false); setPaste(""); } catch { setMessage("Paste is not valid JSON."); } }}>Import</button> <button type="button" onClick={() => setPasteOpen(false)}>Cancel</button></section>}
    {message && <div style={{ color: "#fbbf24", fontSize: 12 }}>{message}</div>}
    <section style={panel}><strong>Engine vs. Reality Calibration Matrix</strong><p style={muted}>Compares the math engine's 20-min damage guesses against your real games to auto-scale build predictions and early-game spike weights.</p><div style={{ overflowX: "auto", marginTop: 10 }}><table style={{ width: "100%", fontSize: 12 }}><thead><tr><th>Bucket</th><th>Samples</th><th>Real 20m Dmg</th><th>Engine Baseline</th><th>Drift</th><th>Real Heal/Shield</th><th>Multiplier</th></tr></thead><tbody>{Object.values(profile.byBucket).map((row) => <tr key={row.bucket}><td>{row.bucket}</td><td>{row.sampleSize}</td><td>{row.empirical20mDamage.toLocaleString()}</td><td>{row.engineBaseline20mDamage.toLocaleString()}</td><td style={{ color: Math.abs(row.driftPct) <= 15 ? "#86efac" : Math.abs(row.driftPct) <= 30 ? "#fbbf24" : "#f87171" }}>{row.driftPct.toFixed(1)}%</td><td>{row.empirical20mHealShield.toLocaleString()}</td><td>{row.damageMultiplier.toFixed(3)}×</td></tr>)}</tbody></table></div></section>
    <section style={panel}>
      <strong>Draft Triangle Backtester</strong>
      <p style={muted}>Tests whether your Draft Advisor's 5v5 Triangle accurately predicted the winner of your past games.</p>
      <div style={{ ...flow, ...muted, marginBottom: 12 }}>
        <span>Model Hit Rate <b>{backtest.hitRatePct.toFixed(1)}%</b></span>
        <span>Favored WR <b>{backtest.favoredWinRatePct.toFixed(1)}%</b></span>
        <span>Unfavored WR <b>{backtest.unfavoredWinRatePct.toFixed(1)}%</b></span>
        <button type="button" onClick={() => {
          const next = clearDuplicateSeeds(matches);
          setMatches(next);
          onCalibrationChange(computeCalibrationProfile(next, champions, calibration.enabled));
          setMessage(`Removed ${matches.length - next.length} seed or duplicate matches.`);
        }}>Reset / Clear Duplicate Seeds</button>
      </div>
      {backtest.rows.some((row) => row.missingPicks || row.predictedWinProbPct === 50) && <p style={muted}>Summary rates use complete drafts with a predicted winner.</p>}
      <div style={{ display: "grid", gap: 10 }}>
        {matches.length ? matches.map(renderMatchCard) : <p style={muted}>No logged matches yet.</p>}
      </div>
    </section>
    <section style={panel}>
      <strong>Personal Champion Mastery</strong>
      <p style={muted}>Your real ranked win rate and performance per champion—sync this to your Draft Comfort Pool.</p>
      <div style={flow}>{mastery.map((row) => <div key={row.championId} style={{ ...flow, ...panel, padding: 8 }}>
        {portrait(row.championId, 32)}
        <div><strong>{championName(row.championId)}</strong><div style={muted}>{row.games} {row.games === 1 ? "game" : "games"} · {row.winRatePct.toFixed(0)}% WR · {row.kda.toFixed(2)} KDA</div></div>
        <span style={badge({ S: "#fbbf24", A: "#86efac", B: "#93c5fd" }[row.suggestedTier])}>{row.suggestedTier}</span>
      </div>)}</div>
    </section>
  </div>;
}
