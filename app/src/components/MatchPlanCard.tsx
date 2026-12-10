import type { Champion, Item, MatchPlan, Rune, ThreatFlags } from '../engine/types'
import {
  GameIcon,
  getChampionIconSrc,
  getComponentIconSrc,
  getItemIconSrc,
  getRuneIconSrc,
} from './GameIcon'

import {
  ChampionTooltipContent,
  HoverTooltip,
  ItemTooltipContent,
  RuneTooltipContent,
} from './HoverTooltip'

export interface UIChampion extends Champion {
  avatar?: string
  passive?: { name: string; description?: string; scalingSummary?: string }
  abilities?: (NonNullable<Champion['abilities']>[number] & { name?: string })[]
}

export interface UIItem extends Item {
  englishDescription?: string
  icon?: string
}

export interface UIRune extends Rune {
  icon?: string
  description?: string
}

interface PlanTabProps {
  plan: MatchPlan
  runesById: Map<string, UIRune>
  itemsById: Map<string, UIItem>
  threats: ThreatFlags
}

const WHY_LABELS = ['Spike', 'Kit + Rune Synergy', 'Matchup Call'] as const

function isThreatDrivenTrigger(trigger: string, threats: ThreatFlags): boolean {
  return (
    (threats.heavyHealing && trigger === 'Reduce enemy healing') ||
    (threats.heavyShields && trigger === 'Reduce enemy shields') ||
    (threats.critCarries && trigger === 'Survive repeated critical strikes') ||
    (threats.heavyTanks && trigger === 'Fight high-health frontliners')
  )
}

export type PlanTabId = 'overview' | 'builds' | 'runes' | 'matchups' | 'lab'

export function BuildsTab({ plan, runesById, itemsById, threats }: PlanTabProps) {
  const keystone = runesById.get(plan.runePage.keystoneId)
  const bootItem = itemsById.get(plan.boots.id)
  const starterIconSrc = getComponentIconSrc(plan.starterItem.name)
  const firstBackCatalogItem = !getComponentIconSrc(plan.firstBack.name)
    ? Array.from(itemsById.values()).find((i) => i.name === plan.firstBack.name)
    : undefined
  const firstBackIconSrc =
    getComponentIconSrc(plan.firstBack.name) ??
    (firstBackCatalogItem
      ? getItemIconSrc(firstBackCatalogItem.id, firstBackCatalogItem.icon)
      : undefined)
  const bootReason =
    bootItem?.englishDescription ??
    (plan.gameState === 'behind'
      ? 'Defensive Tier 2 boots to stabilize lane trades.'
      : 'Tier 2 boots to press lane tempo.')

  void runesById; void keystone
  return (
    <section className="tab-panel plan-card" aria-label="Builds and components">
      {/* Early Lane Plan */}
      <div className="plan-section">
        <h3 className="plan-section-title">Early Lane Plan</h3>
        <div className="early-grid">
          <div className="early-card">
            <div className="early-item-row">
              <GameIcon
                src={starterIconSrc}
                variant="item"
                size="md"
                label={plan.starterItem.name}
              />
              <div className="early-item-meta">
                <span className="early-step-label">
                  Starter ({plan.starterItem.cost}g)
                </span>
                <span className="early-item-name">{plan.starterItem.name}</span>
              </div>
            </div>
            <p className="early-reason">{plan.starterItem.reason}</p>
          </div>

          <div className="early-card">
            <div className="early-item-row">
              <GameIcon
                src={firstBackIconSrc}
                fallbackSrc={firstBackCatalogItem?.icon}
                variant="item"
                size="md"
                label={plan.firstBack.name}
              />
              <div className="early-item-meta">
                <span className="early-step-label">
                  First Recall ({plan.firstBack.cost}g)
                </span>
                <span className="early-item-name">{plan.firstBack.name}</span>
              </div>
            </div>
            <p className="early-reason">{plan.firstBack.reason}</p>
          </div>

          <div className="early-card">
            <HoverTooltip
              className="hover-anchor-block"
              content={
                bootItem ? <ItemTooltipContent item={bootItem} /> : <span>{plan.boots.name}</span>
              }
            >
              <div className="early-item-row">
                <GameIcon
                  src={getItemIconSrc(plan.boots.id, bootItem?.icon)}
                  fallbackSrc={bootItem?.icon}
                  variant="item"
                  size="md"
                  label={plan.boots.name}
                />
                <div className="early-item-meta">
                  <span className="early-step-label">
                    Boots{bootItem?.cost ? ` (${bootItem.cost}g)` : ''}
                  </span>
                  <span className="early-item-name">{plan.boots.name}</span>
                </div>
              </div>
            </HoverTooltip>
            <p className="early-reason">{bootReason}</p>
            {plan.bootUpgrade ? (() => {
              const upgradeItem = itemsById.get(plan.bootUpgrade.id)
              return (
                <HoverTooltip
                  className="hover-anchor-block"
                  content={
                    upgradeItem ? (
                      <ItemTooltipContent item={upgradeItem} />
                    ) : (
                      <span>{plan.bootUpgrade.name}</span>
                    )
                  }
                >
                  <div className="boot-upgrade-row">
                    <GameIcon
                      src={getItemIconSrc(plan.bootUpgrade.id, upgradeItem?.icon)}
                      fallbackSrc={upgradeItem?.icon}
                      variant="item"
                      size="xs"
                      label={plan.bootUpgrade.name}
                    />
                    <span className="boot-upgrade-text">
                      <strong>Upgrade:</strong> {plan.bootUpgrade.name}
                      {plan.bootUpgrade.cost ? ` (${plan.bootUpgrade.cost}g)` : ''}
                    </span>
                  </div>
                </HoverTooltip>
              )
            })() : null}
          </div>
        </div>

        {plan.earlyRecalls?.length ? (
          <div className="early-recalls-strip" aria-label="Recall Buy Timing">
            {plan.earlyRecalls.map((recall) => (
              <div key={recall.back} className="early-recall-chip">
                <div className="early-recall-head">
                  <span className="early-step-label">Back {recall.back}</span>
                  <span className="item-cost">{recall.cost}g</span>
                </div>
                <strong className="early-item-name">{recall.name}</strong>
                <p className="early-reason">{recall.reason}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Core Build (Slots 1–3, Locked) */}
      <div className="plan-section">
        <h3 className="plan-section-title">Core Build · Slots 1–3 (Locked)</h3>
        <div className="core-grid">
          {plan.coreItems.map((core, index) => {
            const detail = itemsById.get(core.id)
            const order =
              plan.coreComponentOrder?.find((c) => c.itemId === core.id) ??
              plan.coreComponentOrder?.[index]
            const card = (
              <div className="item-card">
                <div className="item-top">
                  <span className="slot-number">{index + 1}</span>
                  {detail?.cost ? (
                    <span className="item-cost">{detail.cost}g</span>
                  ) : null}
                </div>
                <div className="item-identity">
                  <GameIcon
                    src={getItemIconSrc(core.id, detail?.icon)}
                    fallbackSrc={detail?.icon}
                    variant="item"
                    size="md"
                    label={core.name}
                  />
                  <span className="item-name">{core.name}</span>
                </div>
                {order?.steps.length ? (
                  <p className="component-steps">
                    {order.steps.map((s) => `${s.name} (${s.cost}g)`).join(' → ')}
                  </p>
                ) : null}
              </div>
            )
            return detail ? (
              <HoverTooltip
                key={core.id}
                className="hover-anchor-block"
                content={<ItemTooltipContent item={detail} />}
              >
                {card}
              </HoverTooltip>
            ) : (
              <div key={core.id}>{card}</div>
            )
          })}
        </div>
      </div>

      {/* Flex Slots (Slots 4–5, Reactive) */}
      <div className="plan-section">
        <h3 className="plan-section-title">
          Flex Slots · Slots 4–5 (Reactive)
        </h3>
        <div className="flex-grid">
          {plan.flexItems.map((flex, index) => {
            const detail = itemsById.get(flex.id)
            const highlighted = isThreatDrivenTrigger(flex.trigger, threats)
            const card = (
              <div
                className={`item-card${highlighted ? ' is-threat-driven' : ''}`}
              >
                <div className="item-top">
                  <span className="slot-number">{index + 4}</span>
                  {detail?.cost ? (
                    <span className="item-cost">{detail.cost}g</span>
                  ) : null}
                </div>
                <div className="item-identity">
                  <GameIcon
                    src={getItemIconSrc(flex.id, detail?.icon)}
                    fallbackSrc={detail?.icon}
                    variant="item"
                    size="md"
                    label={flex.name}
                  />
                  <span className="item-name">{flex.name}</span>
                </div>
                <span
                  className={`trigger-pill${highlighted ? ' is-highlighted' : ''}`}
                >
                  {flex.trigger}
                </span>
              </div>
            )
            return detail ? (
              <HoverTooltip
                key={flex.id}
                className="hover-anchor-block"
                content={<ItemTooltipContent item={detail} />}
              >
                {card}
              </HoverTooltip>
            ) : (
              <div key={flex.id}>{card}</div>
            )
          })}
        </div>
      </div>

    </section>
  )
}

export function RunesTab({ plan, runesById, itemsById, threats }: PlanTabProps) {
  const keystone = runesById.get(plan.runePage.keystoneId)
  const bootItem = itemsById.get(plan.boots.id)
  const starterIconSrc = getComponentIconSrc(plan.starterItem.name)
  const firstBackCatalogItem = !getComponentIconSrc(plan.firstBack.name)
    ? Array.from(itemsById.values()).find((i) => i.name === plan.firstBack.name)
    : undefined
  const firstBackIconSrc =
    getComponentIconSrc(plan.firstBack.name) ??
    (firstBackCatalogItem
      ? getItemIconSrc(firstBackCatalogItem.id, firstBackCatalogItem.icon)
      : undefined)
  const bootReason =
    bootItem?.englishDescription ??
    (plan.gameState === 'behind'
      ? 'Defensive Tier 2 boots to stabilize lane trades.'
      : 'Tier 2 boots to press lane tempo.')

  void bootReason; void starterIconSrc; void firstBackIconSrc; void firstBackCatalogItem; void bootItem; void itemsById; void threats
  return (
    <section className="tab-panel plan-card" aria-label="Runes">
      {/* Full Rune Page */}
      <div className="plan-section">
        <h3 className="plan-section-title">Full Rune Page</h3>
        <div className="rune-layout">
          <HoverTooltip
            className="hover-anchor-block"
            content={
              keystone ? (
                <RuneTooltipContent rune={keystone} />
              ) : (
                <span>{plan.runePage.keystoneId}</span>
              )
            }
          >
            <div className="keystone-box">
              <GameIcon
                src={getRuneIconSrc(plan.runePage.keystoneId, keystone?.icon)}
                fallbackSrc={keystone?.icon}
                variant="rune"
                size="lg"
                label={keystone?.name ?? plan.runePage.keystoneId}
              />
              <div className="keystone-copy">
                <span className="keystone-label">Keystone</span>
                <span className="keystone-name">
                  {keystone?.name ?? plan.runePage.keystoneId}
                </span>
                <span className="keystone-tree">
                  {keystone?.tree ?? plan.runePage.primaryTree} Keystone
                </span>
              </div>
            </div>
          </HoverTooltip>

          <div className="rune-trees">
            <div className="rune-tree-block">
              <div className="tree-header">
                <span>Primary · {plan.runePage.primaryTree}</span>
                <span>3 Rows</span>
              </div>
              <div className="rune-rows">
                {plan.runePage.primaryIds.map((runeId, index) => {
                  const rune = runesById.get(runeId)
                  const runeName = rune?.name ?? runeId
                  return (
                    <HoverTooltip
                      key={runeId}
                      content={
                        rune ? <RuneTooltipContent rune={rune} /> : <span>{runeName}</span>
                      }
                    >
                      <span className="rune-pill">
                        <GameIcon
                          src={getRuneIconSrc(runeId, rune?.icon)}
                          fallbackSrc={rune?.icon}
                          variant="rune"
                          size="xs"
                          label={runeName}
                        />
                        <span>
                          R{index + 1}: {runeName}
                        </span>
                      </span>
                    </HoverTooltip>
                  )
                })}
              </div>
            </div>

            <div className="rune-tree-block">
              <div className="tree-header">
                <span>Secondary · {plan.runePage.secondaryTree}</span>
                <span>1 Rune</span>
              </div>
              <div className="rune-rows">
                {(() => {
                  const secRune = runesById.get(plan.runePage.secondaryId)
                  const secName = secRune?.name ?? plan.runePage.secondaryId
                  return (
                    <HoverTooltip
                      content={
                        secRune ? (
                          <RuneTooltipContent rune={secRune} />
                        ) : (
                          <span>{secName}</span>
                        )
                      }
                    >
                      <span className="rune-pill">
                        <GameIcon
                          src={getRuneIconSrc(plan.runePage.secondaryId, secRune?.icon)}
                          fallbackSrc={secRune?.icon}
                          variant="rune"
                          size="xs"
                          label={secName}
                        />
                        <span>{secName}</span>
                      </span>
                    </HoverTooltip>
                  )
                })()}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="plan-section">
        <h3 className="plan-section-title">What each rune does</h3>
        <ul className="rune-desc-list">
          {[plan.runePage.keystoneId, ...plan.runePage.primaryIds, plan.runePage.secondaryId].map((id) => {
            const r = runesById.get(id)
            return (
              <li key={id} className="rune-desc-item">
                <strong>{r?.name ?? id}</strong>
                <span className="rune-desc-meta">
                  {r ? `${r.tree} · ${r.slot === 'keystone' ? 'Keystone' : 'Row ' + (r.row ?? '')}` : ''}
                </span>
                {r?.description ? <p>{r.description}</p> : null}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

export function WhyBullets({ plan }: { plan: MatchPlan }) {
  return (
    <>
      {/* 3 Short Why Bullets */}
      <div className="plan-section">
        <h3 className="plan-section-title">Why This Plan Works</h3>
        <ul className="why-list">
          {plan.whyBullets.map((bullet, index) => (
            <li key={WHY_LABELS[index]} className="why-item">
              <span className="why-label">{WHY_LABELS[index]}:</span>
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

const THREAT_LABELS: { key: keyof ThreatFlags; label: string }[] = [
  { key: 'heavyHealing', label: 'Heavy Healing' },
  { key: 'heavyShields', label: 'Heavy Shields' },
  { key: 'critCarries', label: 'Crit Carries' },
  { key: 'heavyTanks', label: 'Heavy Tanks' },
]

interface OverviewTabProps extends PlanTabProps {
  inferredReasons: Record<keyof ThreatFlags, string[]>
  overrides: Partial<Record<keyof ThreatFlags, boolean>>
  onToggleThreat: (key: keyof ThreatFlags) => void
  onJump: (tab: PlanTabId) => void
}

export function OverviewTab({
  plan, runesById, itemsById, threats, inferredReasons, overrides, onToggleThreat, onJump,
}: OverviewTabProps) {
  const keystone = runesById.get(plan.runePage.keystoneId)
  const nameOf = (id: string) => itemsById.get(id)?.name ?? id
  const runeIds = [...plan.runePage.primaryIds, plan.runePage.secondaryId]
  const bootItem = itemsById.get(plan.boots.id)
  return (
    <section className="tab-panel" aria-label="Overview">
      <div className="plan-section">
        <h3 className="plan-section-title">Threats</h3>
        <div className="threat-grid" role="group" aria-label="Enemy threats">
          {THREAT_LABELS.map(({ key, label }) => {
            const reasons = inferredReasons[key]
            const manual = overrides[key] !== undefined
            return (
              <button
                key={key}
                type="button"
                className={`threat-pill${threats[key] ? ' is-active' : ''}`}
                aria-pressed={threats[key]}
                onClick={() => onToggleThreat(key)}
              >
                <span>{label}</span>
                {manual ? <small className="threat-tag">Manual</small>
                  : reasons.length ? <small className="threat-tag">Auto · {reasons.slice(0, 2).join(', ')}</small> : null}
              </button>
            )
          })}
        </div>
      </div>

      <div className="overview-grid">
        <div className="summary-card">
          <h3 className="plan-section-title">Runes</h3>
          <div className="summary-icons">
            <GameIcon src={getRuneIconSrc(plan.runePage.keystoneId, keystone?.icon)} fallbackSrc={keystone?.icon}
              variant="rune" size="md" label={keystone?.name ?? plan.runePage.keystoneId} />
            <strong>{keystone?.name ?? plan.runePage.keystoneId}</strong>
          </div>
          <div className="summary-icons">
            {runeIds.map((id) => {
              const r = runesById.get(id)
              return (
                <HoverTooltip key={id} content={r ? <RuneTooltipContent rune={r} /> : <span>{id}</span>}>
                  <GameIcon src={getRuneIconSrc(id, r?.icon)} fallbackSrc={r?.icon} variant="rune" size="sm" label={r?.name ?? id} />
                </HoverTooltip>
              )
            })}
          </div>
          <button type="button" className="link-btn" onClick={() => onJump('runes')}>View full descriptions →</button>
        </div>

        <div className="summary-card">
          <h3 className="plan-section-title">Build Path</h3>
          <div className="summary-icons" aria-label="Build icons">
            <GameIcon src={getComponentIconSrc(plan.starterItem.name)} variant="item" size="xs" label={plan.starterItem.name} />
            <HoverTooltip content={bootItem ? <ItemTooltipContent item={bootItem} /> : <span>{plan.boots.name}</span>}>
              <GameIcon src={getItemIconSrc(plan.boots.id, bootItem?.icon)} fallbackSrc={bootItem?.icon}
                variant="item" size="xs" label={plan.boots.name} />
            </HoverTooltip>
            {plan.coreItems.map((c) => {
              const item = itemsById.get(c.id)
              return (
                <HoverTooltip key={c.id} content={item ? <ItemTooltipContent item={item} /> : <span>{c.name}</span>}>
                  <GameIcon src={getItemIconSrc(c.id, item?.icon)} fallbackSrc={item?.icon} variant="item" size="sm" label={nameOf(c.id)} />
                </HoverTooltip>
              )
            })}
            {plan.flexItems.map((f) => {
              const item = itemsById.get(f.id)
              return (
                <HoverTooltip key={f.id} content={item ? <ItemTooltipContent item={item} /> : <span>{f.name}</span>}>
                  <GameIcon src={getItemIconSrc(f.id, item?.icon)} fallbackSrc={item?.icon} variant="item" size="xs" label={nameOf(f.id)} />
                </HoverTooltip>
              )
            })}
          </div>
          <p className="summary-line"><span>Start</span> {plan.starterItem.name} → {plan.firstBack.name}</p>
          <p className="summary-line"><span>Boots</span> {plan.boots.name}</p>
          <p className="summary-line"><span>Core</span> {plan.coreItems.map((i) => nameOf(i.id)).join(' → ')}</p>
          <p className="summary-line"><span>Flex</span> {plan.flexItems.map((i) => nameOf(i.id)).join(', ')}</p>
          <button type="button" className="link-btn" onClick={() => onJump('builds')}>View component order →</button>
        </div>
      </div>

      <WhyBullets plan={plan} />
    </section>
  )
}
