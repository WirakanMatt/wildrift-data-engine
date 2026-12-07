import type { Champion, Item, MatchPlan, Rune, ThreatFlags } from '../engine/types'

export interface UIItem extends Item {
  englishDescription?: string
}

interface MatchPlanCardProps {
  plan: MatchPlan
  champion: Champion
  enemy: Champion
  runesById: Map<string, Rune>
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

export function MatchPlanCard({
  plan,
  champion,
  enemy,
  runesById,
  itemsById,
  threats,
}: MatchPlanCardProps) {
  const keystone = runesById.get(plan.runePage.keystoneId)
  const bootItem = itemsById.get(plan.boots.id)
  const bootReason =
    bootItem?.englishDescription ??
    (plan.gameState === 'behind'
      ? 'Defensive Tier 2 boots to stabilize lane trades.'
      : 'Tier 2 boots to press lane tempo.')

  return (
    <section className="step-card plan-card" aria-labelledby="step-4-title">
      <div className="step-header">
        <div className="step-heading">
          <span className="step-badge">Step 4</span>
          <h2 id="step-4-title" className="step-title">
            Canonical Match Plan
          </h2>
        </div>
        <span className="step-meta">Live Engine Output</span>
      </div>

      <div className="matchup-banner">
        <div className="matchup-title">
          <span>{champion.name}</span>
          <span className="matchup-vs">vs</span>
          <span>{enemy.name}</span>
        </div>
        <span className="state-tag">
          {plan.gameState === 'behind' ? 'Behind' : 'Even / Ahead'}
        </span>
      </div>

      {/* Full Rune Page */}
      <div className="plan-section">
        <h3 className="plan-section-title">Full Rune Page</h3>
        <div className="rune-layout">
          <div className="keystone-box">
            <span className="keystone-label">Keystone</span>
            <span className="keystone-name">
              {keystone?.name ?? plan.runePage.keystoneId}
            </span>
            <span className="keystone-tree">
              {keystone?.tree ?? plan.runePage.primaryTree} Keystone
            </span>
          </div>

          <div className="rune-trees">
            <div className="rune-tree-block">
              <div className="tree-header">
                <span>Primary · {plan.runePage.primaryTree}</span>
                <span>3 Rows</span>
              </div>
              <div className="rune-rows">
                {plan.runePage.primaryIds.map((runeId, index) => (
                  <span key={runeId} className="rune-pill">
                    R{index + 1}: {runesById.get(runeId)?.name ?? runeId}
                  </span>
                ))}
              </div>
            </div>

            <div className="rune-tree-block">
              <div className="tree-header">
                <span>Secondary · {plan.runePage.secondaryTree}</span>
                <span>1 Rune</span>
              </div>
              <div className="rune-rows">
                <span className="rune-pill">
                  {runesById.get(plan.runePage.secondaryId)?.name ??
                    plan.runePage.secondaryId}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Early Lane Plan */}
      <div className="plan-section">
        <h3 className="plan-section-title">Early Lane Plan</h3>
        <div className="early-grid">
          <div className="early-card">
            <span className="early-step-label">
              Starter ({plan.starterItem.cost}g)
            </span>
            <span className="early-item-name">{plan.starterItem.name}</span>
            <p className="early-reason">{plan.starterItem.reason}</p>
          </div>

          <div className="early-card">
            <span className="early-step-label">
              First Recall ({plan.firstBack.cost}g)
            </span>
            <span className="early-item-name">{plan.firstBack.name}</span>
            <p className="early-reason">{plan.firstBack.reason}</p>
          </div>

          <div className="early-card">
            <span className="early-step-label">
              Boots{bootItem?.cost ? ` (${bootItem.cost}g)` : ''}
            </span>
            <span className="early-item-name">{plan.boots.name}</span>
            <p className="early-reason">{bootReason}</p>
          </div>
        </div>
      </div>

      {/* Core Build (Slots 1–3, Locked) */}
      <div className="plan-section">
        <h3 className="plan-section-title">Core Build · Slots 1–3 (Locked)</h3>
        <div className="core-grid">
          {plan.coreItems.map((core, index) => {
            const detail = itemsById.get(core.id)
            return (
              <div key={core.id} className="item-card">
                <div className="item-top">
                  <span className="slot-number">{index + 1}</span>
                  {detail?.cost ? (
                    <span className="item-cost">{detail.cost}g</span>
                  ) : null}
                </div>
                <span className="item-name">{core.name}</span>
              </div>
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
            return (
              <div
                key={flex.id}
                className={`item-card${highlighted ? ' is-threat-driven' : ''}`}
              >
                <div className="item-top">
                  <span className="slot-number">{index + 4}</span>
                  {detail?.cost ? (
                    <span className="item-cost">{detail.cost}g</span>
                  ) : null}
                </div>
                <span className="item-name">{flex.name}</span>
                <span
                  className={`trigger-pill${highlighted ? ' is-highlighted' : ''}`}
                >
                  {flex.trigger}
                </span>
              </div>
            )
          })}
        </div>
      </div>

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
    </section>
  )
}
