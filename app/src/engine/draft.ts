import type { Champion, DraftState, ThreatFlags, ThreatInferenceResult, ThreatOverrides } from './types'

// Every ID below was verified against app/public/data/champions.json (Patch 7.3g).
const HEAVY_HEALING_IDS = new Set([
  'aatrox', 'dr_mundo', 'soraka', 'nami', 'sona', 'milio', 'yuumi', 'vladimir', 'warwick', 'swain',
  'olaf', 'fiora', 'volibear', 'kayn_rhaast', 'sylas', 'irelia', 'nasus', 'gwen', 'samira', 'nilah',
])
const HEAVY_SHIELD_IDS = new Set([
  'lulu', 'janna', 'karma', 'seraphine', 'lux', 'milio', 'shen', 'sett', 'mordekaiser', 'riven',
  'ambessa', 'nautilus', 'vi', 'yone', 'yasuo', 'orianna',
])
const CRIT_CARRY_IDS = new Set([
  'yasuo', 'yone', 'tryndamere', 'jinx', 'caitlyn', 'jhin', 'tristana', 'sivir', 'xayah', 'draven',
  'samira', 'lucian', 'miss_fortune', 'corki', 'yunara', 'zeri', 'graves', 'kindred', 'nilah', 'akshan',
])
const SUPER_TANK_IDS = new Set([
  'ornn', 'malphite', 'dr_mundo', 'sion', 'chogath', 'ksante', 'rammus', 'amumu', 'nautilus', 'leona',
  'alistar', 'braum', 'maokai', 'rell', 'shen', 'poppy', 'volibear', 'nunu_willump', 'galio', 'skarner',
])
const TANKY_SUBCLASSES = new Set(['Vanguard', 'Warden', 'Juggernaut'])

export const THREAT_KEYS: (keyof ThreatFlags)[] = ['heavyHealing', 'heavyShields', 'critCarries', 'heavyTanks']

export const exportedThreatIdSets = {
  heavyHealing: HEAVY_HEALING_IDS,
  heavyShields: HEAVY_SHIELD_IDS,
  critCarries: CRIT_CARRY_IDS,
  superTanks: SUPER_TANK_IDS,
}

export function createEmptyDraft(): DraftState {
  return { bans: [], allyPicks: {}, enemyPicks: {} }
}

export function getDraftExcludedIds(draft: DraftState, options?: { keepIds?: string[] }): Set<string> {
  const ids = new Set<string>([
    ...draft.bans,
    ...Object.values(draft.allyPicks),
    ...Object.values(draft.enemyPicks),
  ].filter((id): id is string => Boolean(id)))
  for (const keep of options?.keepIds ?? []) ids.delete(keep)
  return ids
}

export function inferThreatsFromEnemyComp(enemyChampionIds: string[], champions: Champion[]): ThreatInferenceResult {
  const byId = new Map(champions.map(c => [c.id, c]))
  const enemies = [...new Set(enemyChampionIds)].flatMap(id => byId.get(id) ?? [])
  const reasons: Record<keyof ThreatFlags, string[]> = {
    heavyHealing: [], heavyShields: [], critCarries: [], heavyTanks: [],
  }
  for (const e of enemies) {
    if (HEAVY_HEALING_IDS.has(e.id)) reasons.heavyHealing.push(e.name)
    if (HEAVY_SHIELD_IDS.has(e.id)) reasons.heavyShields.push(e.name)
    if (CRIT_CARRY_IDS.has(e.id)) reasons.critCarries.push(e.name)
  }
  const superTanks = enemies.filter(e => SUPER_TANK_IDS.has(e.id))
  const tankish = enemies.filter(e => SUPER_TANK_IDS.has(e.id) || TANKY_SUBCLASSES.has(e.subclass))
  const heavyTanks = superTanks.length >= 1 || tankish.length >= 2
  if (heavyTanks) reasons.heavyTanks.push(...tankish.map(e => e.name))
  return {
    threats: {
      heavyHealing: reasons.heavyHealing.length >= 1,
      heavyShields: reasons.heavyShields.length >= 1,
      critCarries: reasons.critCarries.length >= 1,
      heavyTanks,
    },
    reasons,
  }
}

export function resolveEffectiveThreats(inferred: ThreatFlags, overrides: ThreatOverrides): ThreatFlags {
  return {
    heavyHealing: overrides.heavyHealing ?? inferred.heavyHealing,
    heavyShields: overrides.heavyShields ?? inferred.heavyShields,
    critCarries: overrides.critCarries ?? inferred.critCarries,
    heavyTanks: overrides.heavyTanks ?? inferred.heavyTanks,
  }
}
