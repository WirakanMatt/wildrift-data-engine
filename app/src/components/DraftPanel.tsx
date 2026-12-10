import { useMemo, useState } from 'react'
import type { DraftState, Role, ThreatFlags, ThreatInferenceResult } from '../engine/types'
import { GameIcon, getChampionIconSrc } from './GameIcon'
import type { UIChampion } from './MatchPlanCard'

const DRAFT_ROLES: Role[] = ['Solo', 'Jungle', 'Mid', 'Duo', 'Support']
const ROLE_NAMES: Record<Role, string> = {
  Solo: 'Baron', Jungle: 'Jungle', Mid: 'Mid', Duo: 'Duo', Support: 'Support',
}
const THREAT_NAMES: Record<keyof ThreatFlags, string> = {
  heavyHealing: 'Heavy Healing', heavyShields: 'Heavy Shields', critCarries: 'Crit Carries', heavyTanks: 'Heavy Tanks',
}
export const MAX_BANS = 10

type PickTarget =
  | { kind: 'ban' }
  | { kind: 'enemy'; role: Role }
  | { kind: 'ally'; role: Role }

interface DraftPanelProps {
  champions: UIChampion[]
  draft: DraftState
  inference: ThreatInferenceResult
  onAddBan: (id: string) => void
  onRemoveBan: (id: string) => void
  onPick: (side: 'ally' | 'enemy', role: Role, id: string | null) => void
  onReset: () => void
}

export function DraftPanel({ champions, draft, inference, onAddBan, onRemoveBan, onPick, onReset }: DraftPanelProps) {
  const [target, setTarget] = useState<PickTarget | null>(null)
  const [query, setQuery] = useState('')

  const used = useMemo(() => new Set<string>([
    ...draft.bans,
    ...Object.values(draft.allyPicks),
    ...Object.values(draft.enemyPicks),
  ].filter((id): id is string => Boolean(id))), [draft])
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pool = [...champions].sort((a, b) => a.name.localeCompare(b.name))
    return (q ? pool.filter((c) => c.name.toLowerCase().includes(q) || c.id.includes(q)) : pool).slice(0, 12)
  }, [champions, query])

  function choose(id: string) {
    if (!target || used.has(id)) return
    if (target.kind === 'ban') onAddBan(id)
    else onPick(target.kind, target.role, id)
    setTarget(null)
    setQuery('')
  }

  function slot(side: 'ally' | 'enemy', role: Role) {
    const id = (side === 'ally' ? draft.allyPicks : draft.enemyPicks)[role]
    const champ = id ? byId.get(id) : undefined
    const selected = target && target.kind === side && target.role === role
    return (
      <div key={`${side}-${role}`} className={`draft-slot${selected ? ' is-selecting' : ''}`}>
        <button type="button" className="draft-slot-btn" onClick={() => setTarget({ kind: side, role })}>
          {champ ? (
            <GameIcon src={getChampionIconSrc(champ.id)} fallbackSrc={champ.avatar} variant="champion" size="sm" label={champ.name} />
          ) : (
            <span className="draft-slot-empty">+</span>
          )}
          <span className="draft-slot-text">
            <small>{ROLE_NAMES[role]}</small>
            <span>{champ?.name ?? 'Empty'}</span>
          </span>
        </button>
        {champ ? (
          <button type="button" className="draft-clear" aria-label={`Clear ${champ.name}`} onClick={() => onPick(side, role, null)}>×</button>
        ) : null}
      </div>
    )
  }

  const liveThreats = (Object.keys(THREAT_NAMES) as (keyof ThreatFlags)[])
    .filter((k) => inference.threats[k])
    .map((k) => `${THREAT_NAMES[k]} (${inference.reasons[k].slice(0, 2).join(', ')})`)

  return (
    <section className="draft-panel" aria-label="Champion Select draft">
      <div className="draft-header">
        <h2 className="draft-title">Champion Select</h2>
        <button type="button" className="pill-btn" onClick={onReset}>Reset Draft</button>
      </div>

      <div className="draft-section">
        <h3 className="draft-label">Bans ({draft.bans.length}/{MAX_BANS})</h3>
        <div className="draft-bans">
          {draft.bans.map((id) => {
            const c = byId.get(id)
            return (
              <span key={id} className="ban-chip">
                <GameIcon src={getChampionIconSrc(id)} fallbackSrc={c?.avatar} variant="champion" size="xs" label={c?.name ?? id} />
                <button type="button" aria-label={`Remove ban ${c?.name ?? id}`} onClick={() => onRemoveBan(id)}>×</button>
              </span>
            )
          })}
          {draft.bans.length < MAX_BANS ? (
            <button type="button" className="pill-btn" onClick={() => setTarget({ kind: 'ban' })}>+ Add Ban</button>
          ) : null}
        </div>
      </div>

      <div className="draft-teams">
        <div className="draft-section">
          <h3 className="draft-label">Enemy Team</h3>
          {DRAFT_ROLES.map((r) => slot('enemy', r))}
        </div>
        <div className="draft-section">
          <h3 className="draft-label">Ally Team</h3>
          {DRAFT_ROLES.map((r) => slot('ally', r))}
        </div>
      </div>

      <p className="draft-threats" aria-live="polite">
        {liveThreats.length ? `Live Threats Detected: ${liveThreats.join(', ')}` : 'No enemy threats detected yet.'}
      </p>

      {target ? (
        <div className="draft-picker">
          <input
            type="search"
            className="field-input"
            autoFocus
            aria-label="Search champions"
            placeholder={target.kind === 'ban' ? 'Search champion to ban…' : `Search ${target.kind} ${ROLE_NAMES[target.role]}…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="draft-results">
            {results.map((c) => (
              <button key={c.id} type="button" className="draft-result" disabled={used.has(c.id)} onClick={() => choose(c.id)}>
                <GameIcon src={getChampionIconSrc(c.id)} fallbackSrc={c.avatar} variant="champion" size="xs" label={c.name} />
                <span>{c.name}</span>
                {used.has(c.id) ? <small>In draft</small> : null}
              </button>
            ))}
          </div>
          <button type="button" className="link-btn" onClick={() => { setTarget(null); setQuery('') }}>Cancel</button>
        </div>
      ) : null}
    </section>
  )
}
