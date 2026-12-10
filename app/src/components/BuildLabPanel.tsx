import { useEffect, useMemo, useState } from 'react'
import {
  buildOpponentDummy,
  compareBuilds,
  DUMMY_PRESETS,
  type BuildCandidate,
  type DummyPresetId,
} from '../engine/compare'
import type { MatchPlan } from '../engine/types'
import {
  GameIcon,
  getChampionIconSrc,
  getItemIconSrc,
  getRuneIconSrc,
} from './GameIcon'
import type { UIChampion, UIItem, UIRune } from './MatchPlanCard'

interface BuildLabPanelProps {
  champions: UIChampion[]
  items: UIItem[]
  runes: UIRune[]
  activePlan: MatchPlan | null
  enemyLanerId?: string
}

type RuneTree = 'Precision' | 'Domination' | 'Sorcery' | 'Resolve'

const RUNE_TREES: RuneTree[] = ['Precision', 'Domination', 'Sorcery', 'Resolve']

interface LabSlotState {
  keystoneId: string
  primaryTree: RuneTree
  primaryIds: [string, string, string]
  secondaryId: string
  itemIds: [string, string, string]
}

interface LabPreset {
  id: string
  label: string
  championId: string
  level: number
  target: DummyPresetId
  buildA: LabSlotState
  buildB: LabSlotState
}

const LAB_PRESETS: LabPreset[] = [
  {
    id: 'jayce_tear',
    label: 'Jayce: Manamune vs Eclipse',
    championId: 'jayce',
    level: 13,
    target: 'bruiser',
    buildA: {
      keystoneId: 'conqueror',
      primaryTree: 'Precision',
      primaryIds: ['brutal', 'cut_down', 'legend_haste'],
      secondaryId: 'manaflow_band',
      itemIds: ['manamune', 'youmuus_ghostblade', 'seryldas_grudge'],
    },
    buildB: {
      keystoneId: 'electrocute',
      primaryTree: 'Domination',
      primaryIds: ['sudden_impact', 'chain_assault', 'eyeball_collector'],
      secondaryId: 'scorch',
      itemIds: ['eclipse', 'seryldas_grudge', 'youmuus_ghostblade'],
    },
  },
  {
    id: 'jax_spellblade',
    label: 'Jax: Dusk & Dawn vs Trinity vs Sunderer',
    championId: 'jax',
    level: 13,
    target: 'bruiser',
    buildA: {
      keystoneId: 'conqueror',
      primaryTree: 'Precision',
      primaryIds: ['brutal', 'last_stand', 'legend_alacrity'],
      secondaryId: 'second_wind',
      itemIds: ['dusk_and_dawn', 'nashors_tooth', 'riftmaker'],
    },
    buildB: {
      keystoneId: 'grasp_of_the_undying',
      primaryTree: 'Resolve',
      primaryIds: ['demolish', 'second_wind', 'overgrowth'],
      secondaryId: 'last_stand',
      itemIds: ['divine_sunderer', 'blade_of_the_ruined_king', 'hullbreaker'],
    },
  },
  {
    id: 'volibear_hybrid',
    label: 'Volibear: Dusk & Dawn vs Trinity',
    championId: 'volibear',
    level: 13,
    target: 'bruiser',
    buildA: {
      keystoneId: 'conqueror',
      primaryTree: 'Precision',
      primaryIds: ['brutal', 'last_stand', 'legend_alacrity'],
      secondaryId: 'overgrowth',
      itemIds: ['dusk_and_dawn', 'nashors_tooth', 'riftmaker'],
    },
    buildB: {
      keystoneId: 'grasp_of_the_undying',
      primaryTree: 'Resolve',
      primaryIds: ['demolish', 'second_wind', 'overgrowth'],
      secondaryId: 'last_stand',
      itemIds: ['trinity_force', 'blade_of_the_ruined_king', 'black_cleaver'],
    },
  },
  {
    id: 'camille_duel',
    label: 'Camille: Trinity vs Divine Sunderer',
    championId: 'camille',
    level: 13,
    target: 'tank',
    buildA: {
      keystoneId: 'grasp_of_the_undying',
      primaryTree: 'Resolve',
      primaryIds: ['demolish', 'second_wind', 'perseverance'],
      secondaryId: 'scorch',
      itemIds: ['trinity_force', 'hullbreaker', 'steraks_gage'],
    },
    buildB: {
      keystoneId: 'grasp_of_the_undying',
      primaryTree: 'Resolve',
      primaryIds: ['demolish', 'second_wind', 'perseverance'],
      secondaryId: 'last_stand',
      itemIds: ['divine_sunderer', 'hullbreaker', 'deaths_dance'],
    },
  },
]

const DUMMY_LABELS: Record<DummyPresetId | 'champion', string> = {
  practice_tool: 'Practice Tool Dummy (10,000 HP · 100 AR/MR)',
  squishy: 'Squishy Carry (1,950 HP · 75 AR · 45 MR)',
  bruiser: 'Bruiser Target (2,800 HP · 120 AR · 65 MR)',
  tank: 'Armor Tank (3,700 HP · 210 AR · 110 MR)',
  champion: 'Custom Enemy Champion',
}

function slotToCandidate(label: string, s: LabSlotState): BuildCandidate {
  return {
    label,
    keystoneId: s.keystoneId,
    primaryIds: s.primaryIds,
    secondaryId: s.secondaryId,
    itemIds: s.itemIds.filter(Boolean),
  }
}

function altToLabSlot(
  alt: NonNullable<MatchPlan['altBuild']>,
  runesById: Map<string, UIRune>,
): LabSlotState {
  const inferredTree = runesById.get(alt.primaryIds[0])?.tree
  const primaryTree = (RUNE_TREES.includes(inferredTree as RuneTree)
    ? inferredTree
    : 'Precision') as RuneTree
  return {
    keystoneId: alt.keystoneId,
    primaryTree,
    primaryIds: [...alt.primaryIds] as [string, string, string],
    secondaryId: alt.secondaryId,
    itemIds: [
      alt.itemIds[0] ?? 'trinity_force',
      alt.itemIds[1] ?? 'black_cleaver',
      alt.itemIds[2] ?? 'deaths_dance',
    ],
  }
}

export function BuildLabPanel({
  champions,
  items,
  runes,
  activePlan,
  enemyLanerId,
}: BuildLabPanelProps) {
  const initialPreset = LAB_PRESETS[0]
  const [championId, setChampionId] = useState(initialPreset.championId)
  const [level, setLevel] = useState(initialPreset.level)
  const [dummyMode, setDummyMode] = useState<DummyPresetId | 'champion'>(
    initialPreset.target,
  )
  const [enemyId, setEnemyId] = useState('garen')
  const [autoStackTear, setAutoStackTear] = useState(true)
  const [buildA, setBuildA] = useState<LabSlotState>(initialPreset.buildA)
  const [buildB, setBuildB] = useState<LabSlotState>(initialPreset.buildB)

  const sortedChampions = useMemo(
    () => [...champions].sort((a, b) => a.name.localeCompare(b.name)),
    [champions],
  )
  const completedItems = useMemo(
    () =>
      items
        .filter((i) => !i.uniqueGroups.includes('boots'))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [items],
  )
  const keystones = useMemo(
    () => runes.filter((r) => r.slot === 'keystone' && r.id !== 'none'),
    [runes],
  )
  const minorRunes = useMemo(
    () => runes.filter((r) => r.slot === 'minor'),
    [runes],
  )
  const runesById = useMemo(
    () => new Map(runes.map((r) => [r.id, r])),
    [runes],
  )
  const itemsById = useMemo(
    () => new Map(items.map((i) => [i.id, i])),
    [items],
  )
  const championsById = useMemo(
    () => new Map(champions.map((c) => [c.id, c])),
    [champions],
  )

  const target = useMemo(() => {
    if (dummyMode === 'champion') {
      const enemy = championsById.get(enemyId) ?? champions[0]
      return buildOpponentDummy(enemy, level)
    }
    return DUMMY_PRESETS[dummyMode]
  }, [dummyMode, enemyId, level, championsById, champions])

  const comparison = useMemo(() => {
    const data = {
      champions,
      items,
      runes,
      matchupsWr: { roles: {} },
    }
    return compareBuilds({
      championId,
      level,
      target,
      data,
      autoStackSlot1Manamune: autoStackTear,
      candidates: [
        slotToCandidate('Build A', buildA),
        slotToCandidate('Build B', buildB),
      ],
    })
  }, [champions, items, runes, championId, level, target, autoStackTear, buildA, buildB])

  const [rowA, rowB] = comparison
  const activeChamp = championsById.get(championId) ?? champions[0]

  function syncFromPlan(plan: MatchPlan) {
    setChampionId(plan.championId)
    setEnemyId(enemyLanerId ?? plan.enemyLanerId)
    setDummyMode('champion')
    setLevel(13)
    const core = plan.coreItems.map((i) => i.id)
    const buildASlot: LabSlotState = {
      keystoneId: plan.runePage.keystoneId,
      primaryTree: (RUNE_TREES.includes(plan.runePage.primaryTree as RuneTree)
        ? plan.runePage.primaryTree
        : 'Precision') as RuneTree,
      primaryIds: [...plan.runePage.primaryIds] as [string, string, string],
      secondaryId: plan.runePage.secondaryId,
      itemIds: [
        core[0] ?? 'trinity_force',
        core[1] ?? 'black_cleaver',
        core[2] ?? 'deaths_dance',
      ],
    }
    setBuildA(buildASlot)
    if (plan.altBuild) {
      setBuildB(altToLabSlot(plan.altBuild, runesById))
    } else {
      setBuildB({
        ...buildASlot,
        keystoneId:
          buildASlot.keystoneId === 'conqueror' ? 'grasp_of_the_undying' : 'conqueror',
      })
    }
  }

  useEffect(() => {
    if (!activePlan) return
    syncFromPlan(activePlan)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activePlan?.championId,
    activePlan?.enemyLanerId,
    activePlan?.gameState,
    activePlan?.coreItems,
    activePlan?.altBuild,
    enemyLanerId,
  ])

  function applyPreset(preset: LabPreset) {
    setChampionId(preset.championId)
    setLevel(preset.level)
    setDummyMode(preset.target)
    setBuildA(preset.buildA)
    setBuildB(preset.buildB)
  }

  function loadActiveMatchPlanIntoA() {
    if (!activePlan) return
    syncFromPlan(activePlan)
  }

  function handlePrimaryTreeChange(
    setState: React.Dispatch<React.SetStateAction<LabSlotState>>,
    nextTree: RuneTree,
  ) {
    const r1 = minorRunes.find((r) => r.tree === nextTree && r.row === 1)?.id ?? ''
    const r2 = minorRunes.find((r) => r.tree === nextTree && r.row === 2)?.id ?? ''
    const r3 = minorRunes.find((r) => r.tree === nextTree && r.row === 3)?.id ?? ''
    setState((prev) => {
      const currentSecTree = runesById.get(prev.secondaryId)?.tree
      const nextSec =
        currentSecTree && currentSecTree !== nextTree
          ? prev.secondaryId
          : minorRunes.find((r) => r.tree !== nextTree)?.id ?? prev.secondaryId
      return {
        ...prev,
        primaryTree: nextTree,
        primaryIds: [r1, r2, r3],
        secondaryId: nextSec,
      }
    })
  }

  function renderConfigurator(
    title: string,
    state: LabSlotState,
    setState: React.Dispatch<React.SetStateAction<LabSlotState>>,
    accentClass: string,
  ) {
    const ks = runesById.get(state.keystoneId)
    return (
      <div className={`lab-builder-card ${accentClass}`}>
        <div className="lab-builder-header">
          <h3 className="lab-builder-title">{title}</h3>
          <span className="step-meta">
            {state.itemIds
              .reduce((sum, id) => sum + (itemsById.get(id)?.cost ?? 0), 0)}
            g
          </span>
        </div>

        <label className="lab-field">
          <span className="lab-label">Keystone</span>
          <div className="lab-select-with-icon">
            <GameIcon
              src={getRuneIconSrc(state.keystoneId, ks?.icon)}
              fallbackSrc={ks?.icon}
              variant="rune"
              size="sm"
              label={ks?.name ?? state.keystoneId}
            />
            <select
              className="field-select"
              value={state.keystoneId}
              onChange={(e) =>
                setState((prev) => ({ ...prev, keystoneId: e.target.value }))
              }
            >
              {keystones.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.tree}
                </option>
              ))}
            </select>
          </div>
        </label>

        <label className="lab-field">
          <span className="lab-label">Primary Tree (Locks Rows 1–3)</span>
          <select
            className="field-select"
            value={state.primaryTree}
            onChange={(e) =>
              handlePrimaryTreeChange(setState, e.target.value as RuneTree)
            }
          >
            {RUNE_TREES.map((tree) => (
              <option key={tree} value={tree}>
                {tree}
              </option>
            ))}
          </select>
        </label>

        <div className="lab-minor-grid">
          {([0, 1, 2] as const).map((idx) => {
            const rId = state.primaryIds[idx]
            const rune = runesById.get(rId)
            return (
              <label key={idx} className="lab-field">
                <span className="lab-label">
                  {state.primaryTree} · Row {idx + 1}
                </span>
                <div className="lab-select-with-icon">
                  <GameIcon
                    src={getRuneIconSrc(rId, rune?.icon)}
                    fallbackSrc={rune?.icon}
                    variant="rune"
                    size="xs"
                    label={rune?.name ?? rId}
                  />
                  <select
                    className="field-select"
                    value={rId}
                    onChange={(e) => {
                      const next = [...state.primaryIds] as [
                        string,
                        string,
                        string,
                      ]
                      next[idx] = e.target.value
                      setState((prev) => ({ ...prev, primaryIds: next }))
                    }}
                  >
                    {minorRunes
                      .filter(
                        (r) =>
                          r.tree === state.primaryTree && r.row === idx + 1,
                      )
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
              </label>
            )
          })}

          <label className="lab-field">
            <span className="lab-label">Secondary (Other Tree)</span>
            <div className="lab-select-with-icon">
              <GameIcon
                src={getRuneIconSrc(
                  state.secondaryId,
                  runesById.get(state.secondaryId)?.icon,
                )}
                fallbackSrc={runesById.get(state.secondaryId)?.icon}
                variant="rune"
                size="xs"
                label={
                  runesById.get(state.secondaryId)?.name ?? state.secondaryId
                }
              />
              <select
                className="field-select"
                value={state.secondaryId}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, secondaryId: e.target.value }))
                }
              >
                {minorRunes
                  .filter((r) => r.tree !== state.primaryTree)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.tree} R{r.row})
                    </option>
                  ))}
              </select>
            </div>
          </label>
        </div>

        <div className="lab-items-stack">
          {([0, 1, 2] as const).map((slotIdx) => {
            const itemId = state.itemIds[slotIdx]
            const item = itemsById.get(itemId)
            return (
              <label key={slotIdx} className="lab-field">
                <span className="lab-label">Item Slot {slotIdx + 1}</span>
                <div className="lab-select-with-icon">
                  <GameIcon
                    src={getItemIconSrc(itemId, item?.icon)}
                    fallbackSrc={item?.icon}
                    variant="item"
                    size="sm"
                    label={item?.name ?? itemId}
                  />
                  <select
                    className="field-select"
                    value={itemId}
                    onChange={(e) => {
                      const next = [...state.itemIds] as [string, string, string]
                      next[slotIdx] = e.target.value
                      setState((prev) => ({ ...prev, itemIds: next }))
                    }}
                  >
                    {completedItems.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.cost}g)
                      </option>
                    ))}
                  </select>
                </div>
              </label>
            )
          })}
        </div>
      </div>
    )
  }

  const metrics = [
    {
      label: '2s Short Trade',
      a: Math.round(rowA.short2s.damage),
      b: Math.round(rowB.short2s.damage),
      unit: ' dmg',
    },
    {
      label: '5s Skirmish Damage',
      a: Math.round(rowA.skirmish5s.damage),
      b: Math.round(rowB.skirmish5s.damage),
      unit: ' dmg',
    },
    {
      label: '10s Extended Fight',
      a: Math.round(rowA.extended10s.damage),
      b: Math.round(rowB.extended10s.damage),
      unit: ' dmg',
    },
    {
      label: '5s Efficiency (per 1k gold)',
      a: Math.round(rowA.damagePer1000g5s),
      b: Math.round(rowB.damagePer1000g5s),
      unit: ' dmg',
    },
    {
      label: '5s Healing + Shields',
      a: Math.round(rowA.skirmish5s.healing),
      b: Math.round(rowB.skirmish5s.healing),
      unit: ' HP',
    },
    {
      label: 'Sustained EHP',
      a: Math.round(rowA.weightedEHP),
      b: Math.round(rowB.weightedEHP),
      unit: '',
    },
  ]

  return (
    <div className="lab-stack">
      <section className="step-card" aria-labelledby="lab-setup-title">
        <div className="step-header">
          <div className="step-heading">
            <span className="step-badge">Lab</span>
            <h2 id="lab-setup-title" className="step-title">
              Build &amp; Rune Comparator
            </h2>
          </div>
          {activePlan ? (
            <button
              type="button"
              className="pill-btn is-active-cyan"
              onClick={loadActiveMatchPlanIntoA}
            >
              Load Current Match Plan → Build A
            </button>
          ) : null}
        </div>

        <div className="chip-group">
          <span className="chip-label">Quick Benchmarks</span>
          {LAB_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`pill-btn${
                championId === preset.championId ? ' is-active-gold' : ''
              }`}
              onClick={() => applyPreset(preset)}
            >
              <GameIcon
                src={getChampionIconSrc(preset.championId)}
                fallbackSrc={championsById.get(preset.championId)?.avatar}
                variant="champion"
                size="xs"
                label={preset.label}
              />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        <div className="lab-controls-grid">
          <label className="lab-field">
            <span className="lab-label">Champion</span>
            <div className="lab-select-with-icon">
              <GameIcon
                src={getChampionIconSrc(activeChamp.id)}
                fallbackSrc={activeChamp.avatar}
                variant="champion"
                size="sm"
                label={activeChamp.name}
              />
              <select
                className="field-select"
                value={championId}
                onChange={(e) => setChampionId(e.target.value)}
              >
                {sortedChampions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.subclass}
                  </option>
                ))}
              </select>
            </div>
          </label>

          <label className="lab-field">
            <span className="lab-label">Level ({level})</span>
            <div className="lab-level-row">
              {[7, 10, 13, 15].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  className={`pill-btn lab-lv-btn${
                    level === lv ? ' is-active-gold' : ''
                  }`}
                  onClick={() => setLevel(lv)}
                >
                  L{lv}
                </button>
              ))}
              <input
                type="range"
                min={1}
                max={15}
                value={level}
                aria-label="Champion level"
                onChange={(e) => setLevel(Number(e.target.value))}
                className="lab-range"
              />
            </div>
          </label>

          <label className="lab-field">
            <span className="lab-label">Target Dummy</span>
            <select
              className="field-select"
              value={dummyMode}
              onChange={(e) =>
                setDummyMode(e.target.value as DummyPresetId | 'champion')
              }
            >
              {(Object.keys(DUMMY_LABELS) as (DummyPresetId | 'champion')[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {DUMMY_LABELS[key]}
                  </option>
                ),
              )}
            </select>
          </label>

          {dummyMode === 'champion' ? (
            <label className="lab-field">
              <span className="lab-label">Enemy Champion</span>
              <select
                className="field-select"
                value={enemyId}
                onChange={(e) => setEnemyId(e.target.value)}
              >
                {sortedChampions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.subclass}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <label className="lab-toggle-row">
          <input
            type="checkbox"
            checked={autoStackTear}
            onChange={(e) => setAutoStackTear(e.target.checked)}
          />
          <span>
            Auto-upgrade Slot 1 <strong>Manamune → Muramana</strong> at Level 10+
          </span>
        </label>
      </section>

      <div className="lab-builders-grid">
        {renderConfigurator('Build A', buildA, setBuildA, 'is-build-a')}
        {renderConfigurator('Build B', buildB, setBuildB, 'is-build-b')}
      </div>

      <section className="step-card plan-card" aria-labelledby="lab-results-title">
        <div className="step-header">
          <div className="step-heading">
            <span className="step-badge">Result</span>
            <h2 id="lab-results-title" className="step-title">
              Head-to-Head Combat Math ({activeChamp.name} L{level})
            </h2>
          </div>
          <span className="step-meta">
            {Math.round(target.maxHP)} HP · {Math.round(target.armor)} AR ·{' '}
            {Math.round(target.mr)} MR
          </span>
        </div>

        <div className="lab-summary-strip">
          {[rowA, rowB].map((row, idx) => (
            <div key={row.label} className="lab-summary-box">
              <div className="lab-summary-top">
                <strong className={idx === 0 ? 'lab-tag-a' : 'lab-tag-b'}>
                  {row.label}
                </strong>
                <span className="step-meta">
                  {row.goldCost}g ·{' '}
                  {row.legal ? 'Legal Build' : 'Shop Conflict!'}
                </span>
              </div>
              <div className="lab-icons-line">
                <GameIcon
                  src={getRuneIconSrc(
                    row.keystoneId,
                    runesById.get(row.keystoneId)?.icon,
                  )}
                  fallbackSrc={runesById.get(row.keystoneId)?.icon}
                  variant="rune"
                  size="sm"
                  label={row.keystoneId}
                />
                {row.itemIds.map((id, i) => (
                  <GameIcon
                    key={`${id}-${i}`}
                    src={getItemIconSrc(id, itemsById.get(id)?.icon)}
                    fallbackSrc={itemsById.get(id)?.icon}
                    variant="item"
                    size="sm"
                    label={row.itemNames[i] ?? id}
                  />
                ))}
              </div>
              <div className="lab-breakdown-line">
                <span>5s Autos: {Math.round(row.skirmish5s.autos)}</span>
                <span>Abilities: {Math.round(row.skirmish5s.abilities)}</span>
                <span>Procs: {Math.round(row.skirmish5s.itemProcs)}</span>
                <span>Runes: {Math.round(row.skirmish5s.keystone)}</span>
              </div>
              {row.aweAD > 0 ? (
                <div className="step-meta">
                  Max Mana: {Math.round(row.maxMana)} · Awe: +
                  {Math.round(row.aweAD)} AD
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="lab-metrics-list">
          {metrics.map((m) => {
            const diff = m.a - m.b
            const winner = diff > 0 ? 'A' : diff < 0 ? 'B' : 'Tie'
            return (
              <div key={m.label} className="lab-metric-row">
                <span className="lab-metric-name">{m.label}</span>
                <span
                  className={`lab-metric-val${
                    winner === 'A' ? ' is-winner' : ''
                  }`}
                >
                  {m.a}
                  {m.unit}
                </span>
                <span className="lab-metric-diff">
                  {diff === 0
                    ? 'Even'
                    : `${winner} +${Math.abs(diff)}${m.unit}`}
                </span>
                <span
                  className={`lab-metric-val${
                    winner === 'B' ? ' is-winner' : ''
                  }`}
                >
                  {m.b}
                  {m.unit}
                </span>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
