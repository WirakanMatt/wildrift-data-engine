import { useEffect, useMemo, useState } from 'react'
import { BuildLabPanel } from './components/BuildLabPanel'
import { DraftPanel, MAX_BANS } from './components/DraftPanel'
import { GameIcon, getChampionIconSrc } from './components/GameIcon'
import {
  BuildsTab,
  OverviewTab,
  RunesTab,
  type PlanTabId,
  type UIChampion,
  type UIItem,
  type UIRune,
} from './components/MatchPlanCard'
import { getCountersForRole, getMatchupsForChampion } from './engine/counters'
import {
  createEmptyDraft,
  getDraftExcludedIds,
  inferThreatsFromEnemyComp,
  resolveEffectiveThreats,
} from './engine/draft'
import { buildMatchPlan } from './engine/planner'
import type {
  CounterPickSuggestion,
  DraftState,
  GameState,
  Matchups,
  PlannerData,
  Role,
  ThreatFlags,
  ThreatOverrides,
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

const ROLES: Role[] = ['Solo', 'Jungle', 'Mid', 'Duo', 'Support']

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

const TABS: { id: PlanTabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'builds', label: 'Builds & Components' },
  { id: 'runes', label: 'Runes' },
  { id: 'matchups', label: 'Matchups' },
  { id: 'lab', label: 'Build Lab' },
]

async function fetchJson<T>(fileName: string): Promise<T> {
  const url = `${import.meta.env.BASE_URL}data/${fileName}`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to load ${fileName} (${response.status})`)
  }
  return response.json() as Promise<T>
}

function formatWinRateDelta(winRateDelta: number, mode: 'counter' | 'beats' | 'danger') {
  if (winRateDelta === 0) {
    return { text: mode === 'danger' ? 'Watch Threat' : 'Subclass Est.', isEstimate: true }
  }
  if (mode === 'counter') {
    const adv = -winRateDelta
    return { text: `${adv >= 0 ? '+' : ''}${adv.toFixed(1)}% WR`, isEstimate: false }
  }
  if (mode === 'beats') return { text: `+${winRateDelta.toFixed(1)}% WR`, isEstimate: false }
  return { text: `${winRateDelta.toFixed(1)}% WR`, isEstimate: false }
}

export default function App() {
  const [data, setData] = useState<LoadedData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [tab, setTab] = useState<PlanTabId>('overview')
  const [pickMode, setPickMode] = useState<'counter_enemy' | 'pick_champion'>('counter_enemy')
  const [role, setRole] = useState<Role>('Solo')
  const [search, setSearch] = useState('')
  const [enemyLanerId, setEnemyLanerId] = useState('garen')
  const [championId, setChampionId] = useState('')
  const [manualChampionPick, setManualChampionPick] = useState(false)
  const [gameState, setGameState] = useState<GameState>('ahead_even')
  const [overrides, setOverrides] = useState<ThreatOverrides>({})
  const [draft, setDraft] = useState<DraftState>(createEmptyDraft)
  const [draftOpen, setDraftOpen] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadAll() {
      try {
        const [champions, items, runes, matchupsWr, overridesMeta] = await Promise.all([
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
        const initialCounters = getCountersForRole('Solo', initialEnemy, champions, matchupsWr)

        setData({ champions, items, runes, matchupsWr, patch: overridesMeta.patch ?? '7.3h' })
        setEnemyLanerId(initialEnemy)
        setChampionId(initialCounters[0]?.championId ?? champions[0].id)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load planner data.')
      }
    }

    void loadAll()
    return () => {
      cancelled = true
    }
  }, [])

  const roleMap = useMemo(() => {
    if (!data) return {}
    return (role === 'Solo' ? data.matchupsWr.roles.Solo ?? data.matchupsWr.roles.Top : data.matchupsWr.roles[role]) ?? {}
  }, [data, role])

  const roleChampions = useMemo(() => {
    if (!data) return []
    return data.champions.filter((c) => Object.hasOwn(roleMap, c.id)).sort((a, b) => a.name.localeCompare(b.name))
  }, [data, roleMap])

  const championsById = useMemo(() => new Map((data?.champions ?? []).map((c) => [c.id, c])), [data])
  const itemsById = useMemo(() => new Map((data?.items ?? []).map((i) => [i.id, i])), [data])
  const runesById = useMemo(() => new Map((data?.runes ?? []).map((r) => [r.id, r])), [data])

  const searchMatches = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return []
    return roleChampions
      .filter((c) => c.name.toLowerCase().includes(q) || c.id.includes(q) || c.subclass.toLowerCase().includes(q))
      .slice(0, 6)
  }, [roleChampions, search])

  // Draft-driven threats: enemy picks infer flags, manual taps override.
  const inference = useMemo(
    () => inferThreatsFromEnemyComp(Object.values(draft.enemyPicks).filter((id): id is string => Boolean(id)), data?.champions ?? []),
    [draft.enemyPicks, data],
  )
  const threats: ThreatFlags = useMemo(
    () => resolveEffectiveThreats(inference.threats, overrides),
    [inference, overrides],
  )

  const excludedIds = useMemo(
    () => getDraftExcludedIds(draft, { keepIds: [enemyLanerId, championId] }),
    [draft, enemyLanerId, championId],
  )
  const draftActive = draft.bans.length + Object.keys(draft.allyPicks).length + Object.keys(draft.enemyPicks).length

  const counters = useMemo(() => {
    if (!data || !enemyLanerId) return []
    return getCountersForRole(role, enemyLanerId, data.champions, data.matchupsWr, excludedIds)
  }, [data, enemyLanerId, role, excludedIds])

  const activeChampionId = championId || counters[0]?.championId || ''

  const championMatchups = useMemo(() => {
    if (!data || !activeChampionId) return { beats: [], counteredBy: [] }
    return getMatchupsForChampion(role, activeChampionId, data.champions, data.matchupsWr, excludedIds)
  }, [data, role, activeChampionId, excludedIds])

  const matchPlan = useMemo(() => {
    if (!data || !activeChampionId || !enemyLanerId) return null
    return buildMatchPlan({ role, championId: activeChampionId, enemyLanerId, gameState, threats, data })
  }, [data, role, activeChampionId, enemyLanerId, gameState, threats])

  function handleSelectEnemy(nextEnemyId: string) {
    if (!data || !nextEnemyId) return
    setEnemyLanerId(nextEnemyId)
    if (!manualChampionPick || activeChampionId === nextEnemyId) {
      const next = getCountersForRole(role, nextEnemyId, data.champions, data.matchupsWr, excludedIds)
      setChampionId(next[0]?.championId ?? activeChampionId)
      setManualChampionPick(false)
    }
  }

  function handleSelectRole(nextRole: Role) {
    if (!data || nextRole === role) return
    const map = (nextRole === 'Solo' ? data.matchupsWr.roles.Solo ?? data.matchupsWr.roles.Top : data.matchupsWr.roles[nextRole]) ?? {}
    const drafted = draft.enemyPicks[nextRole]
    const nextEnemy = (drafted && Object.hasOwn(map, drafted) ? drafted : undefined) ??
      QUICK_ENEMY_IDS[nextRole].find((id) => Object.hasOwn(map, id)) ?? Object.keys(map)[0]
    if (!nextEnemy) return
    const draftedAlly = draft.allyPicks[nextRole]
    const nextCounters = getCountersForRole(nextRole, nextEnemy, data.champions, data.matchupsWr, excludedIds)
    setRole(nextRole)
    setSearch('')
    setEnemyLanerId(nextEnemy)
    if (draftedAlly && Object.hasOwn(map, draftedAlly)) {
      setChampionId(draftedAlly)
      setManualChampionPick(true)
    } else {
      setChampionId(nextCounters[0]?.championId ?? '')
      setManualChampionPick(false)
    }
  }

  function handleSelectCounter(nextChampionId: string) {
    setChampionId(nextChampionId)
    setManualChampionPick(false)
  }

  function handleSelectManualChampion(nextChampionId: string) {
    setChampionId(nextChampionId)
    setManualChampionPick(true)
    if (pickMode === 'pick_champion' && data && (!enemyLanerId || enemyLanerId === nextChampionId)) {
      const m = getMatchupsForChampion(role, nextChampionId, data.champions, data.matchupsWr, excludedIds)
      if (m.beats[0]) setEnemyLanerId(m.beats[0].championId)
    }
  }

  function toggleThreat(key: keyof ThreatFlags) {
    setOverrides((prev) => {
      const nextValue = !threats[key]
      // Toggling back to the inferred value clears the manual override.
      if (nextValue === inference.threats[key]) {
        const rest = { ...prev }
        delete rest[key]
        return rest
      }
      return { ...prev, [key]: nextValue }
    })
  }

  function addBan(id: string) {
    setDraft((d) => (d.bans.includes(id) || d.bans.length >= MAX_BANS ? d : { ...d, bans: [...d.bans, id] }))
  }

  function removeBan(id: string) {
    setDraft((d) => ({ ...d, bans: d.bans.filter((b) => b !== id) }))
  }

  function pickDraft(side: 'ally' | 'enemy', draftRole: Role, id: string | null) {
    setDraft((d) => {
      const key = side === 'ally' ? 'allyPicks' : 'enemyPicks'
      const next = { ...d[key] }
      if (id) next[draftRole] = id
      else delete next[draftRole]
      return { ...d, [key]: next }
    })
    if (!id || draftRole !== role) return
    if (side === 'enemy') {
      handleSelectEnemy(id)
    } else if (Object.hasOwn(roleMap, id)) {
      setChampionId(id)
      setManualChampionPick(true)
    }
  }

  function resetDraft() {
    setDraft(createEmptyDraft())
    setOverrides({})
  }

  const activeChampion = championsById.get(activeChampionId)
  const activeEnemy = championsById.get(enemyLanerId)
  const bans = draft.bans.length
  const picks = Object.keys(draft.allyPicks).length + Object.keys(draft.enemyPicks).length

  function suggestionCard(m: CounterPickSuggestion, mode: 'counter' | 'beats' | 'danger', selected: boolean, onSelect: () => void) {
    const delta = formatWinRateDelta(m.winRateDelta, mode)
    const champ = championsById.get(m.championId)
    return (
      <button
        key={`${mode}-${m.championId}`}
        type="button"
        className={`counter-card${selected ? ' is-selected' : ''}`}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <div className="counter-top">
          <div className="counter-identity-wrap">
            <GameIcon src={getChampionIconSrc(m.championId)} fallbackSrc={champ?.avatar} variant="champion" size="md" label={m.name} />
            <div className="counter-identity">
              <span className="counter-name">{m.name}</span>
              <span className="subclass-badge">{m.subclass}</span>
            </div>
          </div>
          <span className={`wr-delta-pill${delta.isEstimate ? ' is-estimate' : mode === 'danger' ? ' is-warning' : ''}`}>
            {delta.text}
          </span>
        </div>
        <p className="counter-reason">{m.reason}</p>
      </button>
    )
  }

  function renderMatchupsTab() {
    if (!data || !activeChampion || !activeEnemy) return null
    const pickingMine = pickMode === 'pick_champion'
    const onChipSelect = (id: string) => (pickingMine ? handleSelectManualChampion(id) : handleSelectEnemy(id))
    const currentSelection = pickingMine ? activeChampionId : enemyLanerId
    const chips = search.trim()
      ? searchMatches
      : QUICK_ENEMY_IDS[role].map((id) => championsById.get(id)).filter((c): c is UIChampion => Boolean(c))
    return (
      <section className="tab-panel" aria-label="Matchups">
        <div className="step-header">
          <h2 className="step-title">{pickingMine ? `My ${ROLE_LABEL[role]} Champion` : ROLE_ENEMY_TITLE[role]}</h2>
          <div className="segmented-toggle pick-mode-toggle" role="group" aria-label="Selection mode">
            <button type="button" className={`segment-btn${!pickingMine ? ' is-active' : ''}`} aria-pressed={!pickingMine}
              onClick={() => setPickMode('counter_enemy')}>Counter Enemy</button>
            <button type="button" className={`segment-btn${pickingMine ? ' is-active' : ''}`} aria-pressed={pickingMine}
              onClick={() => setPickMode('pick_champion')}>Pick My Champion</button>
          </div>
        </div>
        {draftActive > 0 ? (
          <p className="draft-filter-note">{excludedIds.size} drafted/banned champions filtered from suggestions</p>
        ) : null}

        <div className="enemy-controls">
          <input
            type="search"
            className="field-input"
            aria-label={pickingMine ? 'Search my champion' : 'Search enemy'}
            placeholder={pickingMine ? 'Search my champion…' : 'Search enemy (e.g. Darius, Fiora, Sett)…'}
            value={search}
            onChange={(e) => {
              const next = e.target.value
              setSearch(next)
              const exact = roleChampions.find((c) => c.name.toLowerCase() === next.trim().toLowerCase())
              if (exact) onChipSelect(exact.id)
            }}
          />
          <select
            className="field-select"
            aria-label={pickingMine ? 'Select my champion' : 'Select enemy'}
            value={currentSelection}
            onChange={(e) => onChipSelect(e.target.value)}
          >
            {roleChampions.map((c) => (
              <option key={c.id} value={c.id}>{c.name} · {c.subclass}</option>
            ))}
          </select>
        </div>

        <div className="chip-group">
          <span className="chip-label">{search.trim() ? (searchMatches.length ? 'Search Matches' : 'No matches found') : 'Quick Select'}</span>
          {chips.map((c) => (
            <button key={c.id} type="button" className={`pill-btn${currentSelection === c.id ? ' is-active-gold' : ''}`}
              aria-pressed={currentSelection === c.id} onClick={() => onChipSelect(c.id)}>
              <GameIcon src={getChampionIconSrc(c.id)} fallbackSrc={c.avatar} variant="champion" size="xs" label={c.name} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>

        {!pickingMine ? (
          <>
            <h3 className="matchup-group-label">Top 3 {ROLE_LABEL[role]} Counter-Picks vs {activeEnemy.name}</h3>
            <div className="counters-grid">
              {counters.map((c) => suggestionCard(c, 'counter', activeChampionId === c.championId, () => handleSelectCounter(c.championId)))}
            </div>
          </>
        ) : (
          <>
            <h3 className="matchup-group-label">Who {activeChampion.name} Counters</h3>
            <div className="counters-grid">
              {championMatchups.beats.map((m) => suggestionCard(m, 'beats', enemyLanerId === m.championId, () => setEnemyLanerId(m.championId)))}
            </div>
            <h3 className="matchup-group-label">Watch Out For</h3>
            <div className="counters-grid">
              {championMatchups.counteredBy.map((m) => suggestionCard(m, 'danger', enemyLanerId === m.championId, () => setEnemyLanerId(m.championId)))}
            </div>
            <div className="manual-pick-row">
              <label htmlFor="reverse-enemy-select" className="manual-pick-label">Or pick any opponent</label>
              <select id="reverse-enemy-select" className="field-select" value={enemyLanerId} onChange={(e) => setEnemyLanerId(e.target.value)}>
                {roleChampions.filter((c) => c.id !== activeChampionId).map((c) => (
                  <option key={c.id} value={c.id}>{c.name} · {c.subclass}</option>
                ))}
              </select>
            </div>
          </>
        )}
      </section>
    )
  }

  const ready = Boolean(data && matchPlan && activeChampion && activeEnemy)

  return (
    <main className={`planner-shell${ready ? ' has-tabbar' : ''}`}>
      <header className="app-hero">
        <div className="hero-utility">
          <h1 className="planner-title">Wild Rift Match Planner</h1>
          <div className="segmented-toggle role-toggle" role="group" aria-label="Role">
            {ROLES.map((r) => (
              <button key={r} type="button" className={`segment-btn${role === r ? ' is-active' : ''}`}
                style={{ minHeight: 44 }} aria-pressed={role === r} onClick={() => handleSelectRole(r)}>
                {ROLE_LABEL[r]}
              </button>
            ))}
          </div>
          <span className="patch-pill">Patch {data?.patch ?? '7.3h'}</span>
          <button type="button" className={`pill-btn draft-toggle${draftOpen ? ' is-active-gold' : ''}`}
            style={{ minHeight: 44 }} aria-expanded={draftOpen} onClick={() => setDraftOpen((o) => !o)}>
            {draftActive > 0 ? `Draft · ${bans}B / ${picks}P` : 'Draft Mode'}
          </button>
        </div>

        {ready && activeChampion && activeEnemy ? (
          <div className="hero-matchup">
            <div className="hero-side">
              <GameIcon src={getChampionIconSrc(activeChampion.id)} fallbackSrc={activeChampion.avatar} variant="champion" size="lg" label={activeChampion.name} />
              <div className="hero-side-text">
                <strong>{activeChampion.name}</strong>
                <span className="subclass-badge">{activeChampion.subclass} · {ROLE_LABEL[role]}</span>
                <button type="button" className="link-btn" onClick={() => { setPickMode('pick_champion'); setTab('matchups') }}>Swap Champ</button>
              </div>
            </div>
            <div className="hero-center">
              <span className="matchup-vs">vs</span>
              <div className="segmented-toggle" role="group" aria-label="Match state">
                <button type="button" className={`segment-btn${gameState === 'ahead_even' ? ' is-active' : ''}`}
                  aria-pressed={gameState === 'ahead_even'} onClick={() => setGameState('ahead_even')}>Even / Ahead</button>
                <button type="button" className={`segment-btn${gameState === 'behind' ? ' is-active' : ''}`}
                  aria-pressed={gameState === 'behind'} onClick={() => setGameState('behind')}>Behind</button>
              </div>
            </div>
            <div className="hero-side is-enemy">
              <GameIcon src={getChampionIconSrc(activeEnemy.id)} fallbackSrc={activeEnemy.avatar} variant="champion" size="lg" label={activeEnemy.name} />
              <div className="hero-side-text">
                <strong>{activeEnemy.name}</strong>
                <span className="subclass-badge">{activeEnemy.subclass}</span>
                <button type="button" className="link-btn" onClick={() => { setPickMode('counter_enemy'); setTab('matchups') }}>Change Enemy</button>
              </div>
            </div>
          </div>
        ) : null}

        {ready ? (
          <nav className="tab-bar" aria-label="Sections">
            {TABS.map((t) => (
              <button key={t.id} type="button" className={`tab-btn${tab === t.id ? ' is-active' : ''}`}
                aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
        ) : null}
      </header>

      {draftOpen && data ? (
        <DraftPanel
          champions={data.champions}
          draft={draft}
          inference={inference}
          onAddBan={addBan}
          onRemoveBan={removeBan}
          onPick={pickDraft}
          onReset={resetDraft}
        />
      ) : null}

      {error ? (
        <div className="status-card is-error" role="alert">Unable to load planner data: {error}</div>
      ) : !data || !matchPlan || !activeChampion || !activeEnemy ? (
        <div className="status-card" aria-live="polite">Loading Patch 7.3h champions, items, runes, and matchups…</div>
      ) : tab === 'overview' ? (
        <OverviewTab
          plan={matchPlan}
          runesById={runesById}
          itemsById={itemsById}
          threats={threats}
          inferredReasons={inference.reasons}
          overrides={overrides}
          onToggleThreat={toggleThreat}
          onJump={setTab}
        />
      ) : tab === 'builds' ? (
        <BuildsTab plan={matchPlan} runesById={runesById} itemsById={itemsById} threats={threats} />
      ) : tab === 'runes' ? (
        <RunesTab plan={matchPlan} runesById={runesById} itemsById={itemsById} threats={threats} />
      ) : tab === 'matchups' ? (
        renderMatchupsTab()
      ) : (
        <BuildLabPanel
          champions={data.champions}
          items={data.items}
          runes={data.runes}
          activePlan={matchPlan}
          enemyLanerId={enemyLanerId}
        />
      )}

      <footer className="planner-footer">
        Wild Rift Match Planner isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot
        Games or anyone officially involved in producing or managing Riot Games properties.
      </footer>
    </main>
  )
}
