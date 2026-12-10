import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { UIChampion, UIItem, UIRune } from './MatchPlanCard'

interface HoverTooltipProps {
  content: ReactNode
  children: ReactNode
  className?: string
}

const STAT_LABELS: [key: string, label: string, pct?: boolean][] = [
  ['ad', 'AD'],
  ['ap', 'AP'],
  ['hp', 'HP'],
  ['armor', 'Armor'],
  ['mr', 'MR'],
  ['abilityHaste', 'Haste'],
  ['attackSpeedPct', 'AS', true],
  ['critChance', 'Crit', true],
  ['flatArmorPen', 'Flat Armor Pen'],
  ['percentArmorPen', 'Armor Pen', true],
  ['flatMagicPen', 'Flat Magic Pen'],
  ['percentMagicPen', 'Magic Pen', true],
  ['omnivamp', 'Omnivamp', true],
  ['lifeSteal', 'Lifesteal', true],
  ['mana', 'Mana'],
  ['moveSpeedPct', 'MS', true],
]

function formatStatValue(val: number, pct?: boolean): string {
  if (!pct) return `${Math.round(val)}`
  const normalized = val <= 1 ? val * 100 : val
  return `${Math.round(normalized)}%`
}

function formatRange(vals?: number[], suffix = ''): string | null {
  if (!vals?.length) return null
  const rounded = vals.map((v) => Math.round(v * 10) / 10)
  const first = rounded[0]
  const last = rounded[rounded.length - 1]
  return first === last ? `${first}${suffix}` : `${first}–${last}${suffix}`
}

function formatScaling(
  scaling?: Record<string, number | undefined>,
  scalingByRank?: Record<string, number[]>,
): string | null {
  const parts: string[] = []
  const labelMap: Record<string, string> = {
    totalAD: 'AD',
    bonusAD: 'bAD',
    ap: 'AP',
    maxHP: 'maxHP',
    bonusHP: 'bHP',
    armor: 'AR',
    mr: 'MR',
  }
  if (scaling) {
    for (const [k, v] of Object.entries(scaling)) {
      if (typeof v === 'number' && v > 0) {
        parts.push(`${Math.round(v * 100)}% ${labelMap[k] ?? k}`)
      }
    }
  }
  if (scalingByRank) {
    for (const [k, arr] of Object.entries(scalingByRank)) {
      const range = formatRange(arr.map((n) => n * 100), '%')
      if (range) parts.push(`${range} ${labelMap[k] ?? k}`)
    }
  }
  return parts.length ? parts.join(' + ') : null
}

export function ItemTooltipContent({ item }: { item: UIItem }) {
  const stats = STAT_LABELS.flatMap(([key, label, pct]) => {
    const val = item.stats[key]
    return typeof val === 'number' && val > 0 ? [`+${formatStatValue(val, pct)} ${label}`] : []
  })
  return (
    <div className="hover-bubble-body">
      <div className="hover-bubble-head">
        <strong className="hover-bubble-title">{item.name}</strong>
        <span className="hover-bubble-cost">{item.cost}g</span>
      </div>
      {stats.length ? (
        <div className="hover-bubble-stats">
          {stats.map((s) => (
            <span key={s} className="hover-stat-chip">
              {s}
            </span>
          ))}
        </div>
      ) : null}
      {item.englishDescription ? (
        <p className="hover-bubble-desc">{item.englishDescription}</p>
      ) : null}
    </div>
  )
}

export function RuneTooltipContent({ rune }: { rune: UIRune }) {
  const meta =
    rune.slot === 'keystone'
      ? `${rune.tree} · Keystone`
      : `${rune.tree} · Row ${rune.row ?? '?'}`
  return (
    <div className="hover-bubble-body">
      <div className="hover-bubble-head">
        <strong className="hover-bubble-title">{rune.name}</strong>
        <span className="hover-bubble-meta">{meta}</span>
      </div>
      {rune.description ? (
        <p className="hover-bubble-desc">{rune.description}</p>
      ) : null}
    </div>
  )
}

function sanitizeTooltipText(text?: string): string {
  if (!text) return ''
  return text
    .replace(/<\/?[a-z][^>]*>?/gi, '')
    .replace(/<\/[a-z]*$/i, '')
    .trim()
}

export function ChampionTooltipContent({ champion }: { champion: UIChampion }) {
  const abilities = champion.abilities ?? []
  const passiveText = sanitizeTooltipText(
    champion.passive?.scalingSummary ?? champion.passive?.description,
  )
  return (
    <div className="hover-bubble-body">
      <div className="hover-bubble-head">
        <strong className="hover-bubble-title">{champion.name}</strong>
        <span className="hover-bubble-meta">{champion.subclass}</span>
      </div>
      {champion.passive ? (
        <div className="hover-ability-row">
          <span className="hover-slot-tag">P</span>
          <div>
            <strong>{champion.passive.name}</strong>
            {passiveText ? <p className="hover-bubble-desc">{passiveText}</p> : null}
          </div>
        </div>
      ) : null}
      {abilities.length ? (
        <div className="hover-abilities-list">
          {abilities.map((ab) => {
            const slot = ab.id.split('_').pop()?.toUpperCase() ?? 'SP'
            const dmg = formatRange(ab.base)
            const cd = formatRange(ab.cooldown, 's')
            const ratio = formatScaling(ab.scaling, ab.scalingByRank)
            const summary = [
              dmg ? `${dmg} ${ab.damageType ?? ''}`.trim() : null,
              ratio ? `(+${ratio})` : null,
              cd ? `CD ${cd}` : null,
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <div key={ab.id} className="hover-ability-row">
                <span className="hover-slot-tag">{slot}</span>
                <div>
                  <strong>{ab.name ?? slot}</strong>
                  {summary ? <p className="hover-bubble-desc">{summary}</p> : null}
                </div>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function HoverTooltip({ content, children, className }: HoverTooltipProps) {
  const [open, setOpen] = useState(false)
  const [placement, setPlacement] = useState<'top' | 'bottom'>('top')
  const [align, setAlign] = useState<'center' | 'left' | 'right'>('center')
  const anchorRef = useRef<HTMLSpanElement>(null)
  const tooltipId = useId()

  useEffect(() => {
    if (!open || !anchorRef.current) return
    const rect = anchorRef.current.getBoundingClientRect()
    setPlacement(rect.top < 190 ? 'bottom' : 'top')
    if (rect.left < 120) setAlign('left')
    else if (window.innerWidth - rect.right < 120) setAlign('right')
    else setAlign('center')
  }, [open])

  useEffect(() => {
    if (!open) return
    function handleOutside(e: PointerEvent) {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutside)
    return () => document.removeEventListener('pointerdown', handleOutside)
  }, [open])

  return (
    <span
      ref={anchorRef}
      tabIndex={0}
      aria-describedby={open ? tooltipId : undefined}
      className={`hover-anchor${className ? ` ${className}` : ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a, select, input')) return
        setOpen((prev) => !prev)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
      }}
    >
      {children}
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={`hover-bubble is-${placement} is-align-${align}`}
        >
          {content}
        </span>
      ) : null}
    </span>
  )
}
