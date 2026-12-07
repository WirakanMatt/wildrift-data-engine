import { useEffect, useMemo, useRef, useState } from "react";
import { generateLanePurchasePlan, selectLaneBootId } from "../engine/calculator";
import { evaluateDraft } from "../engine/draft";
import { lookupRoleMatchup } from "../engine/matchups";
import { legalPoolsFor, searchItemsVsEnemy } from "../engine/optimize/duelItemSearch";
import { rankBuildsVsEnemy } from "../engine/optimize/duelRanking";
import { generateStarterBuilds } from "../engine/optimizer";
import { DRAFT_ROLES, getSubclassMatchup } from "../engine/taxonomy";
import type {
  Champion, CNMetaRanksPayload, DraftRole, Item, MatchupAdvantage, Rune,
  ThreatProfile, WildRiftMatchupDatabase,
} from "../engine/types";
import { GameIcon } from "./GameIcon";
import "./QuickPick.css";

const LANE_STATES = ["Ahead", "Even", "Behind"] as const;
const ROLE_KEY = "wr_quickpick_role_v1";
const RECENTS_KEY = "wr_quickpick_recent_enemies_v1";
const FEEDBACK_KEY = "wr_quickpick_feedback_v1";
const LANE_TARGET = { maxHP: 1350, bonusHP: 150, armor: 55, mr: 42 };
const FIRST_BACK_ICONS: Record<string, string> = {
  "Long Sword": "⚔",
  "Amplifying Tome": "▤",
  "Health Crystal": "◆",
  "Null-Magic Mantle": "⛨",
};

type FeedbackChoice = "used" | "ignored";
interface QuickPickProps {
  champions: Champion[];
  items: Item[];
  runes: Rune[];
  metaRanks: CNMetaRanksPayload | null;
  matchupDb: WildRiftMatchupDatabase | null;
  patch?: string;
}

function readStorage(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function matchupInfo(champion: Champion, enemy: Champion, role: DraftRole, db: QuickPickProps["matchupDb"]) {
  const lane = lookupRoleMatchup(db, role, champion.id, enemy.id);
  const rule = getSubclassMatchup(champion, enemy);
  const listed = lane && lane.bucket !== "unlisted" ? lane : null;
  const direction = listed
    ? listed.bucket === "advantageous" ? 1 : listed.bucket === "hardCounter" ? -1 : 0
    : Math.sign(rule.weight);
  const strength = listed ? Math.abs(listed.winRateDelta) >= 6 : Math.abs(rule.weight) >= 2;
  const edge = direction === 0 ? "Even" : strength ? "Clear" : "Slight";
  const matchupEdge: MatchupAdvantage = direction > 0 ? "Advantaged" : direction < 0 ? "Countered" : "Even";
  return {
    label: direction < 0 ? `${edge} enemy edge` : edge,
    reason: listed?.reason ?? rule.explanation,
    matchupEdge,
  };
}

function ChampionPicker({ label, champions, recents = [], onPick }: {
  label: string;
  champions: Champion[];
  recents?: Champion[];
  onPick: (champion: Champion) => void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = champions.filter(({ id, name }) => `${name} ${id}`.toLowerCase().includes(query));
  const shownRecents = query ? [] : recents;
  const options = matches.filter(({ id }) => !shownRecents.some((recent) => recent.id === id));
  const renderOption = (champion: Champion) => (
    <button key={champion.id} type="button" onClick={() => onPick(champion)}>
      <span aria-hidden="true"><GameIcon src={champion.avatar} alt={champion.name} size={36} /></span>
      <span>{champion.name}</span>
    </button>
  );

  return (
    <div className="qp-picker">
      <input type="search" aria-label={label} placeholder={label} value={search} onChange={(e) => setSearch(e.target.value)} />
      {shownRecents.length > 0 && (
        <div>
          <h3>Recent opponents</h3>
          <div className="qp-grid">{shownRecents.map(renderOption)}</div>
        </div>
      )}
      {options.length > 0 && <div className="qp-grid qp-roster">{options.map(renderOption)}</div>}
      {matches.length === 0 && <p role="status">No matching champions.</p>}
    </div>
  );
}

function KitBadge({ champion }: { champion: Champion }) {
  return <span className="qp-badge">{champion.englishVerified === true ? "Verified Kit" : "Estimated Kit"}</span>;
}

export function QuickPick({ champions, items, runes, metaRanks, matchupDb, patch }: QuickPickProps) {
  const [role, setRole] = useState<DraftRole>(() => {
    const stored = readStorage(ROLE_KEY);
    return DRAFT_ROLES.find((entry) => entry === stored) ?? "Mid";
  });
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    const stored = readStorage(RECENTS_KEY);
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string").slice(0, 5) : [];
  });
  const [enemy, setEnemy] = useState<Champion | null>(null);
  const [selected, setSelected] = useState<Champion | null>(null);
  const [enemyPickerOpen, setEnemyPickerOpen] = useState(true);
  const [ownPickerOpen, setOwnPickerOpen] = useState(false);
  const roster = useMemo(() => champions.filter((champion) => !champion.upcoming)
    .sort((a, b) => a.name.localeCompare(b.name)), [champions]);
  const recents = recentIds.flatMap((id) => roster.find((champion) => champion.id === id) ?? []);
  const draft = useMemo(() => enemy ? evaluateDraft(
    DRAFT_ROLES.map(() => null),
    DRAFT_ROLES.map((entry) => entry === role ? enemy : null),
    roster,
    { targetRole: role, metaRows: metaRanks?.rows, matchupDb },
  ) : null, [enemy, role, roster, metaRanks, matchupDb]);

  function pickEnemy(champion: Champion) {
    const next = [champion.id, ...recentIds.filter((id) => id !== champion.id)].slice(0, 5);
    setRecentIds(next);
    writeStorage(RECENTS_KEY, next);
    setEnemy(champion);
    setSelected(null);
    setEnemyPickerOpen(false);
    setOwnPickerOpen(false);
  }

  function pickChampion(champion: Champion) {
    setSelected(champion);
    setOwnPickerOpen(false);
  }

  return (
    <main className="quick-pick">
      <header className="qp-heading">
        <h1>Quick Pick</h1>
        {patch && <span className="qp-badge">Patch {patch}</span>}
      </header>
      <section className="qp-section" aria-labelledby="qp-role">
        <h2 id="qp-role">Your role</h2>
        <div className="qp-controls" role="group" aria-labelledby="qp-role">
          {DRAFT_ROLES.map((entry) => (
            <button key={entry} type="button" aria-pressed={entry === role} onClick={() => {
              setRole(entry);
              writeStorage(ROLE_KEY, entry);
              if (entry !== role) setSelected(null);
            }}>{entry}</button>
          ))}
        </div>
      </section>
      <section className="qp-section" aria-labelledby="qp-enemy">
        <div className="qp-heading">
          <h2 id="qp-enemy">{enemy ? `Enemy · ${enemy.name}` : "Enemy laner"}</h2>
          {enemy && (
            <button type="button" aria-expanded={enemyPickerOpen} onClick={() => setEnemyPickerOpen(!enemyPickerOpen)}>
              {enemyPickerOpen ? "Close" : "Change"}
            </button>
          )}
        </div>
        {enemyPickerOpen && <ChampionPicker label="Search enemy champion" champions={roster} recents={recents} onPick={pickEnemy} />}
      </section>
      {enemy && draft && (
        <section className="qp-section" aria-labelledby="qp-picks">
          <h2 id="qp-picks">Top picks for {role}</h2>
          <div className="qp-picks">
            {draft.recommendations.slice(0, 3).map((rec) => {
              const info = matchupInfo(rec.champion, enemy, role, matchupDb);
              return (
                <button key={rec.champion.id} type="button" className="qp-recommendation"
                  aria-pressed={selected?.id === rec.champion.id} onClick={() => pickChampion(rec.champion)}>
                  <span aria-hidden="true"><GameIcon src={rec.champion.avatar} alt={rec.champion.name} size={40} /></span>
                  <span className="qp-pick-details">
                    <strong>{rec.champion.name}</strong>
                    <span className="qp-badges">
                      <KitBadge champion={rec.champion} />
                      <span className="qp-badge qp-edge">Heuristic · {info.label}</span>
                    </span>
                    <span className="qp-reason">{info.matchupEdge === "Even" && rec.cnTier ? `CN Tier ${rec.cnTier} for ${role}.` : info.reason}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <button type="button" aria-expanded={ownPickerOpen} onClick={() => setOwnPickerOpen(!ownPickerOpen)}>
            Pick my own champion
          </button>
          {ownPickerOpen && <ChampionPicker label="Search your champion" champions={roster} onPick={pickChampion} />}
        </section>
      )}
      {selected && enemy && draft && (
        <DecisionCard key={`${role}:${selected.id}:${enemy.id}`} champion={selected} enemy={enemy}
          role={role} items={items} runes={runes} draftThreat={draft.enemy.derivedThreatProfile} matchupDb={matchupDb} />
      )}
    </main>
  );
}

function DecisionCard({ champion, enemy, role, items, runes, draftThreat, matchupDb }: {
  champion: Champion;
  enemy: Champion;
  role: DraftRole;
  items: Item[];
  runes: Rune[];
  draftThreat: ThreatProfile;
  matchupDb: QuickPickProps["matchupDb"];
}) {
  const [laneState, setLaneState] = useState<(typeof LANE_STATES)[number]>("Even");
  const [feedback, setFeedback] = useState<FeedbackChoice | "error" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: "start" });
  }, []);
  const { matchupEdge, reason } = matchupInfo(champion, enemy, role, matchupDb);
  const baseThreat = useMemo<ThreatProfile>(() => ({
    ...draftThreat,
    matchupEdge,
    enemyLanerId: enemy.id,
    enemyLaner: { id: enemy.id, subclass: enemy.subclass, magicShare: enemy.damageProfile?.magic ?? draftThreat.magicShare },
  }), [draftThreat, enemy, matchupEdge]);
  const starters = useMemo(() => generateStarterBuilds(champion, items, runes, LANE_TARGET, baseThreat, undefined, role),
    [champion, items, runes, baseThreat, role]);
  const starter = starters[0];
  // Modeled 1v1 against the real enemy build (docs/calculation-contract.md). Two checkpoints: 2 items at level 9, 4 items at level 13.
  // Experimental: items searched by the fight simulator against this enemy (docs/calculation-contract.md, phase B).
  const simulationPick = useMemo(() => {
    const enemyStarter = generateStarterBuilds(enemy as unknown as Champion, items, runes, LANE_TARGET, baseThreat)[0];
    if (!enemyStarter || starters.length === 0) return undefined;
    const { corePool, bootPool } = legalPoolsFor(champion, items);
    return searchItemsVsEnemy({ me: champion, enemy: enemy as unknown as Champion, enemyBuild: enemyStarter.build, corePool, bootPool, allItems: items, allRunes: runes, base: starters[0].build }).build;
  }, [champion, enemy, items, runes, baseThreat, starters]);
  const duelChecks = useMemo(() => {
    const enemyStarter = generateStarterBuilds(enemy as unknown as Champion, items, runes, LANE_TARGET, baseThreat)[0];
    if (!enemyStarter || starters.length === 0) return [];
    return ([[9, 2], [13, 4]] as const).map(([level, itemCount]) =>
      rankBuildsVsEnemy({
        me: champion, enemy: enemy as unknown as Champion, enemyBuild: enemyStarter.build, level, itemCount, items, runes,
        candidates: [
          ...starters.map((s) => ({ label: s.label, build: s.build })),
          ...(simulationPick ? [{ label: "Simulation pick (experimental)", build: simulationPick }] : []),
        ],
      }));
  }, [champion, enemy, items, runes, baseThreat, starters, simulationPick]);
  const itemMap = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  if (!starter) return <p role="status">A starter build is unavailable for {champion.name}.</p>;

  const threat = { ...baseThreat, liveGameState: laneState };
  const coreIds = starter.build.itemIds.filter((id) => {
    const item = itemMap.get(id);
    return item && item.tier !== "boots" && !item.uniqueGroups.includes("boots") && !item.uniqueGroups.includes("support_quest");
  });
  const plan = generateLanePurchasePlan(champion, enemy, { ...starter.build, itemIds: coreIds }, items, threat);
  const bootId = selectLaneBootId(champion, enemy, matchupEdge, laneState, threat);
  const boots = itemMap.get(bootId);
  const bootReason = bootId === "armored_advance"
    ? "Armored Advance gives you armor against physical damage."
    : bootId === "chainlaced_crushers"
      ? "Chainlaced Crushers add magic resistance and tenacity."
      : boots?.englishDescription;
  const firstBack = plan.firstRecallComparison.winner;
  const firstBackItem = items.find((item) => item.name === firstBack);
  const coreSteps = plan.steps.filter((step) => step.phase === "Core Item 1" || step.phase === "Core Item 2");
  const purchases = [
    { label: "First Back", name: firstBack, icon: firstBackItem?.icon },
    { label: "Boots", name: boots?.name ?? bootId.replaceAll("_", " "), icon: boots?.icon },
    ...coreSteps.map((step) => ({ label: step.phase, name: step.itemName, icon: step.itemId ? itemMap.get(step.itemId)?.icon : undefined })),
  ];
  const page = starter.build.runePage;
  const runeName = runes.find((entry) => entry.id === starter.build.keystoneId)?.name ?? starter.build.keystoneId;
  const closeCall = starter.closeCall && starter.closeCall.runnerUpId !== starter.build.keystoneId ? starter.closeCall : undefined;
  const closeCallRunner = closeCall ? runes.find((entry) => entry.id === closeCall.runnerUpId) : undefined;
  const modelTopRune = runes.find((entry) => entry.id === starter.keystoneRanking?.[0]?.keystoneId);
  const closeCallMargin = closeCall ? Math.max(0.1, closeCall.margin * 100).toFixed(1) : "";
  const runeSlots = page ? [
    { id: starter.build.keystoneId, label: "Keystone" },
    { id: page.primaryRow1, label: `Primary 1 · ${page.primaryTree}` },
    { id: page.primaryRow2, label: "Primary 2" },
    { id: page.primaryRow3, label: "Primary 3" },
    { id: page.secondaryRune, label: `Secondary · ${page.secondaryTree}` },
  ].map(({ id, label }) => ({ rune: runes.find((entry) => entry.id === id), label })) : [];

  function saveFeedback(choice: FeedbackChoice) {
    const stored = readStorage(FEEDBACK_KEY);
    const entries = Array.isArray(stored) ? stored : [];
    const entry = { timestamp: new Date().toISOString(), role, champion: champion.id, enemy: enemy.id, choice };
    setFeedback(writeStorage(FEEDBACK_KEY, [...entries, entry]) ? choice : "error");
  }

  return (
    <section className="qp-section qp-decision" aria-labelledby="qp-build">
      <div className="qp-heading">
        <h2 id="qp-build" ref={heading} tabIndex={-1}>{champion.name} build</h2>
        <KitBadge champion={champion} />
      </div>
      <div className="qp-controls" role="group" aria-label="Lane gold state">
        {LANE_STATES.map((state) => (
          <button key={state} type="button" aria-pressed={state === laneState} onClick={() => setLaneState(state)}>{state}</button>
        ))}
      </div>
      {duelChecks.length > 0 && (
        <div className="qp-duel" aria-label="Simulated duel check">
          <h3>Duel check vs {enemy.name} <small>(Modeled)</small></h3>
          {duelChecks.map((check) => {
            const best = check.best;
            if (!best) return null;
            const winner = best.result.winner;
            const verdict = winner === "A" ? `wins${best.result.deathTime.B !== undefined ? ` in ${best.result.deathTime.B.toFixed(1)}s` : ""}`
              : winner === "B" ? `loses${best.result.deathTime.A !== undefined ? ` in ${best.result.deathTime.A.toFixed(1)}s` : ""}`
              : winner === "draw" ? "trades evenly" : "neither dies in 10s";
            const runner = check.rows[1];
            return (
              <p key={check.level}>
                <strong>Level {check.level}, {check.itemCount} items:</strong> best of your {check.rows.length} builds is “{best.label}” and it {verdict}.
                {check.close && runner ? ` Close call with “${runner.label}”: do not treat this as a clear pick.` : ""}
              </p>
            );
          })}
          <p className="qp-muted"><small>Not modeled: {duelChecks[0].unsupported.join(", ")}. Timing values are estimates.</small></p>
        </div>
      )}
      <ul className="qp-loadout" aria-label="Purchase plan">
        {purchases.map(({ label, name, icon }) => (
          <li key={label}>
            <span aria-hidden="true">
              {label === "First Back" && !icon
                ? <span className="qp-component-icon">{FIRST_BACK_ICONS[name] ?? "◆"}</span>
                : <GameIcon src={icon} alt={name} size={28} />}
            </span>
            <span><small>{label}</small><strong>{name}</strong></span>
          </li>
        ))}
      </ul>
      <h3>Rune page</h3>
      {runeSlots.length > 0 && runeSlots.every(({ rune }) => rune) ? (
        <ul className="qp-loadout" aria-label="Rune page">
          {runeSlots.map(({ label, rune }) => rune && (
            <li key={label}>
              <span aria-hidden="true"><GameIcon src={rune.icon} alt={rune.name} size={28} /></span>
              <span><small>{label}</small><strong>{rune.name}</strong></span>
            </li>
          ))}
        </ul>
      ) : <p>A complete rune page is unavailable in this catalog.</p>}
      {starter.keystoneEvidence === "Measured" && (
        <p>
          {runeName} is what high-elo players ran in {starter.observedGames} observed GM/Challenger {starter.observedGames === 1 ? "game" : "games"}
          {modelTopRune && modelTopRune.id !== starter.build.keystoneId ? `; the fight model ranks ${modelTopRune.name} first` : ""}.
        </p>
      )}
      {closeCallRunner && (
        <p>
          Close call: {closeCallRunner.name} scores within {closeCallMargin}% of {runeName}. Either keystone works here.
        </p>
      )}
      <details>
        <summary>Why this works</summary>
        <p>{reason}</p>
        <p>{plan.steps[0]?.reason}</p>
        {bootReason && <p>{bootReason}</p>}
        <p>{starter.description}</p>
      </details>
      <div className="qp-controls" role="group" aria-label="Build feedback">
        <button type="button" aria-pressed={feedback === "used"} disabled={feedback === "used" || feedback === "ignored"} onClick={() => saveFeedback("used")}>Used it</button>
        <button type="button" aria-pressed={feedback === "ignored"} disabled={feedback === "used" || feedback === "ignored"} onClick={() => saveFeedback("ignored")}>Ignored it</button>
      </div>
      {feedback && <small role="status">{feedback === "error" ? "Feedback couldn’t be saved on this device." : "Feedback saved on this device."}</small>}
    </section>
  );
}
