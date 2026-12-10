import config from '../../public/data/overrides.json'
import type { Champion, Item, Role, RunePage, TargetDummy } from './types'

const { rules } = config
const critModifier: Record<string, number> = { jhin: 0.8, senna: 0.9, yasuo: 0.9, yone: 0.9 }
const critChanceMult: Record<string, number> = { yasuo: 2, yone: 2 }
const apOnly = new Set([
  'rumble', 'gwen', 'mordekaiser', 'kennen', 'vladimir', 'singed', 'teemo',
  'evelynn', 'lillia', 'fiddlesticks', 'nidalee',
  'heimerdinger', 'kassadin', 'katarina', 'zyra',
  'janna', 'lulu', 'milio', 'nami', 'sona', 'soraka', 'yuumi', 'zilean',
])
export const usesAP = (c: Champion) => apOnly.has(c.id) ||
  ['akali', 'kayle', 'gragas', 'sylas', 'diana', 'ekko', 'fizz', 'galio'].includes(c.id) ||
  c.archetype.startsWith('AP')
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
export function statAt(c: Champion, level: number, key: 'hp' | 'mana' | 'armor' | 'ad' | 'mr') {
  const entry = c.stats[key]
  if (!entry) return 0
  return entry.base + growth(c, level) * entry.perLevel
}

export interface CombatContext {
  role?: Role
  behind?: boolean
  enemyIsRanged?: boolean
  graspStacks?: number
  heartsteelStacks?: number
  iceOverlordAvailability?: number
}

export function evaluateCombat(
  c: Champion,
  requestedLevel: number,
  items: Item[],
  page: Pick<RunePage, 'keystoneId'> & Partial<Pick<RunePage, 'primaryIds' | 'secondaryId'>>,
  target: TargetDummy,
  context: CombatContext = {},
) {
  const level = clampLevel(requestedLevel)
  const progress = (level - 1) / (rules.maxLevel - 1)
  const stat = (key: string) => items.reduce((sum, i) => sum + (i.stats[key] ?? 0), 0)
  // Utility tags describe non-numeric effects and do not contribute combat stats.
  const passives = items.flatMap(i => i.passives ?? []).filter(p => p.type !== 'utilityTag')
  const minorRunes = new Set([...(page.primaryIds ?? []), ...(page.secondaryId ? [page.secondaryId] : [])])
  const hasRune = (id: string) => minorRunes.has(id)

  const graspHP = page.keystoneId === 'grasp_of_the_undying'
    ? (context.graspStacks ?? 0) * 8 * (c.isRanged ? 0.4 : 1)
    : 0
  const heartsteelHP = items.some(i => i.id === 'heartsteel') ? (context.heartsteelStacks ?? 0) : 0
  const manaPreview = statAt(c, level, 'mana') + stat('mana') + (hasRune('manaflow_band') ? Math.min(300, 120 + 180 * progress) : 0)
  const manaToHP = passives.reduce((sum, p) => sum + (p.type === 'manaToBonusHp' ? manaPreview * (p.pct ?? 0) : 0), 0)
  const rawBaseHP = statAt(c, level, 'hp') + stat('hp') + graspHP + heartsteelHP + manaToHP
  const overgrowthHP = hasRune('overgrowth') ? (level >= 10 ? 120 + rawBaseHP * 0.03 : 45) : 0
  const hp = rawBaseHP + overgrowthHP
  const bonusHP = stat('hp') + overgrowthHP + graspHP + heartsteelHP + manaToHP
  const maxMana = manaPreview
  const baseAD = statAt(c, level, 'ad')
  const aweAD = items.reduce((sum, i) => {
    const conv = i.conversions?.find(x => x.from === 'maxMana' && x.to === 'ad')
    if (conv) return sum + maxMana * conv.ratio
    if (i.id === 'manamune' || i.id === 'muramana') return sum + maxMana * 0.02
    return sum
  }, 0)
  const steraksAD = passives.reduce((sum, p) => sum + (p.type === 'bonusAdPctOfBaseAd' ? baseAD * (p.pct ?? 0) : 0), 0)
  const extraADFromHP = passives.reduce((sum, p) => sum + (p.type === 'bonusHpToAd' ? bonusHP * (p.pct ?? 0) : 0), 0)
  const extraAPFromHP = passives.reduce((sum, p) => sum + (p.type === 'bonusHpToAp' ? bonusHP * (p.pct ?? 0) : 0), 0) +
    passives.reduce((sum, p) => sum + (p.type === 'manaToAp' ? maxMana * (p.pct ?? 0) : 0), 0)
  const staticBonusAD = stat('ad') + aweAD + steraksAD + extraADFromHP
  const isApAdaptive = usesAP(c) || stat('ap') > staticBonusAD
  const speed = c.stats.attackSpeed
  const alacrityAS = hasRune('legend_alacrity') ? 3 + 18 * progress : 0
  const kitBaseAS = (c.id === 'volibear' ? 25 + 0.2 * (stat('ap') + extraAPFromHP) : 0) + (c.id === 'jax' ? 30 : 0) +
    (c.id === 'wukong' ? 20 + 20 * progress : 0) + (c.id === 'irelia' ? 44 + 56 * progress : 0)
  const itemAttackSpeedBonus = passives.reduce((sum, p) =>
    sum + (p.type === 'attackSpeedBonus' ? (p.pct ?? 0) * (p.uptime ?? 1) : 0), 0)
  const attacksPerSec = Math.min(rules.maxAttackSpeed, speed.base + speed.ratio *
    (speed.baseBonusPct + speed.perLevelPct * growth(c, level) + stat('attackSpeedPct') + itemAttackSpeedBonus + alacrityAS + kitBaseAS) / 100)
  const key = page.keystoneId
  const terminus = passives.find(p => p.type === 'terminusStacks')
  const terminusStacks = terminus ? 2 / 3 : 0
  const twinguard = passives.find(p => p.type === 'twinguardBonusResists')
  const unshakeableMult = hasRune('unshakeable') ? 1.07 : 1
  const stoneSkinArmor = c.id === 'wukong' ? 24 : 0
  const jaxRRank = c.id === 'jax' && level >= 5 ? (level >= 13 ? 2 : level >= 9 ? 1 : 0) : -1
  const jaxRArmor = jaxRRank >= 0 ? ([30, 50, 70][jaxRRank] + 0.5 * staticBonusAD) * 0.5 : 0
  const jaxRMR = jaxRRank >= 0 ? ([18, 30, 42][jaxRRank] + 0.3 * (stat('ap') + extraAPFromHP)) * 0.5 : 0
  const baseArmor = (statAt(c, level, 'armor') + stat('armor') + stoneSkinArmor) * unshakeableMult +
    (terminus?.armorMrBonus ?? 0) * terminusStacks + jaxRArmor
  const baseMR = (statAt(c, level, 'mr') + stat('mr')) * unshakeableMult +
    (terminus?.armorMrBonus ?? 0) * terminusStacks + jaxRMR
  const armor = baseArmor * (1 + (twinguard?.pct ?? 0) * 0.5)
  const mr = baseMR * (1 + (twinguard?.pct ?? 0) * 0.5)
  const iceActive = key === 'ice_overlord' && c.hardCC !== false && c.id !== 'dr_mundo'
  const iceAvailability = context.iceOverlordAvailability ?? 1
  const iceArmor = iceActive ? 35 + 0.75 * stat('armor') : 0
  const iceMR = iceActive ? 35 + 0.75 * stat('mr') : 0
  const incoming = (uptime: number) => target.physicalShare * mitigation(armor + uptime * iceArmor) +
    (1 - target.physicalShare) * mitigation(mr + uptime * iceMR)

  const innateArmorPen = (c.id === 'ambessa' && level >= 5 ? (level >= 13 ? 0.3 : level >= 9 ? 0.2 : 0.1) : 0) +
    (c.id === 'pantheon' && level >= 5 ? (level >= 13 ? 0.3 : level >= 9 ? 0.2 : 0.1) : 0) +
    (c.id === 'darius' && level >= 3 ? (level >= 14 ? 0.29 : level >= 12 ? 0.22 : 0.15) : 0)
  const innateMagicPen = c.id === 'mordekaiser' ? 0.15 : 0
  const jayceShred = c.id === 'jayce' ? 0.11 + 0.14 * progress : 0
  // Wild Rift stacks innate champion % armor pen additively with item % armor pen (capped at 65%).
  const totalArmorPen = Math.min(0.65, stat('percentArmorPen') + (terminus?.penPct ?? 0) * terminusStacks + innateArmorPen)
  const totalMagicPen = Math.min(0.55, stat('percentMagicPen') + (terminus?.penPct ?? 0) * terminusStacks + innateMagicPen)
  const physical = mitigation(effectiveResist(target.armor, { flatPen: stat('flatArmorPen'),
    percentPen: totalArmorPen, percentReduction: Math.min(0.6, stat('percentArmorReduction') + jayceShred) }))
  const magic = mitigation(effectiveResist(target.mr, { flatPen: stat('flatMagicPen'),
    percentPen: totalMagicPen, percentReduction: Math.min(0.6, stat('percentMagicReduction') + jayceShred) }))

  const apMult = 1 + passives.reduce((sum, p) => sum + (p.type === 'apMultiplier' ? (p.pct ?? 0) : 0), 0)
  const critical = (rules.baseCritMultiplier + (passives.find(p => p.type === 'critDamage')?.bonusMultiplier ?? 0))
    * (critModifier[c.id] ?? 1)
  const critChance = Math.min(1, stat('critChance') * (critChanceMult[c.id] ?? 1))
  const spells = (c.abilities ?? []).filter(a => a.base?.some(n => n > 0) || Object.keys(a.scaling ?? {}).length)
  const adaptive = isApAdaptive ? magic : physical
  const phaseRushEhpMult = key === 'phase_rush' ? (c.id === 'singed' ? 1.24 : c.isRanged ? 1.12 : 1.03) : 1
  const singedPhaseMult = key === 'phase_rush' && c.id === 'singed' ? 1.12 : 1
  const celerityMult = hasRune('celerity') ? (c.id === 'singed' || c.id === 'hecarim' || c.isRanged ? 1.05 : 1.02) : 1
  const hasStrideSlow = !c.isRanged && passives.some(p => p.type === 'activeBurst' && (p.totalAdMult ?? 0) > 0)
  const strideStickMult = hasStrideSlow ? (c.subclass === 'Juggernaut' ? 1.08 : 1.04) : 1
  const abilityAmp = 1 + passives.reduce((sum, p) => sum + (p.type === 'abilityDamageAmp' ? (p.pct ?? 0) : 0), 0)
  const giantSlayer = passives.find(p => p.type === 'giantSlayer')
  const giantSlayerMult = giantSlayer
    ? 1 + (giantSlayer.maxBonusPct ?? 0) * Math.max(0, Math.min(1, (target.bonusHP - bonusHP) / Math.max(1, giantSlayer.capBonusHP ?? 1200)))
    : 1
  const hasDoubleOnHit = passives.some(p => p.type === 'spellbladeAp' && p.doubleOnHit)
  const revitalizeMult = hasRune('revitalize') ? 1.08 : 1
  const healShieldPower = 1 + stat('healShieldPower')
  const guardianActive = key === 'guardian' && (!context.role || context.role === 'Support' || context.role === 'Duo')
  const guardianShield = guardianActive
    ? (80 + 140 * progress + 0.2 * (stat('ap') + extraAPFromHP) + 0.1 * bonusHP) * healShieldPower
    : 0
  const steraksShield = passives.some(p => p.type === 'bonusAdPctOfBaseAd') ? 0.75 * bonusHP : 0
  const lifeline = passives.find(p => p.type === 'lifelineShield')
  const shieldMin = (c.isRanged ? lifeline?.rangedMin : lifeline?.meleeMin) ?? 0
  const shieldMax = (c.isRanged ? lifeline?.rangedMax : lifeline?.meleeMax) ?? shieldMin
  const lifelineShield = shieldMin + (shieldMax - shieldMin) * progress
  const stasis = passives.find(p => p.type === 'stasisSurvival')
  const nullifyingShield = hasRune('nullifying_orb') ? (60 + 120 * progress) : 0
  const eclipsePassive = passives.find(p => p.type === 'targetMaxHpPhysicalProc')
  const eclipseShield = eclipsePassive
    ? (c.isRanged
        ? (eclipsePassive.shieldFlatRanged ?? 70) + (eclipsePassive.shieldAdRanged ?? 0.18) * staticBonusAD
        : (eclipsePassive.shieldFlatMelee ?? 150) + (eclipsePassive.shieldAdMelee ?? 0.4) * staticBonusAD)
    : 0
  const ignorePain = passives.find(p => p.type === 'ignorePain')
  const ignorePainMitigation = ignorePain ? 0.5 * ((c.isRanged ? ignorePain.rangedPct : ignorePain.meleePct) ?? 0) : 0
  const stoneplateShield = passives.reduce((sum, p) =>
    sum + (p.type === 'stoneplateShield' ? (p.flat ?? 0) + hp * (p.maxHpPct ?? 0) + bonusHP * (p.bonusHpPct ?? 0) : 0), 0)
  const itemHasteBonus = passives.reduce((sum, p) => sum + (p.type === 'abilityHasteBonus' ? (p.amount ?? 0) : 0), 0)
  const emergencyShield = passives.reduce((sum, p) => {
    if (p.type !== 'emergencyShield') return sum
    const lo = (c.isRanged ? p.rangedMin : p.meleeMin) ?? 0
    const hi = (c.isRanged ? p.rangedMax : p.meleeMax) ?? lo
    return sum + (lo + (hi - lo) * progress + hp * (p.maxHpPct ?? 0)) * (p.pct ?? 1)
  }, 0)
  const spellshieldMit = passives.reduce((sum, p) => sum + (p.type === 'spellshield' ? (p.burstMitigation ?? 0) : 0), 0)
  const itemEhpBonus = passives.reduce((sum, p) => sum + (p.type === 'ehpBonus' ? (p.pct ?? 0) : 0), 0)
  const magicAmpPct = passives.reduce((sum, p) => sum + (p.type === 'magicDamageAmp' ? (p.pct ?? 0) : 0), 0)
  const executePct = passives.reduce((sum, p) => sum + (p.type === 'executeThreshold' ? (p.pct ?? 0) : 0), 0)
  const goldCost = items.reduce((sum, i) => sum + i.cost, 0)

  // Minor rune combat multipliers & stats (Patch 7.3g tooltips)
  const focusUp = context.behind ? 0.25 : 1
  const runeBonusAD = !isApAdaptive
    ? (hasRune('eyeball_collector') ? 3 + 9 * progress : 0) +
      (hasRune('gathering_storm') ? 4 + 10 * progress : 0) +
      (hasRune('absolute_focus') ? (2 + 16 * progress) * focusUp : 0)
    : 0
  const runeBonusAP = isApAdaptive
    ? (hasRune('eyeball_collector') ? 6 + 18 * progress : 0) +
      (hasRune('gathering_storm') ? 8 + 20 * progress : 0) +
      (hasRune('absolute_focus') ? (3.3 + 26.7 * progress) * focusUp : 0)
    : 0
  const runeHaste = (hasRune('legend_haste') ? 15 * progress : 0) + (hasRune('transcendence') ? (level >= 5 ? 10 : 5) : 0)
  const kitVamp = (c.id === 'ambessa' && level >= 5 ? (level >= 13 ? 0.175 : level >= 9 ? 0.15 : 0.125) : 0) +
    (c.id === 'aatrox' ? 0.19 + 0.08 * progress : 0) +
    (c.id === 'nasus' ? (level >= 13 ? 0.24 : level >= 9 ? 0.18 : level >= 5 ? 0.12 : 0.06) : 0)
  const runeVamp = (hasRune('legend_bloodline') ? 0.01 + 0.07 * progress : 0) + kitVamp

  const window = (seconds: number) => {
    const opening = spells.slice(0, Math.min(spells.length, Math.ceil(seconds)))
    const cadence = opening.reduce((n, a) => n + 1 + 0.15 * Math.min(3, (a.hits ?? 1) - 1), 0)
    const ramp = Math.min(0.9, Math.max(0.45, (seconds * attacksPerSec + cadence) / 12))
    const stacks = key === 'conqueror' ? 6 * ramp : 0
    const aatroxUltAdMult = c.id === 'aatrox' && level >= 5 && seconds >= 3 ? (level >= 13 ? 1.5 : level >= 9 ? 1.4 : 1.3) : 1
    const ad = (staticBonusAD + runeBonusAD + (isApAdaptive ? 0 : stacks * (3 + 2 * progress))) * aatroxUltAdMult +
      (baseAD * (aatroxUltAdMult - 1))
    const ap = (stat('ap') + extraAPFromHP + runeBonusAP + (isApAdaptive ? stacks * (5 + 3 * progress) : 0)) * apMult
    const tempo = key === 'lethal_tempo' ? Math.min(6, seconds * attacksPerSec / 2) : 0
    const rate = Math.min(rules.maxAttackSpeed, attacksPerSec + tempo * speed.ratio * (c.isRanged ? 0.048 : 0.06))
    const spellCasterAutoMult = usesAP(c) && !['kayle', 'gwen', 'teemo'].includes(c.id) ? 0.5 : 1
    const autos = Math.max(1, rate * (seconds - 0.25 * opening.length) * spellCasterAutoMult)
    const brutalPerHit = hasRune('brutal') ? (5 + 0.06 * ad + 0.03 * ap) * adaptive : 0
    let autosDamage = autos * (baseAD + ad) * (1 + critChance * (critical - 1)) * physical + autos * brutalPerHit
    if (c.id === 'volibear') {
      // Relentless Storm chain lightning on attacks once stacked (11–60 + 45% AP)
      const voliLightning = 11 + 49 * progress + 0.45 * ap
      autosDamage += Math.max(0, autos - 1) * voliLightning * magic
    }
    if (c.id === 'mordekaiser') {
      // Darkness Rise innate 30% AP on-hit magic damage
      autosDamage += autos * 0.3 * ap * magic
    }
    if (c.id === 'irelia') {
      // Ionian Fervor 4-stack magic on-hit (10–80 + 20% bonus AD)
      autosDamage += Math.max(0, autos - 1) * (10 + 70 * progress + 0.2 * ad) * magic
    }
    if (c.id === 'jax' && level >= 5) {
      // Grandmaster-At-Arms R passive: 75/130/185 + 70% AP magic damage every 3rd attack (2nd during R)
      const rRank = level >= 13 ? 2 : level >= 9 ? 1 : 0
      const hits3rd = Math.floor(autos / 2.6)
      autosDamage += hits3rd * ([75, 130, 185][rRank] + 0.7 * ap) * magic
    }
    let abilitiesDamage = 0
    let casts = 0
    const phaseRushActive = key === 'phase_rush' && opening.length + autos >= 3
    for (const a of opening) {
      const slot = a.id.slice(c.id.length + 1).split('_')[0]
      const fallbackAmbessa = c.id === 'ambessa' ? { q: [1, 4, 6, 8], w: [2, 7, 10, 11], e: [3, 12, 14, 15] }[slot] : undefined
      const schedule = slot === 'r' ? [5, 9, 13] : c.skillSchedule?.[slot] ?? fallbackAmbessa
      const rank = schedule ? schedule.filter(n => n <= level).length - 1 : Math.floor((level - 1) / 3)
      if (rank < 0) continue
      const atRank = (values?: number[]) => values?.[Math.max(0, Math.min(values.length - 1, rank))]
      const sr = (k: string) => atRank(a.scalingByRank?.[k]) ?? a.scaling?.[k] ?? 0
      let raw = (atRank(a.base) ?? 0) + ap * sr('ap') + ad * sr('bonusAD') +
        (baseAD + ad) * sr('totalAD') + target.maxHP * sr('targetMaxHP') +
        hp * sr('maxHP') + bonusHP * sr('bonusHP') + stat('armor') * sr('bonusArmor') + stat('mr') * sr('bonusMR') +
        target.bonusHP * sr('targetBonusHP') + target.maxHP * 0.35 * sr('targetMissingHP') +
        target.maxHP * ((baseAD + ad) / 100) * sr('targetMaxHPPer100AD') +
        target.maxHP * (ad / 100) * sr('targetMaxHPPer100BonusAD') +
        target.maxHP * 0.35 * (ad / 100) * sr('targetMissingHPPer100BonusAD') +
        target.maxHP * 0.35 * (ap / 100) * sr('targetMissingHPPer100AP')
      if (a.id === 'voli_w2' && seconds < 4.5) {
        raw *= 0.6
      }
      if (c.id === 'smolder' && slot === 'q') {
        raw *= 1 + Math.min(0.585, 0.585 * critChance * (critical / 1.75))
      } else if (c.id === 'aatrox' && slot === 'q') {
        // Darkin Blade Q1-Q3 (+25% per recast + sweetspot)
        raw *= seconds >= 3.5 ? 2.8 : 1.75
      } else if (c.id === 'nasus' && slot === 'q') {
        raw += 60 + 220 * progress
      } else if (c.id === 'vladimir' && (slot === 'q' || slot === 'e')) {
        raw *= slot === 'q' ? 1.4 : 1.5
      }
      const haste = stat('abilityHaste') + itemHasteBonus + runeHaste + (phaseRushActive && slot !== 'r' ? 10 : 0)
      const nasusR = c.id === 'nasus' && slot === 'q' && level >= 5 && seconds >= 5 ? 0.65 : 1
      const cdMult = (phaseRushActive && slot !== 'r' ? 0.85 : 1) * (hasRune('transcendence') && level >= 9 && slot !== 'r' ? 0.96 : 1) * nasusR
      const uses = 1 + Math.floor((seconds - 1) * (1 + haste / 100) / Math.max(1, (atRank(a.cooldown) ?? 12) * cdMult))
      const axiomMult = slot === 'r' && hasRune('axiom_arcanist') ? 1.1 : 1
      const battleZealAmp = hasRune('battle_zeal') && slot !== 'r' ? 1 + 0.042 * ramp : 1
      // Camille Q2 converts Precision Protocol into true damage scaling from 40% to 100% by level.
      if (c.id === 'camille' && slot === 'q') {
        const trueFrac = 0.4 + 0.6 * progress
        const qSpellMult = ((1 - trueFrac) * physical + trueFrac) * abilityAmp
        abilitiesDamage += raw * uses * qSpellMult * battleZealAmp
      } else {
        const spellMult = a.damageType === 'true' ? 1 : (a.damageType === 'magic' ? magic : physical) * abilityAmp
        const uptime = a.id === 'rumble_r' ? Math.min(1, seconds / 5) : 1
        abilitiesDamage += raw * uses * spellMult * axiomMult * uptime * battleZealAmp
        if (c.id === 'smolder' && slot === 'q') {
          abilitiesDamage += uses * (25 + 65 * progress) * 0.3 * magic * abilityAmp * battleZealAmp
        }
      }
      casts += uses
    }
    if (c.id === 'ambessa') {
      // Feint empowered attacks: +5 + 2.5*(level-1) + 25% bonusAD physical per cast (up to autos)
      const feintHits = Math.min(autos, casts)
      abilitiesDamage += feintHits * (5 + 2.5 * (level - 1) + 0.25 * ad) * physical
    }

    const procs = Math.min(casts, autos, Math.ceil(seconds / 2))
    const onHitTriggers = autos + (hasDoubleOnHit ? procs : 0)
    let itemProcsDamage = 0
    let healing = 0
    if (c.id === 'volibear' && casts > 0) {
      // Frenzied Maul W2 heal (5/8/11/14% missing HP) + Sky Splitter E shield
      const wRank = [1, 4, 6, 7].filter(n => n <= level).length - 1
      const wHeal = (20 + 10 * wRank + [0.05, 0.08, 0.11, 0.14][wRank] * 0.25 * hp) *
        (1 + Math.floor(Math.max(0, seconds - 2) / 5))
      const eShield = 0.14 * hp + 0.75 * ap
      healing += wHeal + eShield
    }
    if (c.id === 'wukong') {
      // Stone Skin: 3 stacks × 0.35%/s max HP healing
      healing += 0.0105 * hp * seconds
    }
    if (c.id === 'fiora') {
      // Duelist's Dance vital true damage (4% + 0.055% bonus AD) + heal
      const vitals = Math.max(1, Math.floor(seconds / 2.2))
      const vitalDmg = target.maxHP * (0.04 + 0.00055 * ad)
      abilitiesDamage += vitals * vitalDmg
      healing += vitals * (45 + 5 * (level - 1))
    }
    if (c.id === 'aatrox') {
      // Deathbringer Stance: enhanced attack dealing 4–13% target max HP physical dmg + equal heal
      const procsDb = 1 + Math.floor(Math.max(0, seconds - 1) / 10)
      const dbDmg = target.maxHP * (0.04 + 0.09 * progress) * physical
      autosDamage += procsDb * dbDmg
      healing += procsDb * dbDmg * (aatroxUltAdMult > 1 ? 1.3 : 1)
    }
    for (const p of passives) {
      const hit = baseAD * (p.baseAdMult ?? 0) + ap * (p.apRatio ?? 0) + (p.flat ?? 0)
      const hpPct = (c.isRanged ? p.rangedPct : p.meleePct) ?? 0
      if (p.type === 'spellbladeAp') {
        const isCamilleQTrue = c.id === 'camille'
        const procMitigation = (p.apRatio ?? 0) > 0 ? magic : isCamilleQTrue ? (0.5 * physical + 0.5) : physical
        itemProcsDamage += procs * hit * procMitigation
        if (p.healBonusHpPct || p.healApRatio)
          healing += procs * (bonusHP * (p.healBonusHpPct ?? 0) + ap * (p.healApRatio ?? 0))
      }
      if (p.type === 'spellbladeMaxHp') {
        const procDmg = procs * target.maxHP * hpPct * physical
        itemProcsDamage += procDmg
        const healPct = (c.isRanged ? p.healRangedPct : p.healMeleePct) ?? 0
        if (healPct > 0) healing += procDmg * (c.isRanged ? 0.35 : 0.55)
      }
      if (p.type === 'nthAutoBonus') {
        const lo = (c.isRanged ? p.rangedMin : p.meleeMin) ?? p.flat ?? 0
        const hi = (c.isRanged ? p.rangedMax : p.meleeMax) ?? lo
        const perProc = (lo + (hi - lo) * progress) * (1 + (p.missingHpAmp ?? 0))
        const mit = p.damageType === 'magic' ? magic : p.damageType === 'true' ? 1 : physical
        const nProcs = p.firstOnly
          ? (autos >= 1 ? 1 + Math.floor(Math.max(0, seconds - 1) / Math.max(1, p.cooldownSec ?? 15)) : 0)
          : Math.floor(autos / Math.max(1, p.everyN ?? 3))
        itemProcsDamage += nProcs * perProc * mit
      }
      if (p.type === 'procBurst') {
        const uses = 1 + Math.floor(Math.max(0, seconds - 1) / Math.max(1, p.cooldownSec ?? 12))
        const raw = (p.flat ?? 0) + ap * (p.apRatio ?? 0) + baseAD * (p.baseAdMult ?? 0) +
          (baseAD + ad) * (p.totalAdMult ?? 0) + bonusHP * (p.bonusHpRatio ?? 0)
        itemProcsDamage += uses * raw * (p.damageType === 'magic' ? magic : p.damageType === 'true' ? 1 : physical)
      }
      if (p.type === 'thornsReflect') {
        const reflected = Math.max(1, seconds * 0.8)
        itemProcsDamage += reflected * ((p.flat ?? 0) + stat('armor') * (p.armorRatio ?? 0) + bonusHP * (p.bonusHpPct ?? 0)) * magic
      }
      if (p.type === 'bonusAutos') autosDamage += autosDamage * (p.pct ?? 0)
      if (p.type === 'onHitMagic') itemProcsDamage += onHitTriggers * hit * magic
      if (p.type === 'onHitPhysical') {
        const cleaveHits = Math.min(onHitTriggers, 1 + Math.floor(Math.max(0, seconds - 0.5) / 1.75))
        itemProcsDamage += cleaveHits * ((p.flat ?? 0) + hp * (p.maxHpPct ?? 0) + bonusHP * (p.bonusHpPct ?? 0.015)) * physical
      }
      if (p.type === 'onHitTargetCurrentHpPhysical') itemProcsDamage += onHitTriggers * hpPct * target.maxHP * 0.42 * physical
      if (p.type === 'terminusStacks') itemProcsDamage += onHitTriggers * (p.onHitMagic ?? 0) * magic
      if (p.type === 'muramanaShock') {
        const abilityPct = (c.isRanged ? p.abilityRangedPct : p.abilityMeleePct) ?? 0
        itemProcsDamage += (onHitTriggers * (p.autoMaxManaPct ?? 0) + casts * abilityPct) * maxMana * physical
      }
      if (p.type === 'burnDot') itemProcsDamage += seconds * target.maxHP * (p.targetMaxHpPerSec ?? 0) * magic
      if (p.type === 'targetMaxHpPhysicalProc' && casts + autos >= 2) {
        const procsProc = 1 + Math.floor(Math.max(0, seconds - 1) / (p.cooldownSec ?? 6))
        const eclipsePct = (c.isRanged ? (p.rangedPct ?? (p.pct ?? 0) * 0.5) : p.pct) ?? 0
        itemProcsDamage += procsProc * target.maxHP * eclipsePct * physical
        const shield = c.isRanged
          ? (p.shieldFlatRanged ?? 70) + (p.shieldAdRanged ?? 0.18) * ad
          : (p.shieldFlatMelee ?? 150) + (p.shieldAdMelee ?? 0.4) * ad
        healing += procsProc * shield
      }
      if (p.type === 'activeBurst') {
        const cd = Math.max(1, p.cooldownSec ?? 12)
        const uses = 1 + Math.floor(Math.max(0, seconds - 1) / cd)
        const raw = (p.flat ?? 0) + baseAD * (p.baseAdMult ?? 0) + (baseAD + ad) * (p.totalAdMult ?? 0)
        itemProcsDamage += uses * raw * (p.damageType === 'magic' ? magic : p.damageType === 'true' ? 1 : physical)
        if (p.healAdMult || p.healMissingHpPct) {
          const missingFrac = Math.min(0.35, 0.08 * seconds)
          healing += uses * ((p.healAdMult ?? 0) * (baseAD + ad) + hp * missingFrac * (p.healMissingHpPct ?? 0))
        }
      }
      if (p.type === 'guaranteedFirstAutoCrit') {
        const uses = 1 + Math.floor(Math.max(0, seconds - 1) / Math.max(1, p.cooldownSec ?? 6))
        itemProcsDamage += uses * (baseAD + ad) * (critical - 1) * (1 - critChance) * physical
        if (p.healBaseAdMult || p.healMissingHpPct) {
          const healUptime = Math.min(1, Math.max(0, seconds - 1.5) / 4.5)
          const missingFrac = Math.max(0, Math.min(0.25, 0.04 * (seconds - 2)))
          healing += uses * healUptime * (baseAD * (p.healBaseAdMult ?? 0) + hp * missingFrac * (p.healMissingHpPct ?? 0))
        }
      }
      if (p.type === 'colossalConsumption' && seconds >= 2.5) {
        const uses = 1 + Math.floor(Math.max(0, seconds - 2.5) / Math.max(1, p.cooldownSec ?? 20))
        itemProcsDamage += uses * ((p.flat ?? 140) + hp * (p.maxHpPct ?? 0.035)) * physical
      }
      if (p.type === 'fourthHitPhysical') {
        const fourthHits = Math.floor(autos / 4)
        const rangedFactor = c.isRanged ? (p.rangedMult ?? 0.4) : 1
        itemProcsDamage += fourthHits * (baseAD * (p.baseAdMult ?? 1.6) + hp * (p.bonusHpPct ?? 0.05)) * rangedFactor * physical
      }
      if (p.type === 'immolateAura')
        itemProcsDamage += seconds * ((p.baseDpsMin ?? 20) + bonusHP * (p.bonusHpDpsRatio ?? 0)) * magic
      if (p.type === 'drainAura') {
        const tick = Math.floor(seconds / Math.max(1, p.intervalSec ?? 4)) * bonusHP * (p.bonusHpRatio ?? 0) * magic
        itemProcsDamage += tick
        healing += tick * (p.healMult ?? 0)
      }
      if (p.type === 'auraHealMaxManaPct') {
        healing += seconds * maxMana * (p.pctPerSec ?? 0.008) * healShieldPower
      }
      if (p.type === 'linkedHealShieldPct') {
        healing += (1 + Math.floor(Math.max(0, seconds - 1) / 4)) * (80 + 0.15 * ap) * (1 + (p.pct ?? 0.35)) * healShieldPower
      }
      if (p.type === 'bonusAllyHealFlat') {
        healing += (1 + Math.floor(Math.max(0, seconds - 1) / 8)) * (p.amount ?? 180) * healShieldPower
      }
    }

    // Minor rune damage & sustain modifiers (Patch 7.3g tooltips)
    const cutDownMult = hasRune('cut_down') && (target.maxHP >= 2500 || target.bonusHP >= 600) ? 1.045 : 1
    const lastStandMult = hasRune('last_stand') ? (context.behind ? 1.075 : c.isRanged ? 1.03 : 1.055) : 1
    const coupMult = hasRune('coup_de_grace') ? (target.maxHP < 2400 ? 1.045 : 1.028) : 1
    const runeDmgMult = cutDownMult * lastStandMult * coupMult

    let minorRuneFlatDmg = 0
    if (hasRune('scorch') && casts > 0) {
      minorRuneFlatDmg += (21 + 28 * progress) * (1 + Math.floor(Math.max(0, seconds - 1) / 8)) * magic
    }
    if (hasRune('empowered_attack')) {
      minorRuneFlatDmg += (20 + 40 * progress) * (c.isRanged ? 0.8 : 1) * (1 + Math.floor(Math.max(0, seconds - 1) / 8)) * adaptive
    }
    if (hasRune('cheap_shot') && c.hardCC !== false && casts > 0) {
      minorRuneFlatDmg += (10 + 35 * progress) * (1 + Math.floor(Math.max(0, seconds - 1) / 5))
    }
    if (hasRune('sudden_impact') && ['Diver', 'Assassin', 'Skirmisher'].includes(c.subclass)) {
      minorRuneFlatDmg += (10 + 55 * progress + (level >= 5 ? 5 : 0) + (level >= 9 ? 5 : 0)) * (1 + Math.floor(Math.max(0, seconds - 1) / 15))
    }
    if (hasRune('chain_assault') && casts > 0 && casts + autos >= 3) {
      minorRuneFlatDmg += 2 * (12 + 26 * progress + 0.03 * ad + 0.015 * ap) * (1 + Math.floor(Math.max(0, seconds - 1) / 15)) * adaptive
    }
    if (hasRune('tyrant') && seconds >= 2.5) {
      minorRuneFlatDmg += (20 + 50 * progress + 0.06 * ad + 0.03 * ap) * (1 + Math.floor(Math.max(0, seconds - 2.5) / 10)) * adaptive
    }
    if (hasRune('courage_of_the_colossus') && c.hardCC !== false) {
      healing += (25 + 20 * progress + 0.01 * hp) * (1 + Math.floor(Math.max(0, seconds - 1) / 18))
    }
    if (hasRune('second_wind')) {
      healing += (5 + (3 + 0.0045 * hp) * (c.isRanged ? 1 : 2)) * (seconds / 5) * (context.enemyIsRanged ? 1.35 : 1)
    }
    if (hasRune('font_of_life')) {
      healing += (0.01 * hp + 0.05 * ap) * (c.isRanged ? 1 : 1.3) * (1 + Math.floor(Math.max(0, seconds - 1) / 20))
    }

    const damageAmp = passives.reduce((sum, p) => sum + (p.type === 'damageAmp' ? (p.pct ?? 0) : 0), 0)
    const magicAmp = 1 + magicAmpPct * (isApAdaptive ? 1 : 0.25)
    const executeMult = executePct > 0 ? 1 / (1 - executePct) : 1
    const ampMult = (damageAmp > 0 ? 1 + Math.min(0.15, damageAmp * Math.min(1, seconds / 5)) : 1) * giantSlayerMult * runeDmgMult *
      magicAmp * executeMult
    const baseDamage = (autosDamage + abilitiesDamage + itemProcsDamage) * ampMult * strideStickMult * singedPhaseMult + minorRuneFlatDmg
    let keystoneDamage = 0
    switch (key) {
      case 'aery':
        keystoneDamage += (10 + 50 * progress + 0.15 * ad + 0.1 * ap) * adaptive * (1 + Math.floor(seconds / 4))
        healing += (20 + 100 * progress + 0.4 * ad + 0.25 * ap) * healShieldPower * (1 + Math.floor(seconds / 5))
        break
      case 'guardian':
        if (guardianActive) healing += guardianShield * 0.45
        break
      case 'electrocute':
        if (casts + autos >= 3) keystoneDamage += adaptive * (60 + 150 * progress + 0.1 * ad + 0.05 * ap)
        break
      case 'arcane_comet':
        if (casts) keystoneDamage += adaptive * (15 + 85 * progress + 0.1 * ad + 0.05 * ap)
        break
      case 'first_strike':
        keystoneDamage += baseDamage * 0.07 * Math.min(1, 3 / seconds)
        break
      case 'empowerment':
        if (autos >= 3) {
          keystoneDamage += baseDamage * 0.08 * (1 - 3 / autos) + adaptive * (40 + 125 * progress)
        }
        break
      case 'lethal_tempo':
        keystoneDamage += Math.max(0, autos - 6) * (c.isRanged ? 6 + 14 * progress : 9 + 21 * progress) * adaptive
        break
      case 'fleet_footwork':
        healing += 15 + 95 * progress + 0.15 * ad + 0.1 * ap
        break
      case 'grasp_of_the_undying': {
        const triggers = Math.floor(seconds / 3) * (c.isRanged ? 0.4 : 1)
        keystoneDamage += triggers * hp * 0.03 * magic
        healing += triggers * hp * 0.013
        break
      }
      case 'ice_overlord':
        if (iceActive) keystoneDamage += (15 + 85 * progress + bonusHP * 0.05) * magic * iceAvailability
        break
      case 'conqueror':
        healing += baseDamage * (c.isRanged ? 0.05 : 0.09) * ramp
        break
    }
    const damage = baseDamage + keystoneDamage
    const totalHealing = (healing + damage * (stat('vamp') + runeVamp)) * revitalizeMult
    return {
      damage,
      healing: totalHealing,
      conquerorUptime: stacks / 6,
      breakdown: {
        autos: autosDamage * ampMult * strideStickMult,
        abilities: abilitiesDamage * ampMult * strideStickMult,
        itemProcs: itemProcsDamage * ampMult * strideStickMult,
        keystone: keystoneDamage + minorRuneFlatDmg,
        autosCount: autos,
        castsCount: casts,
      },
    }
  }

  const bonePlatingMit = hasRune('bone_plating') ? (110 + 110 * progress) * (context.enemyIsRanged ? 0.45 : 1) : 0
  const burstShields = (steraksShield + emergencyShield + lifelineShield + eclipseShield + nullifyingShield + guardianShield + 0.5 * stoneplateShield) * revitalizeMult
  const burstIntake = iceAvailability * incoming(1) + (1 - iceAvailability) * incoming(0)
  const mitigatedBurst = target.incomingBurst * burstIntake * (1 - ignorePainMitigation) * (1 - (stasis?.burstMitigation ?? 0)) * (1 - Math.min(0.5, spellshieldMit))
  const sustainedHP = hp + (0.35 * eclipseShield + 0.25 * lifelineShield) * revitalizeMult
  const weightedEHP = (sustainedHP / incoming(0.18)) * phaseRushEhpMult * celerityMult *
    (hasStrideSlow ? 1.04 : 1) * (stasis ? 1.08 : 1) * (1 + spellshieldMit * 0.25) * (1 + itemEhpBonus) / (1 - ignorePainMitigation * 0.5)
  return {
    shortTrade2s: window(2),
    skirmish5s: window(5),
    extended10s: window(10),
    hpAfterEnemyBurst: hp + burstShields + bonePlatingMit - mitigatedBurst,
    weightedEHP,
    meta: { maxMana, aweAD, goldCost, effectiveArmor: armor, effectiveMR: mr },
  }
}
