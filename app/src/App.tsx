import { useEffect, useMemo, useState } from 'react'
import { BuildLabPanel } from './components/BuildLabPanel'
import { GameIcon, getChampionIconSrc } from './components/GameIcon'
import {
  MatchPlanCard,
  type UIChampion,
  type UIItem,
  type UIRune,
} from './components/MatchPlanCard'
import { getCountersForRole, getMatchupsForChampion } from './engine/counters'
import { buildMatchPlan } from './engine/planner'
import type {
  GameState,
  Matchups,
  PlannerData,
  Role,
  ThreatFlags,
} from './engine/types'
import './App.css'

interface OverridesMeta {
  patch?: string
}

interface LoadedData extends PlannerData {
  champions: UIChampion[]
  items: UIItem[]
  runes: UIRune[]
  patch: string
}

const QUICK_ENEMY_IDS: Record<Role, readonly string[]> = {
  Solo: ['garen', 'darius', 'ambessa', 'volibear', 'ksante', 'mordekaiser'],
  Jungle: ['lee_sin', 'jarvan_iv', 'vi', 'graves', 'kha_zix', 'nidalee'],
  Mid: ['ahri', 'syndra', 'zed', 'yasuo', 'akali', 'viktor'],
  Duo: ['jinx', 'caitlyn', 'ezreal', 'kai_sa', 'lucian', 'vayne'],
  Support: ['thresh', 'leona', 'lulu', 'lux', 'nautilus', 'nami'],
}

const ROLE_LABEL: Record<Role, string> = {
  Solo: 'Baron',
  Jungle: 'Jungle',
  Mid: 'Mid',
  Duo: 'Duo',
  Support: 'Support',
}

const ROLE_ENEMY_TITLE: Record<Role, string> = {
  Solo: 'Enemy Baron Laner',
  Jungle: 'Enemy Jungler',
  Mid: 'Enemy Mid Laner',
  Duo: 'Enemy Duo (ADC)',
  Support: 'Enemy Support',
}

const THREAT_OPTIONS: { key: keyof ThreatFlags; label: string }[] = [
  { key: 'heavyHealing', label: 'Heavy Healing' },
  { key: 'heavyShields', label: 'Heavy Shields' },
  { key: 'critCarries', label: 'Crit Carries' },
  { key: 'heavyTanks', label: 'Heavy Tanks' },
]

const INITIAL_THREATS: ThreatFlags = {
  heavyHealing: false,
  heavyShields: false,
  critCarries: false,
  heavyTanks: false,
}

async function fetchJson<T>(fileName: string): Promise<T> {
  const url = `${import.meta.env.BASE_URL}data/${fileName}`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to load ${fileName} (${response.status})`)
  }
  return response.json() as Promise<T>
}

function formatWinRateDelta(winRateDelta: number): {
  text: string
  isEstimate: boolean
} {
  if (winRateDelta === 0) {
    return { text: 'Subclass Est.', isEstimate: true }
  }
  const counterAdvantage = -winRateDelta
  const sign = counterAdvantage >= 0 ? '+' : ''
  return {
    text: `${sign}${counterAdvantage.toFixed(1)}% WR`,
    isEstimate: false,
  }
}

export default function App() {
  const [data, setData] = useState<LoadedData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [mode, setMode] = useState<'planner' | 'lab'>('planner')
  const [pickMode, setPickMode] = useState<'counter_enemy' | 'pick_champion'>('counter_enemy')
  const [role, setRole] = useState<Role>('Solo')
  const [enemySearch, setEnemySearch] = useState('')
  const [enemyLanerId, setEnemyLanerId] = useState('garen')
  const [championId, setChampionId] = useState('')
  const [manualChampionPick, setManualChampionPick] = useState(false)
  const [gameState, setGameState] = useState<GameState>('ahead_even')
  const [threats, setThreats] = useState<ThreatFlags>(INITIAL_THREATS)

  useEffect(() => {
    let cancelled = false

    async function loadAll() {
      try {
        const [champions, items, runes, matchupsWr, overrides] =
          await Promise.all([
            fetchJson<UIChampion[]>('champions.json'),
            fetchJson<UIItem[]>('items.json'),
            fetchJson<UIRune[]>('runes.json'),
            fetchJson<Matchups>('matchups_wr.json'),
            fetchJson<OverridesMeta>('overrides.json'),
          ])

        if (cancelled) return

        const initialEnemy = matchupsWr.roles.Solo?.garen
          ? 'garen'
          : Object.keys(matchupsWr.roles.Solo ?? {})[0] ?? champions[0].id
        const initialCounters = getCountersForRole(
          'Solo',
          initialEnemy,
          champions,
          matchupsWr,
        )

        setData({
          champions,
          items,
          runes,
          matchupsWr,
          patch: overrides.patch ?? '7.3g',
        })
        setEnemyLanerId(initialEnemy)
        setChampionId(initialCounters[0]?.championId ?? champions[0].id)
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load planner data.',
          )
        }
      }
    }

    void loadAll()
    return () => {
      cancelled = true
    }
  }, [])

  const soloChampions = useMemo(() => {
    if (!data) return []
    const soloMap =
      (role === 'Solo'
        ? data.matchupsWr.roles.Solo ?? data.matchupsWr.roles.Top
        : data.matchupsWr.roles[role]) ?? {}
    return data.champions
      .filter((c) => Object.hasOwn(soloMap, c.id))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [data, role])

  const championsById = useMemo(
    () => new Map((data?.champions ?? []).map((c) => [c.id, c])),
    [data],
  )

  const itemsById = useMemo(
    () => new Map((data?.items ?? []).map((i) => [i.id, i])),
    [data],
  )

  const runesById = useMemo(
    () => new Map((data?.runes ?? []).map((r) => [r.id, r])),
    [data],
  )

  const filteredEnemies = useMemo(() => {
    const q = enemySearch.trim().toLowerCase()
    if (!q) return soloChampions
    const matches = soloChampions.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.subclass.toLowerCase().includes(q),
    )
    return matches.length > 0 ? matches : soloChampions
  }, [soloChampions, enemySearch])

  const searchMatches = useMemo(() => {
    const q = enemySearch.trim().toLowerCase()
    if (!q) return []
    return soloChampions
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.subclass.toLowerCase().includes(q),
      )
      .slice(0, 6)
  }, [soloChampions, enemySearch])

  const counters = useMemo(() => {
    if (!data || !enemyLanerId) return []
    return getCountersForRole(role, enemyLanerId, data.champions, data.matchupsWr)
  }, [data, enemyLanerId, role])

  const activeChampionId = championId || counters[0]?.championId || ''

  const championMatchups = useMemo(() => {
    if (!data || !activeChampionId) return { beats: [], counteredBy: [] }
    return getMatchupsForChampion(role, activeChampionId, data.champions, data.matchupsWr)
  }, [data, role, activeChampionId])

  const matchPlan = useMemo(() => {
    if (!data || !activeChampionId || !enemyLanerId) return null
    return buildMatchPlan({
      role,
      championId: activeChampionId,
      enemyLanerId,
      gameState,
      threats,
      data,
    })
  }, [data, role, activeChampionId, enemyLanerId, gameState, threats])

  function handleSelectEnemy(nextEnemyId: string) {
    if (!data || !nextEnemyId) return
    setEnemyLanerId(nextEnemyId)
    const nextCounters = getCountersForRole(
      role,
      nextEnemyId,
      data.champions,
      data.matchupsWr,
    )
    if (!manualChampionPick || activeChampionId === nextEnemyId) {
      setChampionId(nextCounters[0]?.championId ?? activeChampionId)
      setManualChampionPick(false)
    }
  }

  function handleSelectRole(nextRole: Role) {
    if (!data || nextRole === role) return
    const map =
      (nextRole === 'Solo'
        ? data.matchupsWr.roles.Solo ?? data.matchupsWr.roles.Top
        : data.matchupsWr.roles[nextRole]) ?? {}
    const nextEnemy = QUICK_ENEMY_IDS[nextRole].find((id) => Object.hasOwn(map, id)) ??
      Object.keys(map)[0]
    if (!nextEnemy) return
    const nextCounters = getCountersForRole(nextRole, nextEnemy, data.champions, data.matchupsWr)
    setRole(nextRole)
    setEnemySearch('')
    setEnemyLanerId(nextEnemy)
    setChampionId(nextCounters[0]?.championId ?? '')
    setManualChampionPick(false)
  }

  function handleSelectCounter(nextChampionId: string) {
    setChampionId(nextChampionId)
    setManualChampionPick(false)
  }

  function handleSelectManualChampion(nextChampionId: string) {
    setChampionId(nextChampionId)
    setManualChampionPick(true)
    if (pickMode === 'pick_champion' && data && (!enemyLanerId || enemyLanerId === nextChampionId)) {
      const m = getMatchupsForChampion(role, nextChampionId, data.champions, data.matchupsWr)
      if (m.beats[0]) setEnemyLanerId(m.beats[0].championId)
    }
  }

  function toggleThreat(key: keyof ThreatFlags) {
    setThreats((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const activeChampion = championsById.get(activeChampionId)
  const activeEnemy = championsById.get(enemyLanerId)

  return (
    <main className="planner-shell">
      <header className="planner-header">
        <h1 className="planner-title">Wild Rift Match Planner</h1>
        <div className="header-controls">
          <div className="segmented-toggle mode-toggle" role="group" aria-label="View mode">
            <button
              type="button"
              className={`segment-btn${mode === 'planner' ? ' is-active' : ''}`}
              style={{ minHeight: 44 }}
              aria-pressed={mode === 'planner'}
              onClick={() => setMode('planner')}
            >
              Planner
            </button>
            <button
              type="button"
              className={`segment-btn${mode === 'lab' ? ' is-active' : ''}`}
              style={{ minHeight: 44 }}
              aria-pressed={mode === 'lab'}
              onClick={() => setMode('lab')}
            >
              Build Lab
            </button>
          </div>
          {mode === 'planner' ? (
            <div className="segmented-toggle role-toggle" role="group" aria-label="Role">
              {(['Solo', 'Jungle', 'Mid', 'Duo', 'Support'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`segment-btn${role === r ? ' is-active' : ''}`}
                  style={{ minHeight: 44 }}
                  aria-pressed={role === r}
                  onClick={() => handleSelectRole(r)}
                >
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
          ) : null}
          <span className="patch-pill">
            {mode === 'lab' ? 'Comparator Lab' : ROLE_LABEL[role]} · Patch{' '}
            {data?.patch ?? '7.3g'}
          </span>
        </div>
      </header>

      {error ? (
        <div className="status-card is-error" role="alert">
          Unable to load planner data: {error}
        </div>
      ) : !data || !matchPlan || !activeChampion || !activeEnemy ? (
        <div className="status-card" aria-live="polite">
          Loading Patch 7.3g champions, items, runes, and matchups…
        </div>
      ) : mode === 'lab' ? (
        <BuildLabPanel
          champions={data.champions}
          items={data.items}
          runes={data.runes}
          activePlan={matchPlan}
          enemyLanerId={enemyLanerId}
        />
      ) : (
        <>
          {/* Step 1: Enemy or My Champion (Reverse Selection) */}
          <section className="step-card" aria-labelledby="step-1-title">
            <div className="step-header">
              <div className="step-heading">
                <span className="step-badge">Step 1</span>
                <h2 id="step-1-title" className="step-title">
                  {pickMode === 'counter_enemy'
                    ? ROLE_ENEMY_TITLE[role]
                    : `My ${ROLE_LABEL[role]} Champion`}
                </h2>
              </div>
              <div className="pick-mode-controls">
                <div className="segmented-toggle pick-mode-toggle" role="group" aria-label="Selection mode">
                  <button
                    type="button"
                    className={`segment-btn${pickMode === 'counter_enemy' ? ' is-active' : ''}`}
                    aria-pressed={pickMode === 'counter_enemy'}
                    onClick={() => setPickMode('counter_enemy')}
                  >
                    Counter Enemy
                  </button>
                  <button
                    type="button"
                    className={`segment-btn${pickMode === 'pick_champion' ? ' is-active' : ''}`}
                    aria-pressed={pickMode === 'pick_champion'}
                    onClick={() => setPickMode('pick_champion')}
                  >
                    Pick My Champion
                  </button>
                </div>
                <span className="step-meta">
                  {soloChampions.length} {ROLE_LABEL[role]} champions
                </span>
              </div>
            </div>

            {pickMode === 'counter_enemy' ? (
              <>
                <div className="enemy-controls">
                  <input
                    type="search"
                    className="field-input"
                    aria-label="Filter enemies"
                    placeholder="Search enemy (e.g. Darius, Fiora, Sett)..."
                    value={enemySearch}
                    onChange={(e) => {
                      const next = e.target.value
                      setEnemySearch(next)
                      const q = next.trim().toLowerCase()
                      if (q) {
                        const exact = soloChampions.find(
                          (c) => c.name.toLowerCase() === q,
                        )
                        if (exact) handleSelectEnemy(exact.id)
                      }
                    }}
                  />

                  <select
                    className="field-select"
                    aria-label="Select enemy"
                    value={
                      filteredEnemies.some((c) => c.id === enemyLanerId)
                        ? enemyLanerId
                        : filteredEnemies[0]?.id ?? enemyLanerId
                    }
                    onChange={(e) => handleSelectEnemy(e.target.value)}
                  >
                    {filteredEnemies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.subclass}
                      </option>
                    ))}
                  </select>
                </div>

                {enemySearch.trim() ? (
                  <div className="chip-group">
                    <span className="chip-label">
                      {searchMatches.length > 0
                        ? 'Search Matches'
                        : 'No matches found'}
                    </span>
                    {searchMatches.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`pill-btn${
                          enemyLanerId === c.id ? ' is-active-gold' : ''
                        }`}
                        onClick={() => handleSelectEnemy(c.id)}
                      >
                        <GameIcon
                          src={getChampionIconSrc(c.id)}
                          fallbackSrc={c.avatar}
                          variant="champion"
                          size="xs"
                          label={c.name}
                        />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="chip-group">
                  <span className="chip-label">Quick Select</span>
                  {QUICK_ENEMY_IDS[role].map((id) => {
                    const champ = championsById.get(id)
                    if (!champ) return null
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`pill-btn${
                          enemyLanerId === id ? ' is-active-gold' : ''
                        }`}
                        aria-pressed={enemyLanerId === id}
                        onClick={() => handleSelectEnemy(id)}
                      >
                        <GameIcon
                          src={getChampionIconSrc(champ.id)}
                          fallbackSrc={champ.avatar}
                          variant="champion"
                          size="xs"
                          label={champ.name}
                        />
                        <span>{champ.name}</span>
                      </button>
                    )
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="enemy-controls">
                  <input
                    type="search"
                    className="field-input"
                    aria-label="Filter your champions"
                    placeholder="Search my champion (e.g. Garen, Aatrox, Jax)..."
                    value={enemySearch}
                    onChange={(e) => {
                      const next = e.target.value
                      setEnemySearch(next)
                      const q = next.trim().toLowerCase()
                      if (q) {
                        const exact = soloChampions.find(
                          (c) => c.name.toLowerCase() === q,
                        )
                        if (exact) handleSelectManualChampion(exact.id)
                      }
                    }}
                  />

                  <select
                    className="field-select"
                    aria-label="Select my champion"
                    value={activeChampionId}
                    onChange={(e) => handleSelectManualChampion(e.target.value)}
                  >
                    {filteredEnemies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.subclass}
                      </option>
                    ))}
                  </select>
                </div>

                {enemySearch.trim() ? (
                  <div className="chip-group">
                    <span className="chip-label">
                      {searchMatches.length > 0
                        ? 'Search Matches'
                        : 'No matches found'}
                    </span>
                    {searchMatches.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`pill-btn${
                          activeChampionId === c.id ? ' is-active-gold' : ''
                        }`}
                        onClick={() => handleSelectManualChampion(c.id)}
                      >
                        <GameIcon
                          src={getChampionIconSrc(c.id)}
                          fallbackSrc={c.avatar}
                          variant="champion"
                          size="xs"
                          label={c.name}
                        />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="chip-group">
                  <span className="chip-label">Quick Select</span>
                  {QUICK_ENEMY_IDS[role].map((id) => {
                    const champ = championsById.get(id)
                    if (!champ) return null
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`pill-btn${
                          activeChampionId === id ? ' is-active-gold' : ''
                        }`}
                        aria-pressed={activeChampionId === id}
                        onClick={() => handleSelectManualChampion(id)}
                      >
                        <GameIcon
                          src={getChampionIconSrc(champ.id)}
                          fallbackSrc={champ.avatar}
                          variant="champion"
                          size="xs"
                          label={champ.name}
                        />
                        <span>{champ.name}</span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </section>

          {/* Step 2: Counter-Picks or Matchup Targets */}
          {pickMode === 'counter_enemy' ? (
            <section className="step-card" aria-labelledby="step-2-title">
              <div className="step-header">
                <div className="step-heading">
                  <span className="step-badge">Step 2</span>
                  <h2 id="step-2-title" className="step-title">
                    Top 3 {ROLE_LABEL[role]} Counter-Picks vs {activeEnemy.name}
                  </h2>
                </div>
                <span className="step-meta">Tap to lock your pick</span>
              </div>

              <div className="counters-grid">
                {counters.map((counter) => {
                  const selected = activeChampionId === counter.championId
                  const delta = formatWinRateDelta(counter.winRateDelta)
                  const champ = championsById.get(counter.championId)
                  return (
                    <button
                      key={counter.championId}
                      type="button"
                      className={`counter-card${selected ? ' is-selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => handleSelectCounter(counter.championId)}
                    >
                      <div className="counter-top">
                        <div className="counter-identity-wrap">
                          <GameIcon
                            src={getChampionIconSrc(counter.championId)}
                            fallbackSrc={champ?.avatar}
                            variant="champion"
                            size="md"
                            label={counter.name}
                          />
                          <div className="counter-identity">
                            <span className="counter-name">{counter.name}</span>
                            <span className="subclass-badge">
                              {counter.subclass}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`wr-delta-pill${
                            delta.isEstimate ? ' is-estimate' : ''
                          }`}
                        >
                          {delta.text}
                        </span>
                      </div>
                      <p className="counter-reason">{counter.reason}</p>
                    </button>
                  )
                })}
              </div>

              <div className="manual-pick-row">
                <label
                  htmlFor="manual-champion-select"
                  className="manual-pick-label"
                >
                  Or pick your champion
                </label>
                <select
                  id="manual-champion-select"
                  className="field-select"
                  value={activeChampionId}
                  onChange={(e) => handleSelectManualChampion(e.target.value)}
                >
                  {soloChampions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.subclass}
                    </option>
                  ))}
                </select>
              </div>
            </section>
          ) : (
            <section className="step-card" aria-labelledby="step-2-title">
              <div className="step-header">
                <div className="step-heading">
                  <span className="step-badge">Step 2</span>
                  <h2 id="step-2-title" className="step-title">
                    {activeChampion.name} Matchups · Tap Opponent for Plan
                  </h2>
                </div>
                <span className="step-meta">Plan updates vs selected enemy</span>
              </div>

              <h3 className="matchup-group-label">Who {activeChampion.name} Counters</h3>
              <div className="counters-grid">
                {championMatchups.beats.map((m) => {
                  const selected = enemyLanerId === m.championId
                  const champ = championsById.get(m.championId)
                  const wrText =
                    m.winRateDelta === 0
                      ? 'Subclass Est.'
                      : `+${m.winRateDelta.toFixed(1)}% WR`
                  return (
                    <button
                      key={`beat-${m.championId}`}
                      type="button"
                      className={`counter-card${selected ? ' is-selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => setEnemyLanerId(m.championId)}
                    >
                      <div className="counter-top">
                        <div className="counter-identity-wrap">
                          <GameIcon
                            src={getChampionIconSrc(m.championId)}
                            fallbackSrc={champ?.avatar}
                            variant="champion"
                            size="md"
                            label={m.name}
                          />
                          <div className="counter-identity">
                            <span className="counter-name">{m.name}</span>
                            <span className="subclass-badge">{m.subclass}</span>
                          </div>
                        </div>
                        <span
                          className={`wr-delta-pill${
                            m.winRateDelta === 0 ? ' is-estimate' : ''
                          }`}
                        >
                          {wrText}
                        </span>
                      </div>
                      <p className="counter-reason">{m.reason}</p>
                    </button>
                  )
                })}
              </div>

              <h3 className="matchup-group-label">Watch Out For</h3>
              <div className="counters-grid">
                {championMatchups.counteredBy.map((m) => {
                  const selected = enemyLanerId === m.championId
                  const champ = championsById.get(m.championId)
                  const wrText =
                    m.winRateDelta === 0
                      ? 'Watch Threat'
                      : `${m.winRateDelta.toFixed(1)}% WR`
                  return (
                    <button
                      key={`danger-${m.championId}`}
                      type="button"
                      className={`counter-card${selected ? ' is-selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => setEnemyLanerId(m.championId)}
                    >
                      <div className="counter-top">
                        <div className="counter-identity-wrap">
                          <GameIcon
                            src={getChampionIconSrc(m.championId)}
                            fallbackSrc={champ?.avatar}
                            variant="champion"
                            size="md"
                            label={m.name}
                          />
                          <div className="counter-identity">
                            <span className="counter-name">{m.name}</span>
                            <span className="subclass-badge">{m.subclass}</span>
                          </div>
                        </div>
                        <span
                          className={`wr-delta-pill${
                            m.winRateDelta === 0 ? ' is-estimate' : ' is-warning'
                          }`}
                        >
                          {wrText}
                        </span>
                      </div>
                      <p className="counter-reason">{m.reason}</p>
                    </button>
                  )
                })}
              </div>

              <div className="manual-pick-row">
                <label
                  htmlFor="reverse-enemy-select"
                  className="manual-pick-label"
                >
                  Or pick any opponent
                </label>
                <select
                  id="reverse-enemy-select"
                  className="field-select"
                  value={enemyLanerId}
                  onChange={(e) => setEnemyLanerId(e.target.value)}
                >
                  {soloChampions
                    .filter((c) => c.id !== activeChampionId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.subclass}
                      </option>
                    ))}
                </select>
              </div>
            </section>
          )}

          {/* Step 3: Match State & Enemy Threats */}
          <section className="step-card" aria-labelledby="step-3-title">
            <div className="step-header">
              <div className="step-heading">
                <span className="step-badge">Step 3</span>
                <h2 id="step-3-title" className="step-title">
                  Match State &amp; Enemy Threats
                </h2>
              </div>
              <span className="step-meta">Instant plan updates</span>
            </div>

            <div className="state-threats-layout">
              <div
                className="segmented-toggle"
                role="group"
                aria-label="Match state"
              >
                <button
                  type="button"
                  className={`segment-btn${
                    gameState === 'ahead_even' ? ' is-active' : ''
                  }`}
                  aria-pressed={gameState === 'ahead_even'}
                  onClick={() => setGameState('ahead_even')}
                >
                  Even / Ahead
                </button>
                <button
                  type="button"
                  className={`segment-btn${
                    gameState === 'behind' ? ' is-active' : ''
                  }`}
                  aria-pressed={gameState === 'behind'}
                  onClick={() => setGameState('behind')}
                >
                  Behind
                </button>
              </div>

              <div
                className="threat-grid"
                role="group"
                aria-label="Enemy threats"
              >
                {THREAT_OPTIONS.map(({ key, label }) => {
                  const active = threats[key]
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`threat-pill${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => toggleThreat(key)}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          {/* Step 4: Canonical Match Plan Card */}
          <MatchPlanCard
            plan={matchPlan}
            champion={activeChampion}
            enemy={activeEnemy}
            runesById={runesById}
            itemsById={itemsById}
            threats={threats}
          />
        </>
      )}

      <footer className="planner-footer">
        Wild Rift Match Planner isn&apos;t endorsed by Riot Games and
        doesn&apos;t reflect the views or opinions of Riot Games or anyone
        officially involved in producing or managing Riot Games properties.
      </footer>
    </main>
  )
}
