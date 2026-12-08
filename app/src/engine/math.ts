import config from '../../public/data/overrides.json'
import type { Champion, Item, RunePage, TargetDummy } from './types'

const { rules } = config
const critModifier: Record<string, number> = { jhin: 0.8, senna: 0.9, yasuo: 0.9, yone: 0.9 }
const critChanceMult: Record<string, number> = { yasuo: 2, yone: 2 }
const apOnly = new Set(['rumble', 'gwen', 'mordekaiser', 'kennen', 'vladimir', 'singed', 'teemo'])
export const usesAP = (c: Champion) => apOnly.has(c.id) || ['akali', 'kayle', 'gragas', 'sylas'].includes(c.id) || c.archetype.startsWith('AP')
export const isEngageMage = (c: Champion) => ['kennen', 'rumble', 'swain', 'vladimir'].includes(c.id) ||
  (c.id === 'malphite' && usesAP(c))

export function canBuy(c: Champion, owned: Item[], next: Item) {
  if (c.id === 'urgot' && ((next.stats.attackSpeedPct ?? 0) > 0 || next.uniqueGroups.includes('spellblade') ||
      next.passives?.some(p => p.type.startsWith('onHit')))) return false
  if (isEngageMage(c) && (next.id === 'nashors_tooth' || next.uniqueGroups.includes('spellblade'))) return false
  if (apOnly.has(c.id) && (next.stats.ad ?? 0) > 0) return false
  if (!c.isRanged && next.id === 'runaans_hurricane') return false
  return !owned.some(i => i.id === next.id || i.uniqueGroups.some(group => next.uniqueGroups.includes(group)))
}

type Pen = Partial<Record<'flatReduction' | 'percentReduction' | 'percentPen' | 'flatPen', number>>
export function effectiveResist(resist: number, pen: Pen = {}) {
  for (const step of rules.penetrationOrder) {
    switch (step) {
      case 'flatReduction': resist -= pen.flatReduction ?? 0; break
      case 'percentReduction': if (resist > 0) resist *= 1 - (pen.percentReduction ?? 0); break
      case 'percentPen': if (resist > 0) resist *= 1 - Math.min(1, pen.percentPen ?? 0); break
      case 'flatPen': if (resist > 0) resist = Math.max(0, resist - (pen.flatPen ?? 0)); break
    }
  }
  return resist
}
const mitigation = (r: number) => r >= 0 ? 100 / (100 + r) : 2 - 100 / (100 - r)
const clampLevel = (n: number) => Math.max(1, Math.min(rules.maxLevel, Math.floor(n)))
export function growth(c: Champion, level: number) {
  const count = clampLevel(level)
  return c.growthCurve?.slice(0, count).reduce((sum, v) => sum + v / 10000, 0) ?? count - 1
}
export function statAt(c: Champion, level: number, key: 'hp' | 'armor' | 'ad' | 'mr') {
  return c.stats[key].base + growth(c, level) * c.stats[key].perLevel
}

export function evaluateCombat(c: Champion, requestedLevel: number, items: Item[], page: Pick<RunePage, 'keystoneId'>, target: TargetDummy) {
  const level = clampLevel(requestedLevel)
  const progress = (level - 1) / (rules.maxLevel - 1)
  const stat = (key: string) => items.reduce((sum, i) => sum + (i.stats[key] ?? 0), 0)
  const hp = statAt(c, level, 'hp') + stat('hp')
  const baseAD = statAt(c, level, 'ad')
  const speed = c.stats.attackSpeed
  const attacksPerSec = Math.min(rules.maxAttackSpeed, speed.base + speed.ratio *
    (speed.baseBonusPct + speed.perLevelPct * growth(c, level) + stat('attackSpeedPct')) / 100)
  const key = page.keystoneId
  const armor = statAt(c, level, 'armor') + stat('armor')
  const mr = statAt(c, level, 'mr') + stat('mr')
  const iceActive = key === 'ice_overlord' && c.hardCC !== false && c.id !== 'dr_mundo'
  const iceArmor = iceActive ? 35 + 0.75 * stat('armor') : 0
  const iceMR = iceActive ? 35 + 0.75 * stat('mr') : 0
  const incoming = (uptime: number) => target.physicalShare * mitigation(armor + uptime * iceArmor) +
    (1 - target.physicalShare) * mitigation(mr + uptime * iceMR)
  const physical = mitigation(effectiveResist(target.armor, { flatPen: stat('flatArmorPen'),
    percentPen: stat('percentArmorPen'), percentReduction: stat('percentArmorReduction') }))
  const magic = mitigation(effectiveResist(target.mr, { flatPen: stat('flatMagicPen'),
    percentPen: stat('percentMagicPen'), percentReduction: stat('percentMagicReduction') }))
  const passives = items.flatMap(i => i.passives ?? [])
  const bonusHP = stat('hp')
  const aweAD = items.reduce((sum, i) => sum + ((i.id === 'manamune' || i.id === 'muramana') ? (i.stats.mana ?? 0) * 0.025 : 0), 0)
  const extraADFromHP = passives.reduce((sum, p) => sum + (p.type === 'bonusHpToAd' ? bonusHP * (p.pct ?? 0) : 0), 0)
  const extraAPFromHP = passives.reduce((sum, p) => sum + (p.type === 'bonusHpToAp' ? bonusHP * (p.pct ?? 0) : 0), 0)
  const apMult = 1 + passives.reduce((sum, p) => sum + (p.type === 'apMultiplier' ? (p.pct ?? 0) : 0), 0)
  const critical = (rules.baseCritMultiplier + (passives.find(p => p.type === 'critDamage')?.bonusMultiplier ?? 0))
    * (critModifier[c.id] ?? 1)
  const critChance = Math.min(1, stat('critChance') * (critChanceMult[c.id] ?? 1))
  const spells = (c.abilities ?? []).filter(a => a.base?.some(n => n > 0) || Object.keys(a.scaling ?? {}).length)
  const adaptive = usesAP(c) ? magic : physical
  const phaseRushEhpMult = key === 'phase_rush' ? (c.isRanged || c.id === 'singed' ? 1.12 : 1.03) : 1
  const window = (seconds: number) => {
    // Opening casts share animation time with attacks. Multi-hit spells contribute
    // to combo cadence without granting a full stack per damage tick.
    const opening = spells.slice(0, Math.min(spells.length, Math.ceil(seconds)))
    const cadence = opening.reduce((n, a) => n + 1 + 0.15 * Math.min(3, (a.hits ?? 1) - 1), 0)
    const ramp = Math.min(0.9, Math.max(0.45, (seconds * attacksPerSec + cadence) / 12))
    const stacks = key === 'conqueror' ? 6 * ramp : 0
    const ad = stat('ad') + aweAD + extraADFromHP + (usesAP(c) ? 0 : stacks * (3 + 2 * progress))
    const ap = (stat('ap') + extraAPFromHP + (usesAP(c) ? stacks * (5 + 3 * progress) : 0)) * apMult
    const tempo = key === 'lethal_tempo' ? Math.min(6, seconds * attacksPerSec / 2) : 0
    const rate = Math.min(rules.maxAttackSpeed, attacksPerSec + tempo * speed.ratio * (c.isRanged ? 0.048 : 0.06))
    const autos = Math.max(1, rate * (seconds - 0.25 * opening.length))
    let damage = autos * (baseAD + ad) * (1 + critChance * (critical - 1)) * physical
    let casts = 0
    const phaseRushActive = key === 'phase_rush' && opening.length + autos >= 3
    for (const a of opening) {
      const slot = a.id.slice(c.id.length + 1).split('_')[0]
      const schedule = slot === 'r' ? [5, 9, 13] : c.skillSchedule?.[slot]
      const rank = schedule ? schedule.filter(n => n <= level).length - 1 : Math.floor((level - 1) / 3)
      if (rank < 0) continue
      const atRank = (values?: number[]) => values?.[Math.max(0, Math.min(values.length - 1, rank))]
      const s = a.scaling ?? {}
      const raw = (atRank(a.base) ?? 0) + ap * (s.ap ?? 0) + ad * (s.bonusAD ?? 0) +
        (baseAD + ad) * (s.totalAD ?? 0) + target.maxHP * (s.targetMaxHP ?? 0) +
        bonusHP * (s.bonusHP ?? 0) + stat('armor') * (s.bonusArmor ?? 0) + stat('mr') * (s.bonusMR ?? 0)
      const haste = stat('abilityHaste') + (phaseRushActive && slot !== 'r' ? 10 : 0)
      const cdMult = phaseRushActive && slot !== 'r' ? 0.85 : 1
      const uses = 1 + Math.floor((seconds - 1) * (1 + haste / 100) / Math.max(1, (atRank(a.cooldown) ?? 12) * cdMult))
      damage += raw * uses * (a.damageType === 'true' ? 1 : a.damageType === 'magic' ? magic : physical)
      casts += uses
    }
    const procs = Math.min(casts, autos, Math.ceil(seconds / 2))
    let healing = 0
    for (const p of passives) {
      const hit = baseAD * (p.baseAdMult ?? 0) + ap * (p.apRatio ?? 0) + (p.flat ?? 0)
      const hpPct = (c.isRanged ? p.rangedPct : p.meleePct) ?? 0
      if (p.type === 'spellbladeAp') {
        damage += procs * hit * ((p.apRatio ?? 0) > 0 ? magic : physical)
        if (p.healBonusHpPct || p.healApRatio)
          healing += procs * (bonusHP * (p.healBonusHpPct ?? 0) + ap * (p.healApRatio ?? 0))
      }
      if (p.type === 'spellbladeMaxHp') damage += procs * target.maxHP * hpPct * physical
      if (p.type === 'onHitMagic') damage += autos * hit * magic
      if (p.type === 'onHitTargetCurrentHpPhysical') damage += autos * hpPct * target.maxHP * 0.5 * physical
      if (p.type === 'burnDot') damage += seconds * target.maxHP * (p.targetMaxHpPerSec ?? 0) * magic
      if (p.type === 'targetMaxHpPhysicalProc' && casts + autos >= 2) {
        const procsProc = 1 + Math.floor(Math.max(0, seconds - 1) / 6)
        damage += procsProc * target.maxHP * (p.pct ?? 0) * physical
        healing += procsProc * (c.isRanged ? 80 : 140)
      }
      if (p.type === 'activeBurst') {
        const raw = (p.flat ?? 0) + baseAD * (p.baseAdMult ?? 0) + (baseAD + ad) * (p.totalAdMult ?? 0)
        damage += raw * (p.damageType === 'magic' ? magic : p.damageType === 'true' ? 1 : physical)
      }
      if (p.type === 'guaranteedFirstAutoCrit')
        damage += (baseAD + ad) * (critical - 1) * (1 - critChance) * physical
      if (p.type === 'immolateAura')
        damage += seconds * ((p.baseDpsMin ?? 20) + bonusHP * (p.bonusHpDpsRatio ?? 0)) * magic
      if (p.type === 'drainAura') {
        const tick = Math.floor(seconds / Math.max(1, p.intervalSec ?? 4)) * bonusHP * (p.bonusHpRatio ?? 0) * magic
        damage += tick
        healing += tick * (p.healMult ?? 0)
      }
    }
    const damageAmp = passives.reduce((sum, p) => sum + (p.type === 'damageAmp' ? (p.pct ?? 0) : 0), 0)
    if (damageAmp > 0) damage *= 1 + Math.min(0.15, damageAmp * Math.min(1, seconds / 5))
    switch (key) {
      case 'electrocute': if (casts + autos >= 3) damage += adaptive * (60 + 150 * progress + 0.1 * ad + 0.05 * ap); break
      case 'arcane_comet': if (casts) damage += adaptive * (15 + 85 * progress + 0.1 * ad + 0.05 * ap); break
      case 'first_strike': damage *= 1 + 0.07 * Math.min(1, 3 / seconds); break
      case 'empowerment': if (autos >= 3) damage = damage * (1 + 0.08 * (1 - 3 / autos)) + adaptive * (40 + 125 * progress); break
      case 'lethal_tempo': damage += Math.max(0, autos - 6) * (c.isRanged ? 6 + 14 * progress : 9 + 21 * progress) * adaptive; break
      case 'fleet_footwork': healing += 15 + 95 * progress + 0.15 * ad + 0.1 * ap; break
      case 'grasp_of_the_undying': {
        const triggers = Math.floor(seconds / 3) * (c.isRanged ? 0.4 : 1)
        damage += triggers * hp * 0.03 * magic
        healing += triggers * hp * 0.013
        break
      }
      case 'ice_overlord': if (iceActive) damage += (15 + 85 * progress + bonusHP * 0.05) * magic; break
      case 'conqueror': healing += damage * (c.isRanged ? 0.05 : 0.09) * ramp; break
      // Guardian requires a nearby ally. Solo lane windows assume no ally.
    }
    return { damage, healing: healing + damage * stat('vamp'), conquerorUptime: stacks / 6 }
  }
  return { shortTrade2s: window(2), skirmish5s: window(5), extended10s: window(10),
    hpAfterEnemyBurst: hp - target.incomingBurst * incoming(1), weightedEHP: (hp / incoming(0.18)) * phaseRushEhpMult }
}
