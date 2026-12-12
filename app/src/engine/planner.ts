import { BARON_BUILD_DNA } from './baron_dna'
import { canBuy, evaluateCombat, isEngageMage, statAt, usesAP } from './math'
import type {
  AltBuildPlan, Champion, ComponentStep, CoreComponentOrder, EarlyRecall,
  Item, MatchPlan, PlanInput, Role, Rune, RunePage, TargetDummy,
} from './types'

const profiles = {
  fighter: ['conqueror', 'grasp_of_the_undying', 'lethal_tempo', 'empowerment'],
  diver: ['conqueror', 'grasp_of_the_undying', 'lethal_tempo', 'first_strike', 'electrocute'],
  tank: ['grasp_of_the_undying', 'ice_overlord', 'guardian'],
  mage: ['conqueror', 'phase_rush', 'arcane_comet', 'electrocute', 'first_strike'],
  ranged: ['conqueror', 'first_strike', 'fleet_footwork', 'lethal_tempo', 'empowerment'],
  enchanter: ['aery', 'guardian', 'arcane_comet', 'phase_rush'],
}

function profile(c: Champion): keyof typeof profiles {
  if (c.id === 'zyra') return 'mage'
  if (c.id === 'senna') return 'ranged'
  if (c.id === 'zilean' || (c.subclass === 'Enchanter' && c.id !== 'senna')) return 'enchanter'
  if (['jayce', 'gnar', 'teemo', 'kayle', 'akshan'].includes(c.id) || c.subclass === 'Marksman') return 'ranged'
  if (['dr_mundo', 'skarner'].includes(c.id) || ['Warden', 'Vanguard'].includes(c.subclass) || c.archetype.includes('Tank')) return 'tank'
  if (usesAP(c)) return 'mage'
  if (c.subclass === 'Artillery') return 'ranged'
  if (['Diver', 'Skirmisher', 'Assassin'].includes(c.subclass)) return 'diver'
  return 'fighter'
}

const isSupportEnchanter = (c: Champion) => profile(c) === 'enchanter' || ['karma', 'seraphine'].includes(c.id)
const isSupportTank = (c: Champion) => profile(c) === 'tank' || ['bard', 'rakan', 'thresh', 'blitzcrank', 'sett'].includes(c.id)

// Jungle tempo: extra keystones and clear/assassin items layered on the lane pools.
const jungleKeystones = ['conqueror', 'first_strike', 'phase_rush', 'fleet_footwork']
const jungleAssassinItems = ['duskblade_of_draktharr', 'stridebreaker', 'youmuus_ghostblade', 'eclipse']
const jungleAdAssassinPool = [
  'youmuus_ghostblade', 'duskblade_of_draktharr', 'eclipse', 'edge_of_night',
  'the_collector', 'seryldas_grudge', 'black_cleaver', 'deaths_dance',
]
const jungleMarksmanPool = [
  'trinity_force', 'the_collector', 'terminus', 'blade_of_the_ruined_king',
  'runaans_hurricane', 'infinity_edge', 'immortal_shieldbow', 'mortal_reminder',
]
const HEALING_THREAT_IDS = new Set([
  'aatrox', 'fiora', 'irelia', 'warwick', 'vladimir', 'dr_mundo', 'volibear', 'olaf',
  'nasus', 'swain', 'kayn_rhaast', 'tryndamere', 'sylas', 'mordekaiser', 'gwen',
  'vayne', 'kalista', 'briar', 'yone', 'yasuo',
])
const ANTI_HEAL_IDS = new Set(['thornmail', 'chempunk_chainsword', 'morellonomicon', 'mortal_reminder'])
// Exclude pure on-hit/split scalers like Gwen so heavyHealing stays flex unless explicitly AP bruiser.
const AP_BRUISER_IDS = new Set(['mordekaiser', 'rumble', 'sylas', 'singed', 'gragas', 'diana', 'lillia'])

function antiHealItemFor(c: Champion, role: Role): string {
  // Baron Kayle builds AD on-hit with Terminus occupying the penetration group.
  if (role === 'Solo' && c.id === 'kayle') return 'chempunk_chainsword'
  if (usesAP(c)) return 'morellonomicon'
  if (profile(c) === 'tank') return 'thornmail'
  if (['yasuo', 'yone', 'tryndamere'].includes(c.id) || profile(c) === 'ranged') return 'mortal_reminder'
  return 'chempunk_chainsword'
}

const STACKING_ITEMS = new Set(['heartsteel', 'rod_of_ages', 'manamune', 'archangels_staff'])

const midApControlPool = [
  'ludens_echo', 'malignance', 'blackfire_torch', 'archangels_staff', 'horizon_focus',
  'infinity_orb', 'rabadons_deathcap', 'void_staff', 'zhonyas_hourglass', 'liandrys_torment', 'cosmic_drive',
]
const midApAssassinPool = [
  'lich_bane', 'infinity_orb', 'zhonyas_hourglass', 'riftmaker',
  'rabadons_deathcap', 'void_staff', 'cosmic_drive', 'nashors_tooth',
]
const midAdAssassinPool = [
  'youmuus_ghostblade', 'duskblade_of_draktharr', 'eclipse', 'edge_of_night',
  'seryldas_grudge', 'the_collector', 'black_cleaver', 'deaths_dance',
]
const duoOnHitPool = [
  'blade_of_the_ruined_king', 'guinsoos_rageblade', 'terminus', 'runaans_hurricane',
  'wits_end', 'phantom_dancer', 'immortal_shieldbow', 'mortal_reminder', 'bloodthirster',
]
const duoTearPool = [
  'manamune', 'trinity_force', 'essence_reaver', 'seryldas_grudge',
  'immortal_shieldbow', 'bloodthirster', 'spear_of_shojin', 'infinity_edge',
]
const duoCasterPool = [
  'essence_reaver', 'the_collector', 'bloodthirster', 'infinity_edge',
  'immortal_shieldbow', 'navori_quickblades', 'lord_dominiks_regards', 'mortal_reminder',
]
const duoCritPool = [
  'bloodthirster', 'stormrazor', 'the_collector', 'infinity_edge', 'runaans_hurricane',
  'rapid_firecannon', 'phantom_dancer', 'navori_quickblades', 'immortal_shieldbow',
  'lord_dominiks_regards', 'mortal_reminder',
]
const supportEnchanterPool = [
  'harmonic_echo', 'ardent_censer', 'staff_of_flowing_waters', 'redemption',
  'echoes_of_helia', 'shurelyas_battlesong', 'imperial_mandate', 'diadem_of_songs', 'mikaels_blessing',
]
const supportTankPool = [
  'zekes_convergence', 'locket_of_the_iron_solari', 'knights_vow', 'redemption',
  'thornmail', 'amaranths_twinguard', 'force_of_nature', 'iceborn_gauntlet',
  'dead_mans_plate', 'unending_despair',
]
const supportMagePool = [
  'imperial_mandate', 'liandrys_torment', 'rylais_crystal_scepter', 'ludens_echo',
  'infinity_orb', 'morellonomicon', 'zhonyas_hourglass', 'malignance', 'horizon_focus',
]

// Patch 7.3h Baron Lane (Solo) tuning — see PLAN.md Ticket 10B + Hullbreaker / WR-exclusive pass.
const BARON_GLUTTON_IDS = new Set(['aatrox', 'ambessa', 'camille', 'darius', 'fiora', 'garen', 'olaf', 'renekton',
  'riven', 'irelia', 'jax', 'wukong', 'tryndamere', 'yasuo', 'yone', 'sett'])
const BARON_GRASP_IDS = new Set(['camille', 'gangplank', 'ksante', 'ornn', 'shen', 'sion', 'poppy', 'skarner', 'dr_mundo', 'chogath', 'malphite'])
const BARON_CONQUEROR_IDS = new Set(['aatrox', 'darius', 'olaf', 'renekton', 'riven', 'sett', 'mordekaiser', 'ambessa',
  'garen', 'jax', 'volibear'])
const BARON_AD_CASTERS = new Set(['aatrox', 'ambessa', 'darius', 'garen', 'jayce', 'riven', 'illaoi', 'urgot', 'pantheon', 'sion', 'ksante', 'nasus', 'smolder'])
const BARON_ONHIT_DUELISTS = new Set(['fiora', 'jax', 'irelia', 'renekton', 'kayle', 'tryndamere', 'viego', 'yasuo', 'yone', 'sett'])
const BARON_PURE_TANKS = new Set(['ksante', 'ornn', 'malphite', 'shen', 'poppy', 'sion', 'skarner', 'dr_mundo', 'chogath', 'nautilus'])
const BARON_AP_TANKS = new Set(['chogath', 'malphite', 'nautilus', 'gragas'])
const TANK_DEFAULT_POOL = ['heartsteel', 'iceborn_gauntlet', 'sunfire_aegis', 'hollow_radiance',
  'unending_despair', 'warmogs_armor', 'titanic_hydra', 'amaranths_twinguard', 'force_of_nature', 'mantle_of_the_twelfth_hour']

function baronPool(c: Champion): string[] | undefined {
  switch (c.id) {
    case 'jayce': return ['manamune', 'the_collector', 'mortal_reminder', 'lord_dominiks_regards', 'infinity_edge', 'immortal_shieldbow']
    case 'kayle': return ['blade_of_the_ruined_king', 'guinsoos_rageblade', 'terminus', 'wits_end', 'nashors_tooth']
    case 'jax': return ['dusk_and_dawn', 'blade_of_the_ruined_king', 'riftmaker', 'hullbreaker', 'steraks_gage', 'amaranths_twinguard']
    case 'volibear': return ['dusk_and_dawn', 'riftmaker', 'nashors_tooth', 'bloodletters_curse', 'amaranths_twinguard']
    case 'renekton': return ['blade_of_the_ruined_king', 'hullbreaker', 'black_cleaver', 'goredrinker', 'steraks_gage']
    case 'pantheon': return ['blade_of_the_ruined_king', 'hullbreaker', 'eclipse', 'black_cleaver', 'sundered_sky']
    case 'fiora': return ['trinity_force', 'hullbreaker', 'blade_of_the_ruined_king', 'black_cleaver', 'deaths_dance']
    case 'wukong': return ['trinity_force', 'sundered_sky', 'seryldas_grudge', 'black_cleaver']
    case 'ksante': return ['dawnshroud', 'thornmail', 'mantle_of_the_twelfth_hour', 'frozen_heart', 'amaranths_twinguard']
    case 'poppy': case 'shen': case 'skarner':
      return ['dawnshroud', 'mantle_of_the_twelfth_hour', 'yordle_trap', 'thornmail', 'amaranths_twinguard', ...TANK_DEFAULT_POOL.filter(id => id !== 'iceborn_gauntlet')]
    case 'sion': case 'ornn':
      return ['dawnshroud', 'mantle_of_the_twelfth_hour', 'thornmail', 'amaranths_twinguard', ...TANK_DEFAULT_POOL.filter(id => id !== 'iceborn_gauntlet')]
    case 'malphite':
      return ['dawnshroud', 'mantle_of_the_twelfth_hour', 'thornmail', 'amaranths_twinguard', 'heartsteel', 'sunfire_aegis', 'liandrys_torment']
    case 'dr_mundo': return ['heartsteel', 'titanic_hydra', 'overlords_bloodmail', 'mantle_of_the_twelfth_hour', 'warmogs_armor']
    case 'sett': return ['heartsteel', 'titanic_hydra', 'overlords_bloodmail', 'hullbreaker', 'mantle_of_the_twelfth_hour']
    case 'chogath': return ['rod_of_ages', 'riftmaker', 'bloodletters_curse', 'amaranths_twinguard', 'liandrys_torment']
    case 'gragas': return ['rod_of_ages', 'heartsteel', 'riftmaker', 'bloodletters_curse', 'liandrys_torment', 'dusk_and_dawn', 'lich_bane']
    case 'nautilus': return ['rod_of_ages', 'heartsteel', 'riftmaker', 'liandrys_torment', 'dawnshroud', 'amaranths_twinguard']
    case 'smolder': return ['essence_reaver', 'spear_of_shojin', 'trinity_force', 'mortal_reminder', 'rapid_firecannon', 'bloodthirster']
    default: return undefined
  }
}
function baronAltPool(c: Champion): string[] | undefined {
  switch (c.id) {
    case 'kayle': return ['nashors_tooth', 'dusk_and_dawn', 'rabadons_deathcap', 'riftmaker', 'infinity_orb']
    case 'jax': return ['trinity_force', 'blade_of_the_ruined_king', 'hullbreaker', 'steraks_gage', 'riftmaker']
    case 'volibear': return ['divine_sunderer', 'black_cleaver', 'trinity_force', 'steraks_gage']
    case 'sett': return ['hullbreaker', 'titanic_hydra', 'overlords_bloodmail', 'mantle_of_the_twelfth_hour']
    case 'pantheon': return ['eclipse', 'black_cleaver', 'sundered_sky', 'deaths_dance']
    default: return undefined
  }
}
function baronKeystones(c: Champion, enemy: Champion): string[] | undefined {
  if (c.id === 'akali') return ['electrocute', 'first_strike']
  if (c.id === 'vladimir') return ['phase_rush']
  if (['yasuo', 'yone'].includes(c.id)) return ['lethal_tempo']
  if (c.id === 'urgot') return ['empowerment']
  if (BARON_GRASP_IDS.has(c.id)) return ['grasp_of_the_undying', ...(profile(c) === 'tank' ? ['ice_overlord'] : [])]
  if (['fiora', 'wukong'].includes(c.id) && !enemy.isRanged) return ['grasp_of_the_undying', 'conqueror']
  if (BARON_CONQUEROR_IDS.has(c.id)) return ['conqueror']
  return undefined
}
/** Tree / rune constraints for Baron champions whose page is fixed by the audit. */
function baronRuneRules(c: Champion): { primary?: string[]; secondary?: string[]; secondaryIds?: string[]; bonus?: string[] } | undefined {
  if (c.id === 'akali') return { primary: ['Domination'], secondary: ['Resolve', 'Precision'], secondaryIds: ['overgrowth', 'triumph'],
    bonus: ['sudden_impact', 'eyeball_collector'] }
  if (c.id === 'vladimir') return { primary: ['Sorcery'], secondary: ['Resolve'], secondaryIds: ['overgrowth', 'second_wind'],
    bonus: ['nimbus_cloak', 'gathering_storm', 'transcendence'] }
  if (['yasuo', 'yone'].includes(c.id)) return { primary: ['Precision'], secondary: ['Resolve'], secondaryIds: ['bone_plating', 'second_wind', 'overgrowth'] }
  return undefined
}

function corePool(c: Champion, role: Role = 'Solo') {
  if (role === 'Solo') {
    const special = baronPool(c)
    if (special) return special
  }
  if (role === 'Jungle') {
    if (!usesAP(c) && (c.subclass === 'Assassin' || c.id === 'rengar')) {
      return [...jungleAdAssassinPool, ...(c.id === 'kayn_shadow' ? ['manamune'] : [])]
    }
    if (['kindred', 'graves'].includes(c.id)) return jungleMarksmanPool
  }
  if (role === 'Mid') {
    if (['galio', 'kayle'].includes(c.id)) return lanePool(c)
    if (c.id === 'akshan') return ['the_collector', 'blade_of_the_ruined_king', 'infinity_edge', 'bloodthirster', 'immortal_shieldbow', 'terminus', 'mortal_reminder', 'eclipse']
    if (usesAP(c) && c.subclass === 'Assassin') {
      return c.id === 'katarina'
        ? midApAssassinPool.filter(id => id !== 'lich_bane' && id !== 'nashors_tooth')
        : midApAssassinPool
    }
    if (usesAP(c)) return midApControlPool
    if (c.subclass === 'Assassin') return midAdAssassinPool
    return lanePool(c)
  }
  if (role === 'Duo') {
    if (['vayne', 'kalista', 'kogmaw', 'kai_sa', 'twitch', 'varus', 'ashe'].includes(c.id)) {
      return [...duoOnHitPool, ...(c.id === 'kai_sa' ? ['nashors_tooth', 'the_collector', 'infinity_edge'] : [])]
    }
    if (c.id === 'ezreal') {
      return ['manamune', 'trinity_force', 'divine_sunderer', 'seryldas_grudge', 'spear_of_shojin', 'bloodthirster', 'immortal_shieldbow', 'eclipse']
    }
    if (c.id === 'smolder') return duoTearPool
    if (['lucian', 'corki', 'miss_fortune', 'samira'].includes(c.id)) return duoCasterPool
    return duoCritPool.filter(id => !(id === 'runaans_hurricane' && ['jhin', 'draven'].includes(c.id)))
  }
  if (role === 'Support') {
    if (c.id === 'pyke') return ['youmuus_ghostblade', 'duskblade_of_draktharr', 'edge_of_night', 'seryldas_grudge', 'eclipse', 'deaths_dance']
    if (c.id === 'senna') return ['manamune', 'rapid_firecannon', 'mortal_reminder', 'the_collector', 'infinity_edge', 'black_cleaver', 'edge_of_night', 'immortal_shieldbow']
    if (isSupportEnchanter(c)) return supportEnchanterPool
    if (isSupportTank(c)) return supportTankPool
    return supportMagePool
  }
  const base = lanePool(c)
  if (role !== 'Jungle' || profile(c) === 'tank') return base
  const extra = usesAP(c) ? [] : [...jungleAssassinItems, ...(c.id === 'hecarim' || c.id === 'kayn_shadow' ? ['manamune'] : [])]
  return [...new Set([...base, ...extra])]
}

function lanePool(c: Champion) {
  if (c.id === 'ksante') return ['iceborn_gauntlet', 'unending_despair', 'amaranths_twinguard',
    'thornmail', 'sunfire_aegis', 'hollow_radiance', 'force_of_nature', 'warmogs_armor']
  if (c.id === 'galio') return ['rod_of_ages', 'hollow_radiance', 'iceborn_gauntlet',
    'riftmaker', 'amaranths_twinguard', 'infinity_orb', 'zhonyas_hourglass', 'liandrys_torment']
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
  edge_of_night: ['Serrated Dirk', 1000], the_collector: ['Serrated Dirk', 1000],
  chempunk_chainsword: ["Executioner's Calling", 800], morellonomicon: ['Oblivion Orb', 800],
  mortal_reminder: ["Executioner's Calling", 800],
  ludens_echo: ['Lost Chapter', 900], malignance: ['Lost Chapter', 900], blackfire_torch: ['Lost Chapter', 900],
  archangels_staff: ['Tear of the Goddess', 900], seraphs_embrace: ['Tear of the Goddess', 900],
  rod_of_ages: ['Catalyst of Aeons', 1100], horizon_focus: ['Hextech Alternator', 1100],
  zhonyas_hourglass: ['Fiendish Codex', 900],
  harmonic_echo: ['Lost Chapter', 900], ardent_censer: ['Fiendish Codex', 900],
  staff_of_flowing_waters: ['Fiendish Codex', 900], redemption: ["Kindlegem", 1000],
  echoes_of_helia: ['Bandleglass Mirror', 950], shurelyas_battlesong: ['Bandleglass Mirror', 950],
  imperial_mandate: ['Fiendish Codex', 900], diadem_of_songs: ['Tear of the Goddess', 900],
  mikaels_blessing: ['Negatron Cloak', 900], zekes_convergence: ['Glacial Buckler', 900],
  locket_of_the_iron_solari: ['Chain Vest', 900], knights_vow: ['Chain Vest', 900],
  guinsoos_rageblade: ['Recurve Bow', 1200], wits_end: ['Negatron Cloak', 900],
  phantom_dancer: ['Zeal', 1300], rapid_firecannon: ['Zeal', 1300],
  stormrazor: ['Pickaxe', 800], kraken_slayer: ['Pickaxe', 800], galeforce: ['Pickaxe', 800],
  essence_reaver: ["Caulfield's Warhammer", 1200], terminus: ['Pickaxe', 800],
  mantle_of_the_twelfth_hour: ["Giant's Belt", 1000], yordle_trap: ['Chain Vest', 900], dawnshroud: ['Chain Vest', 900],
}

const itemComponents: Record<string, ComponentStep[]> = {
  trinity_force: [{ name: 'Sheen', cost: 800 }, { name: 'Phage', cost: 1000 }],
  divine_sunderer: [{ name: 'Sheen', cost: 800 }, { name: 'Phage', cost: 1000 }],
  black_cleaver: [{ name: 'Phage', cost: 1000 }, { name: "Caulfield's Warhammer", cost: 1200 }],
  eclipse: [{ name: "Caulfield's Warhammer", cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  youmuus_ghostblade: [{ name: 'Serrated Dirk', cost: 1000 }, { name: "Caulfield's Warhammer", cost: 1200 }],
  duskblade_of_draktharr: [{ name: 'Serrated Dirk', cost: 1000 }, { name: "Caulfield's Warhammer", cost: 1200 }],
  edge_of_night: [{ name: 'Serrated Dirk', cost: 1000 }, { name: "Jaurim's Fist", cost: 1200 }],
  the_collector: [{ name: 'Serrated Dirk', cost: 1000 }, { name: 'Pickaxe', cost: 800 }],
  seryldas_grudge: [{ name: 'Last Whisper', cost: 1200 }, { name: "Caulfield's Warhammer", cost: 1200 }],
  mortal_reminder: [{ name: "Executioner's Calling", cost: 800 }, { name: 'Last Whisper', cost: 1200 }],
  lord_dominiks_regards: [{ name: 'Last Whisper', cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  chempunk_chainsword: [{ name: "Executioner's Calling", cost: 800 }, { name: "Jaurim's Fist", cost: 1200 }],
  thornmail: [{ name: 'Bramble Vest', cost: 1000 }, { name: 'Chain Vest', cost: 900 }],
  morellonomicon: [{ name: 'Oblivion Orb', cost: 800 }, { name: 'Blasting Wand', cost: 800 }],
  riftmaker: [{ name: 'Haunting Guise', cost: 1300 }, { name: 'Fiendish Codex', cost: 900 }],
  liandrys_torment: [{ name: 'Haunting Guise', cost: 1300 }, { name: 'Blasting Wand', cost: 800 }],
  bloodletters_curse: [{ name: 'Haunting Guise', cost: 1300 }, { name: 'Fiendish Codex', cost: 900 }],
  infinity_orb: [{ name: 'Hextech Alternator', cost: 1100 }, { name: 'Blasting Wand', cost: 800 }],
  rabadons_deathcap: [{ name: 'Needlessly Large Rod', cost: 1400 }, { name: 'Needlessly Large Rod', cost: 1400 }],
  void_staff: [{ name: 'Void Amethyst', cost: 1000 }, { name: 'Blasting Wand', cost: 800 }],
  lich_bane: [{ name: 'Sheen', cost: 800 }, { name: 'Hextech Alternator', cost: 1100 }],
  dusk_and_dawn: [{ name: 'Sheen', cost: 800 }, { name: 'Blasting Wand', cost: 800 }],
  nashors_tooth: [{ name: 'Blasting Wand', cost: 800 }, { name: 'Fiendish Codex', cost: 900 }],
  cosmic_drive: [{ name: 'Fiendish Codex', cost: 900 }, { name: 'Blasting Wand', cost: 800 }],
  rylais_crystal_scepter: [{ name: 'Blasting Wand', cost: 800 }, { name: "Giant's Belt", cost: 1000 }],
  zhonyas_hourglass: [{ name: 'Fiendish Codex', cost: 900 }, { name: 'Chain Vest', cost: 900 }],
  heartsteel: [{ name: "Giant's Belt", cost: 1000 }, { name: "Giant's Belt", cost: 1000 }],
  sunfire_aegis: [{ name: "Bami's Cinder", cost: 1200 }, { name: 'Chain Vest', cost: 900 }],
  hollow_radiance: [{ name: "Bami's Cinder", cost: 1200 }, { name: 'Negatron Cloak', cost: 900 }],
  iceborn_gauntlet: [{ name: 'Sheen', cost: 800 }, { name: 'Chain Vest', cost: 900 }],
  amaranths_twinguard: [{ name: 'Chain Vest', cost: 900 }, { name: 'Negatron Cloak', cost: 900 }],
  force_of_nature: [{ name: 'Negatron Cloak', cost: 900 }, { name: "Giant's Belt", cost: 1000 }],
  unending_despair: [{ name: 'Chain Vest', cost: 900 }, { name: "Giant's Belt", cost: 1000 }],
  warmogs_armor: [{ name: "Giant's Belt", cost: 1000 }, { name: "Giant's Belt", cost: 1000 }],
  titanic_hydra: [{ name: "Giant's Belt", cost: 1000 }, { name: "Jaurim's Fist", cost: 1200 }],
  deaths_dance: [{ name: "Caulfield's Warhammer", cost: 1200 }, { name: 'Chain Vest', cost: 900 }],
  steraks_gage: [{ name: "Jaurim's Fist", cost: 1200 }, { name: "Giant's Belt", cost: 1000 }],
  sundered_sky: [{ name: "Caulfield's Warhammer", cost: 1200 }, { name: "Jaurim's Fist", cost: 1200 }],
  spear_of_shojin: [{ name: "Jaurim's Fist", cost: 1200 }, { name: "Caulfield's Warhammer", cost: 1200 }],
  stridebreaker: [{ name: 'Phage', cost: 1000 }, { name: 'Pickaxe', cost: 800 }],
  goredrinker: [{ name: 'Phage', cost: 1000 }, { name: "Caulfield's Warhammer", cost: 1200 }],
  hullbreaker: [{ name: 'Phage', cost: 1000 }, { name: "Jaurim's Fist", cost: 1200 }],
  blade_of_the_ruined_king: [{ name: 'Vampiric Scepter', cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  bloodthirster: [{ name: 'Vampiric Scepter', cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  immortal_shieldbow: [{ name: 'Vampiric Scepter', cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  infinity_edge: [{ name: 'Pickaxe', cost: 800 }, { name: 'Pickaxe', cost: 800 }],
  manamune: [{ name: 'Tear of the Goddess', cost: 900 }, { name: "Caulfield's Warhammer", cost: 1200 }],
  terminus: [{ name: 'Pickaxe', cost: 800 }, { name: 'Vampiric Scepter', cost: 1200 }],
  runaans_hurricane: [{ name: 'Pickaxe', cost: 800 }],
  essence_reaver: [{ name: "Caulfield's Warhammer", cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  navori_quickblades: [{ name: "Caulfield's Warhammer", cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  dead_mans_plate: [{ name: 'Chain Vest', cost: 900 }, { name: "Giant's Belt", cost: 1000 }],
  ludens_echo: [{ name: 'Lost Chapter', cost: 900 }, { name: 'Hextech Alternator', cost: 1100 }],
  malignance: [{ name: 'Lost Chapter', cost: 900 }, { name: 'Fiendish Codex', cost: 900 }],
  blackfire_torch: [{ name: 'Lost Chapter', cost: 900 }, { name: 'Blasting Wand', cost: 800 }],
  archangels_staff: [{ name: 'Tear of the Goddess', cost: 900 }, { name: 'Lost Chapter', cost: 900 }],
  seraphs_embrace: [{ name: 'Tear of the Goddess', cost: 900 }, { name: 'Lost Chapter', cost: 900 }],
  rod_of_ages: [{ name: 'Catalyst of Aeons', cost: 1100 }, { name: 'Blasting Wand', cost: 800 }],
  horizon_focus: [{ name: 'Hextech Alternator', cost: 1100 }, { name: 'Fiendish Codex', cost: 900 }],
  harmonic_echo: [{ name: 'Lost Chapter', cost: 900 }, { name: 'Fiendish Codex', cost: 900 }],
  ardent_censer: [{ name: 'Fiendish Codex', cost: 900 }, { name: 'Aether Wisp', cost: 950 }],
  staff_of_flowing_waters: [{ name: 'Fiendish Codex', cost: 900 }, { name: 'Aether Wisp', cost: 950 }],
  redemption: [{ name: 'Kindlegem', cost: 1000 }, { name: 'Forbidden Idol', cost: 800 }],
  echoes_of_helia: [{ name: 'Bandleglass Mirror', cost: 950 }, { name: 'Fiendish Codex', cost: 900 }],
  shurelyas_battlesong: [{ name: 'Bandleglass Mirror', cost: 950 }, { name: 'Kindlegem', cost: 1000 }],
  imperial_mandate: [{ name: 'Fiendish Codex', cost: 900 }, { name: 'Kindlegem', cost: 1000 }],
  diadem_of_songs: [{ name: 'Tear of the Goddess', cost: 900 }, { name: 'Lost Chapter', cost: 900 }],
  mikaels_blessing: [{ name: 'Negatron Cloak', cost: 900 }, { name: 'Forbidden Idol', cost: 800 }],
  zekes_convergence: [{ name: 'Glacial Buckler', cost: 900 }, { name: 'Negatron Cloak', cost: 900 }],
  locket_of_the_iron_solari: [{ name: 'Chain Vest', cost: 900 }, { name: 'Negatron Cloak', cost: 900 }],
  knights_vow: [{ name: 'Chain Vest', cost: 900 }, { name: 'Kindlegem', cost: 1000 }],
  guinsoos_rageblade: [{ name: 'Recurve Bow', cost: 1200 }, { name: 'Pickaxe', cost: 800 }],
  wits_end: [{ name: 'Negatron Cloak', cost: 900 }, { name: 'Recurve Bow', cost: 1200 }],
  phantom_dancer: [{ name: 'Zeal', cost: 1300 }, { name: 'Pickaxe', cost: 800 }],
  rapid_firecannon: [{ name: 'Zeal', cost: 1300 }, { name: 'Pickaxe', cost: 800 }],
  stormrazor: [{ name: 'Pickaxe', cost: 800 }, { name: 'Zeal', cost: 1300 }],
  kraken_slayer: [{ name: 'Pickaxe', cost: 800 }, { name: 'Recurve Bow', cost: 1200 }],
  galeforce: [{ name: 'Pickaxe', cost: 800 }, { name: 'Zeal', cost: 1300 }],
}

const ANTI_HEAL_COMPONENTS = new Set(['Bramble Vest', "Executioner's Calling", 'Oblivion Orb'])
const DEFENSIVE_SAFETY_COMPONENTS = new Set([
  "Giant's Belt", 'Phage', "Jaurim's Fist", 'Haunting Guise', 'Catalyst of Aeons',
  'Tear of the Goddess', 'Chain Vest', 'Negatron Cloak', 'Vampiric Scepter', "Bami's Cinder",
])
const OFFENSIVE_TEMPO_COMPONENTS = new Set([
  'Sheen', 'Serrated Dirk', "Caulfield's Warhammer", 'Pickaxe', 'Hextech Alternator',
  'Blasting Wand', 'Fiendish Codex', 'Needlessly Large Rod', 'Lost Chapter', 'Last Whisper', 'Void Amethyst',
])

function buildItemComponents(
  item: Item,
  ctx: { behind: boolean; magic: boolean; allIn: boolean; poke: boolean; needsAntiHeal: boolean },
): ComponentStep[] {
  const base = itemComponents[item.id] ?? [{
    name: recallComponent[item.id]?.[0] ?? item.name,
    cost: recallComponent[item.id]?.[1] ?? item.cost,
  }]
  if (base.length <= 1) return [...base]
  const safeFirst = ctx.behind || ctx.allIn || ctx.poke
  const priorityOf = (name: string) => {
    if (ctx.needsAntiHeal && ANTI_HEAL_COMPONENTS.has(name)) return -10
    if (name === 'Negatron Cloak') return ctx.magic ? -5 : 5
    if (name === 'Chain Vest' || name === 'Bramble Vest') return ctx.magic ? 5 : -5
    if (safeFirst) return DEFENSIVE_SAFETY_COMPONENTS.has(name) ? 0 : 3
    return OFFENSIVE_TEMPO_COMPONENTS.has(name) ? 0 : 3
  }
  return [...base].sort((a, b) => priorityOf(a.name) - priorityOf(b.name))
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
  enchanter: [0.35, 0.45, 0.2],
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
  antiHealTargetId?: string,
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
  const sustainWeight = role === 'Support' && isSupportEnchanter(c)
    ? 1.6 * (behind ? 1.25 : 1)
    : (jungle ? 0.25 : 0.85) * (behind ? 1.35 : 1)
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
    if (['ezreal', 'smolder'].includes(c.id) && slotIndex === 0 && currentItem.id === 'manamune') {
      macroBonus += 260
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
    // Pure % armor/magic pen waits for Slot 3 or tank lanes; Black Cleaver & Bloodletter's shred are valid Slot 2-3 bruiser cores.
    if (!jungle && armorPenItem && purePctPen && !tankOpponent) {
      macroBonus -= [500, 450, 140][slotIndex]
    } else if (slotIndex < 2 && magicPenItem && pureMagicPen && !tankOpponent) {
      macroBonus -= slotIndex === 0 ? 220 : 50
    } else if (!jungle && slotIndex === 0 && pureMagicPen) {
      macroBonus -= 100
    }
    if (!jungle && slotIndex === 0 && currentItem.id === 'bloodletters_curse') {
      macroBonus -= 220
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
    if (jungle && kind === 'tank' && !usesAP(enemy) && magicShare(enemy) < 0.45 &&
        ['force_of_nature', 'hollow_radiance'].includes(currentItem.id)) {
      macroBonus -= 500
    }
    if (slotIndex === 0 && currentItem.id === 'infinity_edge' && c.id !== 'tryndamere') {
      macroBonus -= 220
    }
    if (STACKING_ITEMS.has(currentItem.id) && slotIndex > 0) {
      macroBonus -= 350
    }
    if (role === 'Support' && isSupportTank(c)) {
      if (['zekes_convergence', 'locket_of_the_iron_solari', 'knights_vow', 'redemption'].includes(currentItem.id)) {
        macroBonus += slotIndex < 2 ? 120 : 40
      } else if (slotIndex === 0 && ['iceborn_gauntlet', 'force_of_nature', 'amaranths_twinguard'].includes(currentItem.id)) {
        macroBonus -= 180
      }
    }
    if (antiHealTargetId && slotIndex >= 1 && currentItem.id === antiHealTargetId) {
      macroBonus += 500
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
    idx === 0 && item.id === 'manamune' ? itemMap.get('muramana') ?? item
      : idx === 0 && item.id === 'archangels_staff' ? itemMap.get('seraphs_embrace') ?? item
      : item,
  )
  const target = laneTarget(enemy, 10, role === 'Solo' ? 1 : 0)
  const kind = profile(c)
  const jungle = role === 'Jungle'
  const fixedRules = role === 'Solo' ? baronRuneRules(c) : undefined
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
    // Melee Baron bruisers/tanks fight below 70% HP, so Absolute Focus never pays off.
    if (role === 'Solo' && (!c.isRanged || ['urgot', 'jayce'].includes(c.id)) && ids.includes('absolute_focus')) bonus -= 10000
    for (const id of fixedRules?.bonus ?? []) if (ids.includes(id)) bonus += 60
    return bonus
  }

  let bestTreePage: { page: RunePage; score: number } | undefined
  for (const primaryTree of TREES) {
    if (fixedRules?.primary && !fixedRules.primary.includes(primaryTree)) continue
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
      if (fixedRules?.secondary && !fixedRules.secondary.includes(secTree)) continue
      for (const sec of runes.filter(r => r.slot === 'minor' && r.tree === secTree &&
          (!fixedRules?.secondaryIds || fixedRules.secondaryIds.includes(r.id)))) {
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
  antiHealTargetId?: string,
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
  const baronKeys = role === 'Solo' ? baronKeystones(c, enemy) : undefined
  const keystones = baronKeys ?? (role === 'Duo'
    ? (c.id === 'samira' ? ['conqueror', 'fleet_footwork', 'empowerment']
        : c.id === 'jhin' ? ['fleet_footwork', 'first_strike', 'empowerment']
        : c.id === 'caitlyn' ? ['lethal_tempo', 'fleet_footwork', 'first_strike', 'empowerment']
        : ['ezreal', 'smolder', 'corki'].includes(c.id) ? ['conqueror', 'first_strike', 'empowerment', 'fleet_footwork']
        : ['lucian', 'miss_fortune', 'draven'].includes(c.id) ? ['empowerment', 'conqueror', 'first_strike', 'fleet_footwork']
        : ['lethal_tempo', 'fleet_footwork', 'empowerment'])
    : role === 'Support'
      ? (isSupportEnchanter(c) ? ['aery', 'guardian', 'arcane_comet']
          : c.id === 'pyke' ? ['ice_overlord', 'electrocute', 'first_strike']
          : c.id === 'senna' ? ['fleet_footwork', 'empowerment', 'grasp_of_the_undying', 'first_strike']
          : isSupportTank(c) ? ['guardian', 'ice_overlord', 'grasp_of_the_undying']
          : ['arcane_comet', 'aery', 'electrocute', 'first_strike'])
      : jungle
        ? [...new Set([...laneKeys, ...jungleKeystones, ...(allowElectroJungle ? ['electrocute'] : []), ...(allowIceJungle ? ['ice_overlord'] : [])])]
        : laneKeys)
  const stages = [7, 10, 13].map((level, slot) => ({ level, target: laneTarget(enemy, level, jungle ? 0 : slot) }))
  const muramana = byId.get('muramana')
  const seraphs = byId.get('seraphs_embrace')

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
        // Slot 1 Tear items stack into Muramana / Seraph's by Slot 2/3 (level >= 10)
        const evalItems = next.map((it, idx) =>
          idx === 0 && it.id === 'manamune' && slot >= 1 && muramana ? muramana
            : idx === 0 && it.id === 'archangels_staff' && slot >= 1 && seraphs ? seraphs
            : it,
        )
        const total = score + scoreEvaluation(
          c, enemy, evalItems, basePage, level, target, role, behind, slot, antiHealTargetId,
        )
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
  const ranked: { score: number; key: string; items: Item[]; runePage: RunePage }[] = []
  for (const cand of finalists.slice(0, 4)) {
    const solved = optimizeRunePage(c, enemy, cand.key, cand.items, runes, role, behind, byId)
    let jointScore = 0
    for (let slot = 0; slot < 3; slot++) {
      const prefix = cand.items.slice(0, slot + 1).map((it, idx) =>
        idx === 0 && it.id === 'manamune' && slot >= 1 && muramana ? muramana
          : idx === 0 && it.id === 'archangels_staff' && slot >= 1 && seraphs ? seraphs
          : it,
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
        antiHealTargetId,
      )
    }
    ranked.push({ score: jointScore, key: cand.key, items: cand.items, runePage: solved.page })
  }
  ranked.sort((a, b) => b.score - a.score)
  const best = ranked[0]
  const runnerUp = ranked.slice(1).find(r => r.key !== best.key || r.items[0].id !== best.items[0].id) ?? ranked[1]
  return { best, runnerUp }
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
  // Baron Kayle defaults to the AD on-hit build (AP is the altBuild).
  const ap = (usesAP(c) || c.id === 'kayle') && !(role === 'Solo' && c.id === 'kayle')
  const tank = profile(c) === 'tank'
  const behind = gameState === 'behind'
  const magic = magicShare(enemy) > 0.5
  const allIn = ['Diver', 'Assassin', 'Burst', 'Skirmisher'].includes(enemy.subclass) ||
    (data.matchupsWr.roles[role] ?? data.matchupsWr.roles.Solo)?.[c.id]?.hardCounters.some(x => x.championId === enemy.id && !enemy.isRanged)
  const defensive = behind || tank
  const heavyCC = (enemy.hardCCSlots?.length ?? 0) >= 2
  const tempoBoot = ap ? 'boots_of_mana' : ['Assassin', 'Diver'].includes(c.subclass) ? 'boots_of_dynamism' : 'ionian_boots'
  const baronDna = role === 'Solo' ? BARON_BUILD_DNA[c.id] : undefined
  const bootId = role === 'Support'
    ? (isSupportTank(c) ? (magic || heavyCC ? 'mercurys_treads' : 'plated_steelcaps')
        : isSupportEnchanter(c) ? 'ionian_boots'
        : ['pyke', 'senna'].includes(c.id) ? (behind ? 'ionian_boots' : 'boots_of_dynamism')
        : 'boots_of_mana')
    : role === 'Duo'
      ? (behind && (magic || allIn || heavyCC) ? (magic || heavyCC ? 'mercurys_treads' : 'plated_steelcaps')
          : c.id === 'jhin' ? 'boots_of_dynamism'
          : ['ezreal', 'smolder'].includes(c.id) ? 'ionian_boots'
          : ['samira', 'draven', 'lucian'].includes(c.id) ? 'gluttonous_greaves'
          : 'berserkers_greaves')
      : baronDna && !defensive ? baronDna.bootsAhead
      : role === 'Solo' && !defensive && BARON_GLUTTON_IDS.has(c.id) ? 'gluttonous_greaves'
      : role === 'Solo' && !defensive && c.id === 'kayle' ? 'berserkers_greaves'
      : jungle && !defensive && profile(c) !== 'ranged' ? tempoBoot : defensive ? (magic || heavyCC ? 'mercurys_treads' : 'plated_steelcaps')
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

  const needsAntiHeal = threats.heavyHealing || HEALING_THREAT_IDS.has(enemy.id)
  const antiHealCoreEligible = needsAntiHeal && (['tank', 'fighter', 'diver'].includes(profile(c)) || AP_BRUISER_IDS.has(c.id))
  const antiHealTargetId = antiHealCoreEligible ? antiHealItemFor(c, role) : undefined
  const basePoolIds = corePool(c, role)
  const poolIds = antiHealTargetId && !basePoolIds.includes(antiHealTargetId)
    ? [...basePoolIds, antiHealTargetId]
    : basePoolIds
  const pool = choices(poolIds)

  let best: { score: number; key: string; items: Item[]; runePage: RunePage }
  let runnerUp: { score: number; key: string; items: Item[]; runePage: RunePage } | undefined

  if (baronDna) {
    // Dummy-free Baron Lane Build DNA path: construct core, alt, and reactive runes from kit DNA.
    const resolveDnaItems = (ids: [string, string, string], injectAntiHeal: boolean): Item[] => {
      const picked = choices(ids)
      if (picked.length !== 3) throw new Error('Invalid Baron DNA core for ' + c.id)
      if (injectAntiHeal && antiHealTargetId && !picked.some(i => ANTI_HEAL_IDS.has(i.id))) {
        const gw = byId.get(antiHealTargetId)
        if (gw) {
          if (canBuy(c, [picked[0], picked[1]], gw)) return [picked[0], picked[1], gw]
          if (canBuy(c, [picked[0]], gw) && canBuy(c, [picked[0], gw], picked[2])) return [picked[0], gw, picked[2]]
        }
      }
      return picked
    }
    const resolveDnaRunes = (key: string, coreItems: Item[]): RunePage => {
      const rules = baronRuneRules(c)
      if (!rules) return resolveReactiveRunePage(c, enemy, key, coreItems, data.runes)
      const minor = (tree: string, row: number, preferred: string[]) => {
        const rowRunes = data.runes.filter(r => r.slot === 'minor' && r.tree === tree && r.row === row)
        return (preferred.map(id => rowRunes.find(r => r.id === id)).find(Boolean) ?? rowRunes[0])!.id
      }
      const pTree = rules.primary?.[0] ?? 'Precision'
      const sTree = rules.secondary?.[0] ?? 'Resolve'
      const poke = enemy.isRanged || profile(enemy) === 'ranged'
      const pref = rules.bonus ?? []
      const primaryIds: [string, string, string] = [
        minor(pTree, 1, pref),
        minor(pTree, 2, pref),
        minor(pTree, 3, pref),
      ]
      const secCandidates = data.runes.filter(r => r.slot === 'minor' && r.tree === sTree &&
        (!rules.secondaryIds || rules.secondaryIds.includes(r.id)))
      const secPreferred = poke ? 'second_wind' : 'bone_plating'
      const secondaryId = (secCandidates.find(r => r.id === secPreferred) ?? secCandidates[0])!.id
      return { keystoneId: key, primaryTree: pTree, primaryIds, secondaryTree: sTree, secondaryId }
    }
    const coreItems = resolveDnaItems(behind ? baronDna.coreBehind : baronDna.coreAhead, true)
    const altItems = resolveDnaItems(baronDna.altCore, false)
    best = {
      score: 0,
      key: baronDna.keystone,
      items: coreItems,
      runePage: resolveDnaRunes(baronDna.keystone, coreItems),
    }
    runnerUp = {
      score: 0,
      key: baronDna.keystone,
      items: altItems,
      runePage: resolveDnaRunes(baronDna.keystone, altItems),
    }
  } else {
    const solved = optimize(c, enemy, pool, data.runes, byId, role, behind, antiHealTargetId)
    best = solved.best
    runnerUp = solved.runnerUp
    const altIds = role === 'Solo' ? baronAltPool(c) : undefined
    if (altIds) {
      const alt = optimize(c, enemy, choices(altIds), data.runes, byId, role, behind, antiHealTargetId).best
      if (alt.items.map(i => i.id).join() !== best.items.map(i => i.id).join()) runnerUp = alt
    }
    if (!runnerUp && role === 'Solo') {
      // Single-keystone Baron pages still get an alternative core (without the Slot 1 item).
      const altPool = pool.filter(i => i.id !== best.items[0].id)
      if (altPool.length >= 3) runnerUp = optimize(c, enemy, altPool, data.runes, byId, role, behind, antiHealTargetId).best
    }
  }
  const runePage = best.runePage
  const owned = [boots, ...best.items]
  const flexItems: MatchPlan['flexItems'] = []
  function addFlex(ids: string[], trigger: string) {
    if (flexItems.length >= 2) return
    // Stacking items only pay off when bought early; never recommend them as late flex slots.
    const item = choices(ids).find(i => !STACKING_ITEMS.has(i.id) && canBuy(c, owned, i))
    if (item) {
      owned.push(item)
      flexItems.push({ id: item.id, name: item.name, trigger })
    }
  }
  if (threats.heavyHealing && !owned.some(i => ANTI_HEAL_IDS.has(i.id))) {
    addFlex([antiHealItemFor(c, role)], 'Reduce enemy healing')
  }
  if (threats.heavyShields) {
    const shieldResponse = role === 'Support' && isSupportEnchanter(c)
      ? ['oceanids_trident', 'imperial_mandate', 'redemption']
      : [ap ? 'oceanids_trident' : 'serpents_fang']
    addFlex(shieldResponse, 'Reduce enemy shields')
  }
  if (threats.critCarries) {
    const critResponse = !ap && (tank || !c.isRanged && ['fighter', 'diver'].includes(profile(c)))
      ? ['randuins_omen', 'frozen_heart', 'deaths_dance']
      : ap
        ? (role === 'Support' && isSupportEnchanter(c)
            ? ['locket_of_the_iron_solari', 'redemption', 'mikaels_blessing']
            : ['zhonyas_hourglass', 'cosmic_drive'])
        : role === 'Duo' || profile(c) === 'ranged'
          ? ['immortal_shieldbow', 'bloodthirster', 'guardian_angel']
          : ['randuins_omen', 'frozen_heart', 'deaths_dance']
    addFlex(critResponse, 'Survive repeated critical strikes')
  }
  if (threats.heavyTanks) {
    const baronTanks = role === 'Solo' && BARON_PURE_TANKS.has(c.id)
    const baronTankResponse = !baronTanks ? undefined
      : BARON_AP_TANKS.has(c.id) ? ['liandrys_torment', 'bloodletters_curse', 'dawnshroud']
      : ['dr_mundo', 'sett'].includes(c.id) ? ['overlords_bloodmail', 'titanic_hydra', 'mantle_of_the_twelfth_hour']
      : ['dawnshroud', 'mantle_of_the_twelfth_hour', 'overlords_bloodmail', 'titanic_hydra']
    const baronSpecialResponse = role !== 'Solo' ? undefined
      : c.id === 'volibear' ? ['bloodletters_curse', 'liandrys_torment', 'riftmaker']
      : ['yasuo', 'yone'].includes(c.id) ? ['lord_dominiks_regards', 'mortal_reminder', 'blade_of_the_ruined_king']
      : c.id === 'kayle' ? ['wits_end', 'kraken_slayer', 'blade_of_the_ruined_king']
      : c.id === 'smolder' ? ['lord_dominiks_regards', 'mortal_reminder', 'spear_of_shojin', 'trinity_force']
      : undefined
    const baronAdResponse = role === 'Solo' && !ap && !baronTanks && !baronSpecialResponse
      ? BARON_AD_CASTERS.has(c.id) ? ['black_cleaver', 'seryldas_grudge', 'mortal_reminder']
        : BARON_ONHIT_DUELISTS.has(c.id) ? ['blade_of_the_ruined_king', 'black_cleaver', 'divine_sunderer', 'seryldas_grudge']
        : undefined
      : undefined
    const tankResponse = baronSpecialResponse ?? baronTankResponse ?? baronAdResponse ?? (role === 'Support' && isSupportEnchanter(c)
        ? ['imperial_mandate', 'ardent_censer', 'staff_of_flowing_waters', 'redemption']
        : ap
          ? ['liandrys_torment', 'bloodletters_curse', 'void_staff']
          : role === 'Duo' || c.isRanged
            ? ['lord_dominiks_regards', 'mortal_reminder', 'blade_of_the_ruined_king', 'terminus', 'seryldas_grudge']
            : ['black_cleaver', 'blade_of_the_ruined_king', 'divine_sunderer', 'seryldas_grudge'])
    addFlex(tankResponse, 'Fight high-health frontliners')
  }
  const fallbackIds = role === 'Duo'
    ? [magic ? 'wits_end' : 'immortal_shieldbow', 'bloodthirster', 'lord_dominiks_regards', ...poolIds]
    : role === 'Support' && isSupportEnchanter(c)
      ? ['mikaels_blessing', 'redemption', 'locket_of_the_iron_solari', 'shurelyas_battlesong', ...poolIds]
      : role === 'Mid' && ap
        ? ['zhonyas_hourglass', 'cosmic_drive', 'void_staff', ...poolIds]
        : [magic ? 'force_of_nature' : ap ? 'zhonyas_hourglass' : tank ? 'thornmail' : 'deaths_dance', ...poolIds, 'amaranths_twinguard']
  // Narrow Baron pools may run out of flex candidates; top up from the generic lane pool without breaking the tank/caster rules.
  const baronTopUp = role === 'Solo' && baronPool(c)
    ? [...lanePool(c), 'deaths_dance', 'zhonyas_hourglass', 'thornmail', 'amaranths_twinguard', 'force_of_nature']
      .filter(id => !(BARON_PURE_TANKS.has(c.id) && id === 'black_cleaver') &&
        !(BARON_AD_CASTERS.has(c.id) && id === 'blade_of_the_ruined_king'))
    : []
  for (const id of [...fallbackIds, ...baronTopUp]) {
    if (flexItems.length === 2) break
    if (!tank && ap && id === 'force_of_nature' && !behind) continue
    addFlex([id], behind ? 'Stabilize the side lane' : 'Extend the core against ' + enemy.name)
  }
  if (flexItems.length !== 2) throw new Error('Insufficient legal flex items')
  const invaded = behind && Boolean(allIn)
  const supportStarter = role === 'Support'
    ? (c.id === 'bard' || isSupportEnchanter(c)
        ? { name: 'Talisman of Ascension', reason: 'Generate passive support gold and boost heal/shield power in lane.' }
        : profile(c) === 'tank' || ['blitzcrank', 'rakan', 'thresh', 'sett'].includes(c.id)
          ? { name: 'Bulwark of the Mountain', reason: 'Share minion gold with your Duo and stack health for engage.' }
          : { name: 'Black Mist Scythe', reason: 'Earn support gold from lane poke and scale early combat stats.' })
    : undefined
  const laneDefenseStarter = behind || (role === 'Solo' && Boolean(allIn))
  const starter = supportStarter
    ? supportStarter.name
    : tank
      ? (!jungle && behind && magic ? 'Null-Magic Mantle' : 'Ruby Crystal')
      : jungle ? (invaded ? 'Ruby Crystal' : ap ? 'Amplifying Tome' : 'Long Sword')
      : behind && magic ? 'Null-Magic Mantle' : laneDefenseStarter ? 'Ruby Crystal'
      : ap ? 'Amplifying Tome' : 'Long Sword'
  const reason = supportStarter
    ? supportStarter.reason
    : starter === 'Null-Magic Mantle' ? 'Resist the magic damage in the opening trade.'
    : starter === 'Ruby Crystal' ? 'Add health before the enemy commits.' : (jungle ? 'Speed up the first clear and add early gank damage.' : 'Increase lane damage from the first wave.')
  const glassCannonBack = role === 'Duo' ||
    (role === 'Mid' && ap && !tank) ||
    (role === 'Support' && isSupportEnchanter(c))
  const defensiveBack = behind && (!jungle || invaded) && !glassCannonBack
  let [name, cost] = recallComponent[best.items[0].id] ??
    (itemComponents[best.items[0].id]?.[0]
      ? [itemComponents[best.items[0].id][0].name, itemComponents[best.items[0].id][0].cost]
      : [best.items[0].name, best.items[0].cost])
  if (defensiveBack) {
    if (threats.heavyHealing || antiHealCoreEligible) {
      const gwItem = antiHealTargetId ?? antiHealItemFor(c, role)
      const component: [string, number] = gwItem === 'thornmail'
        ? ['Bramble Vest', 1000]
        : gwItem === 'morellonomicon'
          ? ['Oblivion Orb', 800]
          : ["Executioner's Calling", 800]
      ;[name, cost] = component
    } else if (magic) [name, cost] = ['Negatron Cloak', 900]
    else [name, cost] = ['Chain Vest', 900]
  }
  const firstBack = {
    name,
    cost,
    reason: defensiveBack
      ? (threats.heavyHealing || antiHealCoreEligible
          ? `Cut ${enemy.name}'s early healing immediately.`
          : 'Buy lane defense against ' + enemy.name + '.')
      : best.items[0].id === 'manamune'
        ? 'Stack Tear early so Manamune transforms into Muramana by Slot 2.'
        : 'Build toward ' + best.items[0].name + '.',
  }
  const named = ({ id, name }: Item) => ({ id, name })
  const slot1Steps = itemComponents[best.items[0].id] ?? [{ name: firstBack.name, cost: firstBack.cost }]
  const slot1Primary = slot1Steps[0] ?? { name: firstBack.name, cost: firstBack.cost }
  const slot1Second = slot1Steps[1] ?? { name: boots.name, cost: 1400 }
  const slot2PrimaryRec = recallComponent[best.items[1].id]
  const slot2Primary = slot2PrimaryRec ? { name: slot2PrimaryRec[0], cost: slot2PrimaryRec[1] } : { name: best.items[1].name, cost: best.items[1].cost }
  const gwComp = ap ? { name: 'Oblivion Orb', cost: 800 } : tank ? { name: 'Bramble Vest', cost: 1000 } : { name: "Executioner's Calling", cost: 800 }
  const earlyRecalls: EarlyRecall[] = defensiveBack
    ? [
        { back: 1, name: firstBack.name, cost: firstBack.cost, reason: firstBack.reason },
        { back: 2, name: slot1Primary.name, cost: slot1Primary.cost, reason: `Build toward ${best.items[0].name}.` },
        { back: 3, name: slot1Second.name, cost: slot1Second.cost, reason: slot1Steps[1] ? `Finish ${best.items[0].name} power spike.` : `Upgrade ${boots.name} tempo.` },
      ]
    : antiHealCoreEligible
      ? [
          { back: 1, name: firstBack.name, cost: firstBack.cost, reason: firstBack.reason },
          { back: 2, name: gwComp.name, cost: gwComp.cost, reason: `Apply 40% Grievous Wounds before ${enemy.name}'s sustain takes over.` },
          { back: 3, name: slot1Steps[1]?.name ?? slot2Primary.name, cost: slot1Steps[1]?.cost ?? slot2Primary.cost, reason: slot1Steps[1] ? `Finish ${best.items[0].name} before grouping.` : `Start ${best.items[1].name}.` },
        ]
      : [
          { back: 1, name: firstBack.name, cost: firstBack.cost, reason: firstBack.reason },
          { back: 2, name: slot1Second.name, cost: slot1Second.cost, reason: slot1Steps[1] ? `Complete ${best.items[0].name} components.` : `Upgrade ${boots.name} tempo.` },
          { back: 3, name: slot2Primary.name, cost: slot2Primary.cost, reason: `Start ${best.items[1].name}.` },
        ]
  const coreComponentOrder: CoreComponentOrder[] = best.items.map(it => ({
    itemId: it.id,
    itemName: it.name,
    steps: buildItemComponents(it, {
      behind,
      magic,
      allIn: Boolean(allIn),
      poke: enemy.isRanged || profile(enemy) === 'ranged',
      needsAntiHeal,
    }),
  }))
  const altBuild: AltBuildPlan | undefined = runnerUp
    ? {
        label: (data.runes.find(r => r.id === runnerUp.key)?.name ?? runnerUp.key) + ' + ' + runnerUp.items[0].name,
        keystoneId: runnerUp.key,
        primaryIds: runnerUp.runePage.primaryIds,
        secondaryId: runnerUp.runePage.secondaryId,
        itemIds: runnerUp.items.map(i => i.id),
      }
    : undefined
  return {
    role,
    championId,
    enemyLanerId,
    gameState,
    runePage,
    starterItem: { name: starter, cost: 500, reason },
    firstBack,
    earlyRecalls,
    boots: named(boots),
    bootUpgrade,
    coreItems: best.items.map(named),
    coreComponentOrder,
    flexItems,
    altBuild,
    whyBullets: [
      baronDna
        ? baronDna.kitNotes
        : best.items[0].id === 'manamune'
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
