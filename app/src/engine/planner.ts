import { canBuy, evaluateCombat, isEngageMage, statAt, usesAP } from './math'
import type { Champion, Item, MatchPlan, PlanInput, Role, Rune, RunePage, TargetDummy } from './types'

const profiles = {
  fighter: ['conqueror', 'grasp_of_the_undying', 'lethal_tempo', 'empowerment'],
  diver: ['conqueror', 'grasp_of_the_undying', 'lethal_tempo', 'first_strike', 'electrocute'],
  tank: ['grasp_of_the_undying', 'ice_overlord', 'guardian'],
  mage: ['conqueror', 'phase_rush', 'arcane_comet', 'electrocute', 'first_strike'],
  ranged: ['conqueror', 'first_strike', 'fleet_footwork', 'lethal_tempo', 'empowerment'],
}

function profile(c: Champion): keyof typeof profiles {
  if (['jayce', 'gnar', 'teemo', 'kayle'].includes(c.id) || ['Artillery', 'Marksman'].includes(c.subclass)) return 'ranged'
  if (['dr_mundo', 'skarner'].includes(c.id) || ['Warden', 'Vanguard'].includes(c.subclass) || c.archetype.includes('Tank')) return 'tank'
  if (usesAP(c)) return 'mage'
  if (['Diver', 'Skirmisher', 'Assassin'].includes(c.subclass)) return 'diver'
  return 'fighter'
}

// Jungle tempo: extra keystones and clear/assassin items layered on the lane pools.
const jungleKeystones = ['conqueror', 'first_strike', 'phase_rush', 'fleet_footwork']
const jungleAssassinItems = ['duskblade_of_draktharr', 'stridebreaker', 'youmuus_ghostblade', 'eclipse']

function corePool(c: Champion, role: Role = 'Solo') {
  const base = lanePool(c)
  if (role !== 'Jungle' || profile(c) === 'tank') return base
  const extra = usesAP(c) ? [] : [...jungleAssassinItems, ...(c.id === 'hecarim' || c.id === 'kayn_shadow' ? ['manamune'] : [])]
  return [...new Set([...base, ...extra])]
}

function lanePool(c: Champion) {
  if (c.id === 'gnar') return ['trinity_force', 'black_cleaver', 'steraks_gage', 'blade_of_the_ruined_king',
    'deaths_dance', 'sundered_sky', 'hullbreaker']
  if (c.id === 'urgot') return ['black_cleaver', 'steraks_gage', 'deaths_dance', 'seryldas_grudge', 'amaranths_twinguard', 'heartsteel', 'hullbreaker']
  if (c.id === 'dr_mundo') return ['heartsteel', 'warmogs_armor', 'titanic_hydra', 'sunfire_aegis',
    'hollow_radiance', 'amaranths_twinguard', 'force_of_nature', 'thornmail']
  if (c.id === 'singed') return ['liandrys_torment', 'rylais_crystal_scepter', 'riftmaker',
    'cosmic_drive', 'bloodletters_curse', 'dead_mans_plate', 'amaranths_twinguard']
  if (c.id === 'mordekaiser') return ['rylais_crystal_scepter', 'riftmaker', 'liandrys_torment',
    'cosmic_drive', 'bloodletters_curse', 'amaranths_twinguard']
  if (['akali', 'sylas'].includes(c.id)) return ['zhonyas_hourglass', 'lich_bane', 'infinity_orb', 'riftmaker',
    'rabadons_deathcap', 'void_staff', 'cosmic_drive', ...(c.id === 'sylas' ? ['bloodletters_curse'] : [])]
  if (c.id === 'rumble') return ['liandrys_torment', 'bloodletters_curse', 'zhonyas_hourglass',
    'riftmaker', 'rabadons_deathcap', 'void_staff']
  if (['gwen', 'kayle'].includes(c.id)) return ['dusk_and_dawn', 'nashors_tooth', 'riftmaker',
    'infinity_orb', 'rabadons_deathcap', 'void_staff']
  if (isEngageMage(c)) return ['infinity_orb', 'riftmaker', 'rabadons_deathcap', 'cosmic_drive', 'void_staff', 'bloodletters_curse']
  if (profile(c) === 'tank') return ['heartsteel', 'iceborn_gauntlet', 'sunfire_aegis', 'hollow_radiance',
    'unending_despair', 'warmogs_armor', 'titanic_hydra', 'amaranths_twinguard', 'force_of_nature']
  if (usesAP(c)) return ['dusk_and_dawn', 'lich_bane', 'nashors_tooth', 'riftmaker',
    'infinity_orb', 'rabadons_deathcap', 'cosmic_drive', 'void_staff']
  if (c.id === 'jayce') return ['manamune', 'eclipse', 'youmuus_ghostblade', 'seryldas_grudge',
    'hullbreaker', 'deaths_dance', 'spear_of_shojin']
  if (c.id === 'ezreal' || c.id === 'smolder') return ['manamune', 'essence_reaver', 'trinity_force',
    'divine_sunderer', 'infinity_edge', 'immortal_shieldbow', 'seryldas_grudge', 'spear_of_shojin']
  if (['vayne', 'kalista'].includes(c.id)) return ['blade_of_the_ruined_king', 'guinsoos_rageblade',
    'terminus', 'runaans_hurricane', 'wits_end', 'phantom_dancer', 'immortal_shieldbow']
  if (c.id === 'jax') return ['dusk_and_dawn', 'trinity_force', 'divine_sunderer', 'blade_of_the_ruined_king',
    'riftmaker', 'hullbreaker', 'steraks_gage', 'deaths_dance']
  if (c.id === 'volibear') return ['trinity_force', 'divine_sunderer', 'heartsteel', 'sundered_sky',
    'black_cleaver', 'steraks_gage', 'riftmaker', 'dusk_and_dawn', 'amaranths_twinguard', 'unending_despair', 'hullbreaker']
  if (c.id === 'camille') return ['trinity_force', 'divine_sunderer', 'hullbreaker', 'steraks_gage',
    'deaths_dance', 'sundered_sky', 'eclipse', 'spear_of_shojin']
  if (c.id === 'nasus') return ['trinity_force', 'divine_sunderer', 'heartsteel', 'black_cleaver',
    'steraks_gage', 'sundered_sky', 'deaths_dance', 'amaranths_twinguard']
  if (c.id === 'wukong') return ['trinity_force', 'divine_sunderer', 'black_cleaver', 'sundered_sky',
    'eclipse', 'deaths_dance', 'steraks_gage', 'spear_of_shojin']
  if (c.id === 'fiora') return ['trinity_force', 'divine_sunderer', 'sundered_sky', 'black_cleaver',
    'deaths_dance', 'spear_of_shojin', 'eclipse', 'steraks_gage']
  if (profile(c) === 'ranged') return ['trinity_force', 'youmuus_ghostblade', 'eclipse', 'spear_of_shojin',
    'blade_of_the_ruined_king', 'infinity_edge', 'bloodthirster', 'seryldas_grudge']
  if (['yasuo', 'yone', 'tryndamere'].includes(c.id)) return ['blade_of_the_ruined_king', 'infinity_edge', 'immortal_shieldbow',
    'lord_dominiks_regards', 'navori_quickblades', 'bloodthirster', 'deaths_dance', 'trinity_force']
  if (['aatrox', 'ambessa', 'riven', 'pantheon', 'renekton'].includes(c.id)) return ['eclipse', 'sundered_sky', 'black_cleaver',
    'deaths_dance', 'spear_of_shojin', 'steraks_gage', 'seryldas_grudge', 'goredrinker']
  if (['garen', 'sett', 'darius', 'olaf'].includes(c.id)) return ['stridebreaker', 'trinity_force', 'divine_sunderer',
    'black_cleaver', 'steraks_gage', 'deaths_dance', 'sundered_sky', 'hullbreaker']
  return ['trinity_force', 'divine_sunderer', 'sundered_sky', 'spear_of_shojin', 'deaths_dance',
    'steraks_gage', 'blade_of_the_ruined_king', 'black_cleaver']
}

const recallComponent: Record<string, [name: string, cost: number]> = {
  trinity_force: ['Sheen', 800], divine_sunderer: ['Sheen', 800], iceborn_gauntlet: ['Sheen', 800],
  lich_bane: ['Sheen', 800], dusk_and_dawn: ['Sheen', 800], black_cleaver: ['Phage', 1000],
  duskblade_of_draktharr: ['Serrated Dirk', 1000], stridebreaker: ['Phage', 1000], goredrinker: ['Phage', 1000],
  hullbreaker: ['Phage', 1000], steraks_gage: ["Jaurim's Fist", 1200], spear_of_shojin: ["Jaurim's Fist", 1200],
  deaths_dance: ["Caulfield's Warhammer", 1200], sundered_sky: ["Caulfield's Warhammer", 1200],
  eclipse: ["Caulfield's Warhammer", 1200], navori_quickblades: ["Caulfield's Warhammer", 1200],
  seryldas_grudge: ['Last Whisper', 1200], lord_dominiks_regards: ['Last Whisper', 1200],
  blade_of_the_ruined_king: ['Vampiric Scepter', 1200], bloodthirster: ['Vampiric Scepter', 1200],
  immortal_shieldbow: ['Vampiric Scepter', 1200], youmuus_ghostblade: ['Serrated Dirk', 1000],
  infinity_edge: ['Pickaxe', 800], manamune: ['Tear of the Goddess', 900], muramana: ['Tear of the Goddess', 900],
  heartsteel: ["Giant's Belt", 1000], warmogs_armor: ["Giant's Belt", 1000],
  titanic_hydra: ["Giant's Belt", 1000], overlords_bloodmail: ["Giant's Belt", 1000],
  amaranths_twinguard: ['Chain Vest', 900], dead_mans_plate: ['Chain Vest', 900], thornmail: ['Bramble Vest', 1000],
  sunfire_aegis: ["Bami's Cinder", 1200], hollow_radiance: ['Negatron Cloak', 900],
  force_of_nature: ['Negatron Cloak', 900], unending_despair: ['Chain Vest', 900],
  nashors_tooth: ['Blasting Wand', 800], rylais_crystal_scepter: ['Blasting Wand', 800],
  riftmaker: ['Haunting Guise', 1300], liandrys_torment: ['Haunting Guise', 1300],
  bloodletters_curse: ['Haunting Guise', 1300], rabadons_deathcap: ['Needlessly Large Rod', 1400],
  cosmic_drive: ['Fiendish Codex', 900], infinity_orb: ['Hextech Alternator', 1100], void_staff: ['Void Amethyst', 1000],
}

const tier3BootUpgrade: Record<string, string> = {
  plated_steelcaps: 'armored_advance',
  mercurys_treads: 'chainlaced_crushers',
  ionian_boots: 'crimson_lucidity',
  boots_of_mana: 'spellslingers_shoes',
  boots_of_dynamism: 'armorcrusher_boots',
  berserkers_greaves: 'gunmetal_greaves',
  gluttonous_greaves: 'immortal_treads',
}

function magicShare(c: Champion) {
  if (c.damageProfile) return c.damageProfile.magic / Math.max(0.01, c.damageProfile.magic + c.damageProfile.physical)
  if (usesAP(c) || ['akali', 'malphite', 'gragas', 'kayle'].includes(c.id)) return 0.8
  const spells = (c.abilities ?? []).filter(a => a.base?.some(n => n > 0))
  return spells.length ? 0.8 * spells.filter(a => a.damageType === 'magic').length / spells.length : 0.15
}

function laneTarget(enemy: Champion, level: number, slot = 0): TargetDummy {
  const tank = profile(enemy) === 'tank'
  const brawler = ['Juggernaut', 'Diver'].includes(enemy.subclass)
  const slots = (level - 4) / 3
  const bonusHP = slots * (tank ? 340 : brawler ? 185 : 75)
  const laner = {
    bonusHP,
    maxHP: statAt(enemy, level, 'hp') + bonusHP,
    armor: statAt(enemy, level, 'armor') + slots * (tank ? 34 : 6),
    mr: statAt(enemy, level, 'mr') + slots * (tank ? 14 : 3),
    incomingBurst: (600 + 130 * level) * (enemy.subclass === 'Assassin' ? 1.3 : 1),
    physicalShare: 1 - magicShare(enemy),
  }
  if (slot === 0) return laner

  const mixedShare = slot * 0.25
  const blend = (laneValue: number, mixedValue: number) => (1 - mixedShare) * laneValue + mixedShare * mixedValue
  return {
    ...laner,
    armor: blend(laner.armor, 55 + 5 * level),
    mr: blend(laner.mr, 35 + 3 * level),
    physicalShare: blend(laner.physicalShare, 0.55),
    incomingBurst: laner.incomingBurst * (slot === 2 ? 1.1 : 1),
  }
}

export function resolveReactiveRunePage(c: Champion, enemy: Champion, key: string, core: Item[], runes: Rune[]): RunePage {
  if (!runes.some(r => r.id === key && r.slot === 'keystone')) throw new Error('Unknown keystone: ' + key)
  const minor = (tree: string, row: number, preferred: string) => {
    const rowRunes = runes.filter(r => r.slot === 'minor' && r.tree === tree && r.row === row)
    const pick = rowRunes.find(r => r.id === preferred) ?? rowRunes[0]
    if (!pick) throw new Error('Missing rune row: ' + tree + ' ' + row)
    return pick.id
  }
  const poke = enemy.isRanged || profile(enemy) === 'ranged'
  const defense = poke ? 'second_wind' : 'bone_plating'
  const target = laneTarget(enemy, 13)
  const finisher = target.maxHP >= 2600 || target.bonusHP >= 700 ? 'cut_down'
    : ['fighter', 'diver'].includes(profile(c)) && !c.isRanged ? 'last_stand' : 'coup_de_grace'
  const attackSpeed = core.reduce((sum, i) => sum + (i.stats.attackSpeedPct ?? 0), 0)
  const caster = usesAP(c) && !['gwen', 'teemo', 'kayle'].includes(c.id) || c.subclass === 'Artillery'
  const legend = caster ? 'legend_haste' : attackSpeed < 40 ? 'legend_alacrity' : 'legend_bloodline'
  if (profile(c) === 'tank') return {
    keystoneId: key,
    primaryTree: 'Resolve',
    secondaryTree: 'Precision',
    primaryIds: [minor('Resolve', 1, 'unshakeable'), minor('Resolve', 2, defense), minor('Resolve', 3, 'overgrowth')],
    secondaryId: minor('Precision', 2, finisher),
  }
  return {
    keystoneId: key,
    primaryTree: 'Precision',
    secondaryTree: 'Resolve',
    primaryIds: [minor('Precision', 1, 'brutal'), minor('Precision', 2, finisher), minor('Precision', 3, legend)],
    secondaryId: minor('Resolve', 2, defense),
  }
}

const TREES = ['Precision', 'Domination', 'Sorcery', 'Resolve'] as const
const weights = {
  fighter: [0.15, 0.35, 0.5],
  diver: [0.3, 0.45, 0.25],
  tank: [0.2, 0.45, 0.35],
  mage: [0.35, 0.45, 0.2],
  ranged: [0.55, 0.3, 0.15],
}

function scoreEvaluation(
  c: Champion,
  enemy: Champion,
  items: Item[],
  page: Pick<RunePage, 'keystoneId'> & Partial<Pick<RunePage, 'primaryIds' | 'secondaryId'>>,
  level: number,
  target: TargetDummy,
  role: Role,
  behind: boolean,
  slotIndex: number,
) {
  const kind = profile(c)
  const jungle = role === 'Jungle'
  const [short, mid, long] = jungle ? [0.3, 0.5, 0.2] : weights[kind]
  const heartsteelIdx = items.findIndex(i => i.id === 'heartsteel')
  const m = evaluateCombat(c, level, items, page, target, {
    role, behind, enemyIsRanged: enemy.isRanged,
    // Lane trades can happen between Ice Overlord cooldowns. Grasp retains HP from earlier trades.
    graspStacks: jungle ? 0 : 8 * (slotIndex + 1),
    heartsteelStacks: !jungle && heartsteelIdx >= 0 ? Math.max(0, slotIndex - heartsteelIdx) * 200 : 0,
    iceOverlordAvailability: !jungle && slotIndex < 2 ? 0.6 : 1,
  })
  const enemyEHP = Math.max(1, target.maxHP * (1 + (target.armor + target.mr) / 200))
  const dps = short * m.shortTrade2s.damage / 2 + mid * m.skirmish5s.damage / 5 + long * m.extended10s.damage / 10
  const hps = short * m.shortTrade2s.healing / 2 + mid * m.skirmish5s.healing / 5 + long * m.extended10s.healing / 10
  const sustainWeight = (jungle ? 0.25 : 0.85) * (behind ? 1.35 : 1)
  const finishedMeleeCore = !jungle && !c.isRanged && slotIndex === 2
  // Gnar needs health for Mega Gnar engages from the first completed item.
  const baseDurabilityWeight = kind === 'tank' ? 1.5
    : !jungle && c.id === 'gnar' ? (slotIndex === 0 ? 3.5 : 1.5)
    : finishedMeleeCore ? 1.15 : 0.45
  const durabilityWeight = baseDurabilityWeight * (behind ? 1.6 : 1)

  const expectedEHP = (kind === 'tank' ? 1.85 : kind === 'ranged' ? 0.9 : 1.25) * (1600 + 220 * level)
  const offenseScore = (dps * 6.5) / (enemyEHP / 2200)
  const sustainScore = (hps * 6.5) / (expectedEHP / 2200)
  const durabilityScore = (0.03 * m.weightedEHP + 0.08 * m.hpAfterEnemyBurst) * durabilityWeight

  const currentItem = items[slotIndex]
  const itemCost = currentItem?.cost ?? 3000
  const goldTempo = Math.pow(3050 / Math.max(2500, itemCost), behind ? 0.85 : 0.25)

  let macroBonus = 0
  if (currentItem) {
    if (slotIndex < 2 && (currentItem.uniqueGroups.includes('spellblade') ||
        ['eclipse', 'manamune', 'youmuus_ghostblade', 'liandrys_torment', 'stridebreaker', 'heartsteel'].includes(currentItem.id))) {
      macroBonus += 10 / (slotIndex + 1)
    }
    if (slotIndex === 0 && currentItem.id === 'rabadons_deathcap') {
      macroBonus -= jungle ? 115 : 420
    } else if (behind && slotIndex === 1 && currentItem.id === 'rabadons_deathcap') {
      macroBonus -= 45
    } else if (!jungle && slotIndex === 0 && currentItem.id === 'deaths_dance') {
      macroBonus -= 60
    }
    const armorPenItem = currentItem.uniqueGroups.includes('last_whisper')
    const magicPenItem = currentItem.uniqueGroups.includes('void_pen')
    const tankOpponent = profile(enemy) === 'tank'
    const purePctPen = (currentItem.stats.percentArmorPen ?? 0) > 0
    const pureMagicPen = (currentItem.stats.percentMagicPen ?? 0) >= 0.3
    // Pure % armor/magic pen waits for Slot 3 or tank lanes; Black Cleaver & Bloodletter's shred are valid bruiser cores.
    if (!jungle && armorPenItem && purePctPen && !tankOpponent) {
      macroBonus -= [350, 280, 140][slotIndex]
    } else if (slotIndex < 2 && magicPenItem && pureMagicPen && !tankOpponent) {
      macroBonus -= slotIndex === 0 ? 220 : 50
    } else if (!jungle && slotIndex === 0 && pureMagicPen) {
      macroBonus -= 100
    }
    if (!jungle && currentItem.id === 'hullbreaker' && ['fighter', 'diver'].includes(kind)) {
      macroBonus += 10
    }
    if (currentItem.id === 'rylais_crystal_scepter' && ['singed', 'mordekaiser'].includes(c.id)) {
      macroBonus += 14
    }
    if (jungle && currentItem.id === 'youmuus_ghostblade') {
      macroBonus += 12
    }
  }

  if (!jungle) {
    // Unlike personal penetration, resistance shred also helps allied damage.
    macroBonus += items.reduce((sum, { stats }) => sum + 2.5 *
      (target.armor * (stats.percentArmorReduction ?? 0) + target.mr * (stats.percentMagicReduction ?? 0)), 0)
  }

  let defensePenalty = 0
  if (finishedMeleeCore && !items.some(i => i.passives?.some(p =>
    ['lifelineShield', 'stasisSurvival', 'ignorePain', 'bonusAdPctOfBaseAd'].includes(p.type)))) {
    const defensiveStats = items.reduce((sum, { stats }) =>
      sum + (stats.hp ?? 0) + 8 * ((stats.armor ?? 0) + (stats.mr ?? 0)), 0)
    defensePenalty = 1.5 * Math.max(0, 300 - defensiveStats)
  }

  return (offenseScore + sustainScore * sustainWeight) * goldTempo + durabilityScore + macroBonus - defensePenalty
}

/** Co-optimize Primary tree (Rows 1–3) + Secondary minor rune alongside the selected Keystone and 3-item core. */
export function optimizeRunePage(
  c: Champion,
  enemy: Champion,
  key: string,
  core: Item[],
  runes: Rune[],
  role: Role = 'Solo',
  behind = false,
  byId?: Map<string, Item>,
): { page: RunePage; score: number } {
  const baseline = resolveReactiveRunePage(c, enemy, key, core, runes)
  const itemMap = byId ?? new Map<string, Item>()
  const evalCore = core.map((item, idx) =>
    idx === 0 && item.id === 'manamune' ? itemMap.get('muramana') ?? item : item,
  )
  const target = laneTarget(enemy, 10, role === 'Solo' ? 1 : 0)
  const kind = profile(c)
  const jungle = role === 'Jungle'
  const minorIn = (tree: string, row: number) =>
    runes.filter(r => r.slot === 'minor' && r.tree === tree && r.row === row)

  const minorUtilityBonus = (ids: string[]) => {
    let bonus = 0
    if (ids.includes('demolish') && !jungle && ['fighter', 'tank', 'diver'].includes(kind)) bonus += 10
    if (ids.includes('botanist') && jungle) bonus += 8
    if (ids.includes('relentless_hunter') && jungle) bonus += 9
    if (ids.includes('perseverance') && (enemy.hardCCSlots?.length ?? 0) >= 2) bonus += 6
    if (ids.includes('manaflow_band') && (c.stats.mana?.base ?? 0) === 0) bonus -= 40
    if (ids.includes('courage_of_the_colossus') && c.hardCC === false) bonus -= 40
    if (ids.includes('cheap_shot') && c.hardCC === false) bonus -= 40
    if (ids.includes('sudden_impact') && !['Diver', 'Assassin', 'Skirmisher'].includes(c.subclass)) bonus -= 25
    if (kind === 'tank' && (ids.includes('eyeball_collector') || ids.includes('chain_assault'))) bonus -= 22
    if (c.id === 'singed' && (ids.includes('brutal') || ids.includes('legend_alacrity'))) bonus -= 25
    return bonus
  }

  let bestTreePage: { page: RunePage; score: number } | undefined
  for (const primaryTree of TREES) {
    // Coordinate-descent over Rows 1, 2, 3 within this tree so each tree runs in ~9 evals
    const row1 = minorIn(primaryTree, 1)
    const row2 = minorIn(primaryTree, 2)
    const row3 = minorIn(primaryTree, 3)
    if (!row1.length || !row2.length || !row3.length) continue
    let picks: [string, string, string] = [row1[0].id, row2[0].id, row3[0].id]
    for (let pass = 0; pass < 2; pass++) {
      for (const [rIdx, candidates] of [[0, row1], [1, row2], [2, row3]] as const) {
        let bestId = picks[rIdx]
        let bestRowScore = -Infinity
        for (const cand of candidates) {
          const nextIds: [string, string, string] = [...picks] as [string, string, string]
          nextIds[rIdx] = cand.id
          const candidatePage = { keystoneId: key, primaryIds: nextIds }
          const s = scoreEvaluation(c, enemy, evalCore, candidatePage, 10, target, role, behind, 1) +
            minorUtilityBonus(nextIds)
          if (s > bestRowScore) {
            bestRowScore = s
            bestId = cand.id
          }
        }
        picks[rIdx] = bestId
      }
    }

    // Best secondary rune from a different tree
    let bestSec: { tree: string; id: string; score: number } | undefined
    for (const secTree of TREES) {
      if (secTree === primaryTree) continue
      for (const sec of runes.filter(r => r.slot === 'minor' && r.tree === secTree)) {
        const candidatePage = { keystoneId: key, primaryIds: picks, secondaryId: sec.id }
        const s = scoreEvaluation(c, enemy, evalCore, candidatePage, 10, target, role, behind, 1) +
          minorUtilityBonus([...picks, sec.id])
        if (!bestSec || s > bestSec.score) {
          bestSec = { tree: secTree, id: sec.id, score: s }
        }
      }
    }
    const candScore = bestSec ? bestSec.score + (kind === 'tank' && primaryTree === 'Resolve' ? 36 : 0) : 0
    if (bestSec && (!bestTreePage || candScore > bestTreePage.score)) {
      bestTreePage = {
        page: {
          keystoneId: key,
          primaryTree,
          primaryIds: picks,
          secondaryTree: bestSec.tree,
          secondaryId: bestSec.id,
        },
        score: candScore,
      }
    }
  }
  return bestTreePage ?? { page: baseline, score: 0 }
}

function optimize(
  c: Champion,
  enemy: Champion,
  pool: Item[],
  runes: Rune[],
  byId: Map<string, Item>,
  role: Role = 'Solo',
  behind = false,
) {
  const kind = profile(c)
  const jungle = role === 'Jungle'
  const laneKeys = c.id === 'singed' ? ['phase_rush', 'conqueror']
    : c.id === 'mordekaiser' ? ['conqueror', 'phase_rush', 'first_strike']
    : c.id === 'dr_mundo' ? ['grasp_of_the_undying', 'guardian']
    : ['jax', 'camille', 'volibear', 'fiora'].includes(c.id) ? [...new Set(['grasp_of_the_undying', ...profiles[kind]])]
    : c.id === 'jayce' ? ['conqueror', 'first_strike', 'fleet_footwork', 'electrocute']
    : profiles[kind]
  const allowIceJungle = kind === 'tank' || ['Vanguard', 'Warden'].includes(c.subclass) ||
    (c.hardCC !== false && c.subclass === 'Juggernaut')
  const allowElectroJungle = ['Assassin', 'Burst', 'Diver', 'Artillery'].includes(c.subclass)
  const keystones = jungle
    ? [...new Set([...laneKeys, ...jungleKeystones, ...(allowElectroJungle ? ['electrocute'] : []), ...(allowIceJungle ? ['ice_overlord'] : [])])]
    : laneKeys
  const stages = [7, 10, 13].map((level, slot) => ({ level, target: laneTarget(enemy, level, jungle ? 0 : slot) }))
  const muramana = byId.get('muramana')

  const finalists: { score: number; key: string; items: Item[] }[] = []
  for (const key of keystones.filter(id => runes.some(r => r.slot === 'keystone' && r.id === id))) {
    const basePage = resolveReactiveRunePage(c, enemy, key, [], runes)
    let keyBest: { score: number; key: string; items: Item[] } | undefined
    function search(owned: Item[], score: number) {
      const slot = owned.length
      const { level, target } = stages[slot]
      for (const item of pool) {
        if (!canBuy(c, owned, item)) continue
        const next = [...owned, item]
        // Slot 1 Manamune stacks into Muramana by Slot 2/3 (level >= 10)
        const evalItems = next.map((it, idx) =>
          idx === 0 && it.id === 'manamune' && slot >= 1 && muramana ? muramana : it,
        )
        const total = score + scoreEvaluation(c, enemy, evalItems, basePage, level, target, role, behind, slot)
        if (slot < 2) search(next, total)
        else if (!keyBest || total > keyBest.score) keyBest = { score: total, key, items: next }
      }
    }
    search([], 0)
    if (keyBest) finalists.push(keyBest)
  }
  if (!finalists.length) throw new Error('No legal keystone and three-item core for ' + c.id)

  // Re-rank top keystone finalists with full co-optimized minor rune pages
  finalists.sort((a, b) => b.score - a.score)
  let bestJoint: { score: number; key: string; items: Item[]; runePage: RunePage } | undefined
  for (const cand of finalists.slice(0, 4)) {
    const solved = optimizeRunePage(c, enemy, cand.key, cand.items, runes, role, behind, byId)
    let jointScore = 0
    for (let slot = 0; slot < 3; slot++) {
      const prefix = cand.items.slice(0, slot + 1).map((it, idx) =>
        idx === 0 && it.id === 'manamune' && slot >= 1 && muramana ? muramana : it,
      )
      jointScore += scoreEvaluation(
        c,
        enemy,
        prefix,
        solved.page,
        stages[slot].level,
        stages[slot].target,
        role,
        behind,
        slot,
      )
    }
    if (!bestJoint || jointScore > bestJoint.score) {
      bestJoint = { score: jointScore, key: cand.key, items: cand.items, runePage: solved.page }
    }
  }
  return bestJoint!
}

export function buildMatchPlan({ role = 'Solo', championId, enemyLanerId, gameState, threats, data }: PlanInput): MatchPlan {
  const jungle = role === 'Jungle'
  const champion = (id: string) => {
    const found = data.champions.find(c => c.id === id)
    if (!found) throw new Error('Unknown champion: ' + id)
    return found
  }
  const c = champion(championId), enemy = champion(enemyLanerId)
  const byId = new Map(data.items.map(i => [i.id, i]))
  const choices = (ids: string[]) => ids.flatMap(id => byId.get(id) ?? [])
  const ap = usesAP(c) || c.id === 'kayle'
  const tank = profile(c) === 'tank'
  const behind = gameState === 'behind'
  const magic = magicShare(enemy) > 0.5
  const allIn = ['Diver', 'Assassin', 'Burst', 'Skirmisher'].includes(enemy.subclass) ||
    (data.matchupsWr.roles[role] ?? data.matchupsWr.roles.Solo)?.[c.id]?.hardCounters.some(x => x.championId === enemy.id && !enemy.isRanged)
  const defensive = behind || tank
  const heavyCC = (enemy.hardCCSlots?.length ?? 0) >= 2
  const tempoBoot = ap ? 'boots_of_mana' : ['Assassin', 'Diver'].includes(c.subclass) ? 'boots_of_dynamism' : 'ionian_boots'
  const bootId = jungle && !defensive && profile(c) !== 'ranged' ? tempoBoot : defensive ? (magic || heavyCC ? 'mercurys_treads' : 'plated_steelcaps')
    : ap ? 'boots_of_mana' : c.subclass === 'Artillery' ? 'boots_of_dynamism'
    : profile(c) === 'ranged' || ['yasuo', 'yone', 'tryndamere'].includes(c.id) ? 'berserkers_greaves' : 'ionian_boots'
  const boots = byId.get(bootId)
  if (!boots) throw new Error('Missing boots: ' + bootId)
  const upgradeItem = byId.get(tier3BootUpgrade[bootId])
  const quicksilver = byId.get('quicksilver_enchant')
  const bootUpgrade = heavyCC && !tank && quicksilver
    ? {
        id: quicksilver.id,
        name: quicksilver.name,
        cost: quicksilver.cost,
        reason: `Cleanse ${enemy.name}'s hard CC before upgrading ${boots.name}.`,
      }
    : upgradeItem
      ? {
          id: upgradeItem.id,
          name: upgradeItem.name,
          cost: upgradeItem.cost,
          reason: `Late-game Tier 3 upgrade from ${boots.name}.`,
        }
      : undefined

  const pool = choices(corePool(c, role))
  const best = optimize(c, enemy, pool, data.runes, byId, role, behind)
  const runePage = best.runePage
  const owned = [boots, ...best.items]
  const flexItems: MatchPlan['flexItems'] = []
  function addFlex(ids: string[], trigger: string) {
    if (flexItems.length >= 2) return
    const item = choices(ids).find(i => canBuy(c, owned, i))
    if (item) {
      owned.push(item)
      flexItems.push({ id: item.id, name: item.name, trigger })
    }
  }
  if (threats.heavyHealing) addFlex(ap ? ['morellonomicon'] : tank ? ['thornmail'] :
    ['mortal_reminder', 'chempunk_chainsword'], 'Reduce enemy healing')
  if (threats.heavyShields) addFlex([ap ? 'oceanids_trident' : 'serpents_fang'], 'Reduce enemy shields')
  if (threats.critCarries) addFlex(['randuins_omen'], 'Survive repeated critical strikes')
  if (threats.heavyTanks) addFlex(ap ? ['liandrys_torment'] :
    ['black_cleaver', 'seryldas_grudge', 'lord_dominiks_regards', 'blade_of_the_ruined_king', 'divine_sunderer'],
    'Fight high-health frontliners')
  for (const id of [magic ? 'force_of_nature' : ap ? 'zhonyas_hourglass' : tank ? 'thornmail' : 'deaths_dance', ...corePool(c, role), 'amaranths_twinguard']) {
    if (flexItems.length === 2) break
    if (!tank && ap && id === 'force_of_nature' && !behind) continue
    addFlex([id], behind ? 'Stabilize the side lane' : 'Extend the core against ' + enemy.name)
  }
  if (flexItems.length !== 2) throw new Error('Insufficient legal flex items')
  const invaded = behind && Boolean(allIn)
  const starter = jungle ? (invaded ? 'Ruby Crystal' : ap ? 'Amplifying Tome' : 'Long Sword') : behind && magic ? 'Null-Magic Mantle' : behind || allIn ? 'Ruby Crystal' :
    ap ? 'Amplifying Tome' : 'Long Sword'
  const reason = starter === 'Null-Magic Mantle' ? 'Resist the magic damage in the opening trade.'
    : starter === 'Ruby Crystal' ? 'Add health before the enemy commits.' : (jungle ? 'Speed up the first clear and add early gank damage.' : 'Increase lane damage from the first wave.')
  let [name, cost] = recallComponent[best.items[0].id] ?? [best.items[0].name, best.items[0].cost]
  if (behind && (!jungle || invaded)) {
    if (magic) [name, cost] = ['Negatron Cloak', 900]
    else if (threats.heavyHealing) [name, cost] = ['Bramble Vest', 1000]
    else [name, cost] = ['Chain Vest', 900]
  }
  const firstBack = {
    name,
    cost,
    reason: behind && (!jungle || invaded)
      ? 'Buy lane defense against ' + enemy.name + '.'
      : best.items[0].id === 'manamune'
        ? 'Stack Tear early so Manamune transforms into Muramana by Slot 2.'
        : 'Build toward ' + best.items[0].name + '.',
  }
  const named = ({ id, name }: Item) => ({ id, name })
  return {
    role,
    championId,
    enemyLanerId,
    gameState,
    runePage,
    starterItem: { name: starter, cost: 500, reason },
    firstBack,
    boots: named(boots),
    bootUpgrade,
    coreItems: best.items.map(named),
    flexItems,
    whyBullets: [
      best.items[0].id === 'manamune'
        ? 'Rush Manamune first to stack into Muramana by mid-game for massive Shock proc damage.'
        : 'Rush ' + best.items[0].name + (jungle ? ' for the first-clear and gank spike.' : ' for the level-seven lane spike.'),
      data.runes.find(r => r.id === best.key)!.name + ' + ' +
        (data.runes.find(r => r.id === runePage.primaryIds[0])?.name ?? runePage.primaryTree) +
        ' pairs with ' + best.items[0].name + ' for ' +
        (profile(c) === 'tank' ? 'engage survival.' : profile(c) === 'ranged' ? 'short lane trades.' : jungle ? 'gank skirmishes.' : 'lane skirmishes.'),
      'Against ' + enemy.name + ', open with ' + starter + '. ' + reason,
    ],
  }
}

export const buildBaronMatchPlan = (input: Omit<PlanInput, 'role'>) => buildMatchPlan({ ...input, role: 'Solo' })
