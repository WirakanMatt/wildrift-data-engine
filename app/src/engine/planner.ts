import { canBuy, isEngageMage, evaluateCombat, statAt, usesAP } from './math'
import type { Champion, Item, MatchPlan, PlanInput, Role, Rune, RunePage, TargetDummy } from './types'

const profiles = {
  fighter: ['conqueror', 'grasp_of_the_undying', 'lethal_tempo', 'empowerment'],
  diver: ['conqueror', 'grasp_of_the_undying', 'lethal_tempo', 'first_strike'],
  tank: ['grasp_of_the_undying', 'ice_overlord', 'guardian'],
  mage: ['conqueror', 'phase_rush', 'arcane_comet', 'electrocute', 'first_strike'],
  ranged: ['conqueror', 'first_strike', 'fleet_footwork', 'lethal_tempo', 'empowerment']
}
function profile(c: Champion): keyof typeof profiles {
  if (['jayce', 'gnar', 'teemo', 'kayle'].includes(c.id) || ['Artillery', 'Marksman'].includes(c.subclass)) return 'ranged'
  if (['dr_mundo', 'skarner'].includes(c.id) || ['Warden', 'Vanguard'].includes(c.subclass) || c.archetype.includes('Tank')) return 'tank'
  if (usesAP(c)) return 'mage'
  if (['Diver', 'Skirmisher', 'Assassin'].includes(c.subclass)) return 'diver'
  return 'fighter'
}

// Jungle tempo: extra keystones and clear/assassin items layered on the lane pools.
const jungleKeystones = ['conqueror', 'electrocute', 'first_strike', 'phase_rush', 'ice_overlord', 'fleet_footwork']
const jungleAssassinItems = ['duskblade_of_draktharr', 'stridebreaker', 'youmuus_ghostblade', 'eclipse']

function corePool(c: Champion, role: Role = 'Solo') {
  const base = lanePool(c)
  if (role !== 'Jungle' || profile(c) === 'tank') return base
  const extra = usesAP(c) ? [] : jungleAssassinItems
  return [...new Set([...base, ...extra])]
}
function lanePool(c: Champion) {
  if (c.id === 'urgot') return ['black_cleaver', 'steraks_gage', 'deaths_dance', 'seryldas_grudge', 'amaranths_twinguard', 'heartsteel', 'hullbreaker']
  if (c.id === 'dr_mundo') return ['heartsteel', 'warmogs_armor', 'titanic_hydra', 'sunfire_aegis',
    'hollow_radiance', 'amaranths_twinguard', 'force_of_nature', 'thornmail']
  if (c.id === 'singed') return ['rylais_crystal_scepter', 'riftmaker', 'liandrys_torment',
    'cosmic_drive', 'bloodletters_curse', 'dead_mans_plate', 'amaranths_twinguard']
  if (c.id === 'mordekaiser') return ['rylais_crystal_scepter', 'riftmaker', 'liandrys_torment',
    'cosmic_drive', 'bloodletters_curse', 'amaranths_twinguard']
  if (isEngageMage(c)) return ['infinity_orb', 'riftmaker', 'rabadons_deathcap', 'cosmic_drive', 'void_staff', 'bloodletters_curse']
  if (profile(c) === 'tank') return ['heartsteel', 'iceborn_gauntlet', 'sunfire_aegis', 'hollow_radiance',
    'unending_despair', 'warmogs_armor', 'titanic_hydra', 'amaranths_twinguard', 'force_of_nature']
  if (usesAP(c) || c.id === 'kayle') return ['dusk_and_dawn', 'lich_bane', 'nashors_tooth', 'riftmaker',
    'infinity_orb', 'rabadons_deathcap', 'cosmic_drive', 'void_staff']
  if (c.id === 'jayce') return ['youmuus_ghostblade', 'manamune', 'eclipse', 'seryldas_grudge', 'deaths_dance', 'spear_of_shojin']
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

// The published item catalog contains completed items only. These are shop prices,
// before subtracting the cost of any components the player already owns.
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

function magicShare(c: Champion) {
  if (c.damageProfile) return c.damageProfile.magic / Math.max(0.01, c.damageProfile.magic + c.damageProfile.physical)
  if (usesAP(c) || ['akali', 'malphite', 'gragas', 'kayle'].includes(c.id)) return 0.8
  const spells = (c.abilities ?? []).filter(a => a.base?.some(n => n > 0))
  return spells.length ? 0.8 * spells.filter(a => a.damageType === 'magic').length / spells.length : 0.15
}
function laneTarget(enemy: Champion, level: number): TargetDummy {
  const tank = profile(enemy) === 'tank'
  const brawler = ['Juggernaut', 'Diver'].includes(enemy.subclass)
  const slots = (level - 4) / 3
  const bonusHP = slots * (tank ? 340 : brawler ? 185 : 75)
  return { bonusHP, maxHP: statAt(enemy, level, 'hp') + bonusHP,
    armor: statAt(enemy, level, 'armor') + slots * (tank ? 34 : 6),
    mr: statAt(enemy, level, 'mr') + slots * (tank ? 14 : 3),
    incomingBurst: (600 + 130 * level) * (enemy.subclass === 'Assassin' ? 1.3 : 1),
    physicalShare: 1 - magicShare(enemy) }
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
  if (profile(c) === 'tank') return { keystoneId: key, primaryTree: 'Resolve', secondaryTree: 'Precision',
    primaryIds: [minor('Resolve', 1, 'unshakeable'), minor('Resolve', 2, defense), minor('Resolve', 3, 'overgrowth')],
    secondaryId: minor('Precision', 2, finisher) }
  return { keystoneId: key, primaryTree: 'Precision', secondaryTree: 'Resolve',
    primaryIds: [minor('Precision', 1, 'brutal'), minor('Precision', 2, finisher), minor('Precision', 3, legend)],
    secondaryId: minor('Resolve', 2, defense) }
}

// Window weights apply to damage per second so the ten-second window does
// not automatically dominate a short-trade champion's score.
const weights = { fighter: [0.15, 0.35, 0.5], diver: [0.3, 0.45, 0.25],
  tank: [0.2, 0.45, 0.35], mage: [0.35, 0.45, 0.2], ranged: [0.55, 0.3, 0.15] }
function optimize(c: Champion, enemy: Champion, pool: Item[], runes: Rune[], role: Role = 'Solo', behind = false) {
  const kind = profile(c)
  const jungle = role === 'Jungle'
  // Jungle favors 5s gank/skirmish burst over lane-style sustain.
  const [short, mid, long] = jungle ? [0.3, 0.5, 0.2] : weights[kind]
  const sustainWeight = (jungle ? 0.25 : 1) * (behind ? 1.25 : 1)
  const durabilityWeight = (kind === 'tank' ? 1.8 : 0.5) * (behind ? 1.65 : 1)
  const laneKeys = c.id === 'singed' ? ['phase_rush', 'conqueror']
    : c.id === 'mordekaiser' ? ['conqueror', 'phase_rush', 'first_strike']
    : c.id === 'dr_mundo' ? ['grasp_of_the_undying', 'guardian']
    : profiles[kind]
  const keystones = jungle ? [...new Set([...laneKeys, ...jungleKeystones])] : laneKeys
  const stages = [7, 10, 13].map(level => ({ level, target: laneTarget(enemy, level) }))
  let best: { score: number; key: string; items: Item[] } | undefined
  for (const key of keystones.filter(id => runes.some(r => r.slot === 'keystone' && r.id === id))) {
    function search(owned: Item[], score: number) {
      const slot = owned.length
      const { level, target } = stages[slot]
      for (const item of pool) {
        if (!canBuy(c, owned, item)) continue
        const next = [...owned, item]
        const m = evaluateCombat(c, level, next, { keystoneId: key }, target)
        const sustain = (short * m.shortTrade2s.healing / 2 + mid * m.skirmish5s.healing / 5 + long * m.extended10s.healing / 10)
        const offense = short * m.shortTrade2s.damage / 2 + mid * m.skirmish5s.damage / 5 + long * m.extended10s.damage / 10
        const durability = 0.035 * m.weightedEHP + 0.09 * m.hpAfterEnemyBurst
        let spike = 0
        if (slot < 2) {
          if (item.uniqueGroups.includes('spellblade') || (item.stats.hp && item.stats.abilityHaste) ||
              ['eclipse', 'manamune', 'youmuus_ghostblade', 'liandrys_torment'].includes(item.id)) spike += 10 / (slot + 1)
          if ((item.uniqueGroups.includes('last_whisper') || item.uniqueGroups.includes('void_pen')) &&
              profile(enemy) !== 'tank') spike -= 45 / (slot + 1)
        }
        const total = score + offense + sustain * sustainWeight + durability * durabilityWeight + spike
        if (slot < 2) search(next, total)
        else if (!best || total > best.score) best = { score: total, key, items: next }
      }
    }
    search([], 0)
  }
  if (!best) throw new Error('No legal keystone and three-item core for ' + c.id)
  return best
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
    : profile(c) === 'ranged' ? 'berserkers_greaves' : 'ionian_boots'
  const boots = byId.get(bootId)
  if (!boots) throw new Error('Missing boots: ' + bootId)
  const pool = choices(corePool(c, role))
  const best = optimize(c, enemy, pool, data.runes, role, behind)
  const runePage = resolveReactiveRunePage(c, enemy, best.key, best.items, data.runes)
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
  for (const id of [magic ? 'force_of_nature' : 'deaths_dance', ...corePool(c, role), 'amaranths_twinguard']) {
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
  const firstBack = { name, cost, reason: behind && (!jungle || invaded) ? 'Buy lane defense against ' + enemy.name + '.'
    : 'Build toward ' + best.items[0].name + '.' }
  const named = ({ id, name }: Item) => ({ id, name })
  return { role, championId, enemyLanerId, gameState, runePage, starterItem: { name: starter, cost: 500, reason },
    firstBack, boots: named(boots), coreItems: best.items.map(named), flexItems,
    whyBullets: ['Rush ' + best.items[0].name + (jungle ? ' for the first-clear and gank spike.' : ' for the level-seven lane spike.'),
      data.runes.find(r => r.id === best.key)!.name + ' pairs with ' + best.items[0].name +
        ' for ' + (profile(c) === 'tank' ? 'engage survival.' : profile(c) === 'ranged' ? 'short lane trades.' : jungle ? 'gank skirmishes.' : 'lane skirmishes.'),
      'Against ' + enemy.name + ', open with ' + starter + '. ' + reason] }
}

export const buildBaronMatchPlan = (input: PlanInput): MatchPlan => buildMatchPlan({ ...input, role: input.role ?? 'Solo' })
