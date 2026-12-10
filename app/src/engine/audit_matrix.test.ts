import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canBuy, usesAP } from './math'
import { buildMatchPlan } from './planner'
import type { GameState, PlannerData, Role, ThreatFlags } from './types'

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../../public/data/' + name + '.json', import.meta.url), 'utf8'))
}

const data: PlannerData = {
  champions: fixture('champions'), items: fixture('items'), runes: fixture('runes'),
  matchupsWr: fixture('matchups_wr'),
}
const roles: Role[] = ['Solo', 'Jungle', 'Mid', 'Duo', 'Support']
const states: GameState[] = ['ahead_even', 'behind']
const threatPresets: [string, ThreatFlags][] = [
  ['none', { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false }],
  ['heavyHealing', { heavyHealing: true, heavyShields: false, critCarries: false, heavyTanks: false }],
  ['heavyShields', { heavyHealing: false, heavyShields: true, critCarries: false, heavyTanks: false }],
  ['critCarries', { heavyHealing: false, heavyShields: false, critCarries: true, heavyTanks: false }],
  ['heavyTanks', { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: true }],
  ['all', { heavyHealing: true, heavyShields: true, critCarries: true, heavyTanks: true }],
]
const itemById = new Map(data.items.map(item => [item.id, item]))
const antiHealComponents = new Set(['Bramble Vest', 'Oblivion Orb', "Executioner's Calling"])
const tankRecallComponents = new Set(['Chain Vest', 'Bramble Vest', 'Negatron Cloak'])
const antiHealItems = new Set(['thornmail', 'morellonomicon', 'chempunk_chainsword', 'mortal_reminder'])
const stackingItems = new Set(['heartsteel', 'rod_of_ages', 'manamune', 'archangels_staff'])
const enchanterIds = new Set(['lulu', 'janna', 'milio', 'nami', 'sona', 'soraka', 'yuumi', 'zilean', 'karma', 'seraphine'])
const forbiddenDuoFlex = new Set(['deaths_dance', 'force_of_nature', 'amaranths_twinguard', 'black_cleaver', 'divine_sunderer'])
const forbiddenEnchanterFlex = new Set(['deaths_dance', 'force_of_nature', 'amaranths_twinguard', 'serpents_fang'])

function champion(id: string) {
  const value = data.champions.find(c => c.id === id)
  if (!value) throw new Error('Unknown champion: ' + id)
  return value
}

function enemyFor(role: Role, id: string) {
  return Object.keys(data.matchupsWr.roles[role]).find(candidate => candidate !== id) ??
    (data.matchupsWr.roles[role][id] ? Object.keys(data.matchupsWr.roles[role])[0] : 'garen')
}

const expectedCounts: Record<Role, number> = { Solo: 46, Jungle: 46, Mid: 44, Duo: 22, Support: 35 }

// One test per role keeps each run far below the timeout (the full matrix takes ~90s in one block).
describe.each(roles)('planner matrix audit: %s', role => {
  it('has zero legal-build, archetype, threat-response, and recall violations', async () => {
    const violations: string[] = []
    let scenarios = 0
    for (const championId of Object.keys(data.matchupsWr.roles[role])) {
      const c = champion(championId)
      for (const gameState of states) for (const [threatName, threats] of threatPresets) {
        scenarios++
        const label = `${role}/${championId}/${gameState}/${threatName}`
        let plan
        try {
          plan = buildMatchPlan({ role, championId, enemyLanerId: enemyFor(role, championId), gameState, threats, data })
        } catch (error) {
          violations.push(`${label}: threw ${(error as Error).message}`)
          continue
        }
        const purchases = [plan.boots, ...plan.coreItems, ...plan.flexItems]
        const groups = purchases.flatMap(item => itemById.get(item.id)?.uniqueGroups ?? [])
        if (plan.coreItems.length !== 3 || plan.flexItems.length !== 2) violations.push(`${label}: wrong purchase count`)
        if (new Set(purchases.map(item => item.id)).size !== purchases.length) violations.push(`${label}: duplicate item`)
        if (new Set(groups).size !== groups.length) violations.push(`${label}: duplicate unique group`)
        if (purchases.some(item => !itemById.has(item.id))) violations.push(`${label}: unknown item`)
        if (plan.coreItems.slice(1).some(item => stackingItems.has(item.id))) violations.push(`${label}: stacking item after Slot 1`)
        if (plan.flexItems.some(item => stackingItems.has(item.id))) violations.push(`${label}: stacking item in flex slot`)
        if (plan.coreItems.some(item => !canBuy(c, [], itemById.get(item.id)!))) violations.push(`${label}: off-archetype core ${plan.coreItems.map(item => item.id).join(',')}`)
        const onHitKayle = role === 'Solo' && c.id === 'kayle'
        if (onHitKayle && !plan.coreItems.some(i => i.id === 'blade_of_the_ruined_king')) violations.push(`${label}: missing on-hit Kayle core`)
        if (onHitKayle && threats.heavyHealing && !purchases.some(i => ['chempunk_chainsword', 'mortal_reminder'].includes(i.id))) violations.push(`${label}: missing AD anti-heal`)
        if (!onHitKayle && usesAP(c) && purchases.some(item => (itemById.get(item.id)?.stats.ad ?? 0) > 0)) violations.push(`${label}: AD item on AP champion ${purchases.map(item => item.id).join(',')}`)

        const flexIds = plan.flexItems.map(item => item.id)
        const isEnchanterSupport = role === 'Support' && enchanterIds.has(c.id)
        const isGlassCannon = role === 'Duo' || (role === 'Mid' && usesAP(c) && c.id !== 'galio') || isEnchanterSupport
        if (role === 'Duo' && flexIds.some(id => forbiddenDuoFlex.has(id))) violations.push(`${label}: defensive/bruiser Duo flex ${flexIds.join(',')}`)
        if (isEnchanterSupport && flexIds.some(id => forbiddenEnchanterFlex.has(id))) violations.push(`${label}: off-archetype enchanter flex ${flexIds.join(',')}`)
        if (threats.critCarries && role === 'Duo' && flexIds.includes('randuins_omen')) violations.push(`${label}: Randuin on Duo`)
        if (threats.critCarries && usesAP(c) && !(role === 'Support' && flexIds.some(id => ['locket_of_the_iron_solari', 'redemption', 'mikaels_blessing'].includes(id))) && flexIds.includes('randuins_omen')) violations.push(`${label}: Randuin on AP`)
        if (threats.heavyShields && isEnchanterSupport && flexIds.includes('serpents_fang')) violations.push(`${label}: Serpent on enchanter support`)
        if (threats.heavyTanks && role === 'Duo' && flexIds.some(id => ['black_cleaver', 'divine_sunderer', 'deaths_dance', 'force_of_nature', 'amaranths_twinguard'].includes(id))) violations.push(`${label}: bruiser/tank item vs tanks on Duo`)

        const firstRecall = plan.earlyRecalls?.[0]
        if (!firstRecall || firstRecall.name !== plan.firstBack.name || firstRecall.cost !== plan.firstBack.cost) violations.push(`${label}: firstBack/earlyRecalls mismatch`)
        if ((gameState === 'ahead_even' || isGlassCannon) && !plan.coreComponentOrder?.[0]?.steps.some(step => step.name === plan.firstBack.name)) {
          violations.push(`${label}: firstBack ${plan.firstBack.name} is not a Slot 1 component of ${plan.coreItems[0].id}`)
        }
        const hasGW = plan.coreItems.some(item => antiHealItems.has(item.id)) || plan.flexItems.some(item => antiHealItems.has(item.id))
        if (gameState === 'behind' && isGlassCannon && (tankRecallComponents.has(plan.firstBack.name) || ((role === 'Duo' || isEnchanterSupport) && antiHealComponents.has(plan.firstBack.name)))) {
          violations.push(`${label}: wrong behind defensive/GW first back ${plan.firstBack.name}`)
        }
        if (threats.heavyHealing && hasGW && plan.earlyRecalls?.every(recall => !antiHealComponents.has(recall.name)) && !usesAP(c) && !c.isRanged) violations.push(`${label}: missing GW component recall`)
        if (scenarios % 25 === 0) await new Promise<void>(resolve => setImmediate(resolve))
      }
    }
    expect(scenarios).toBe(expectedCounts[role] * 12)
    expect(violations, violations.slice(0, 40).join('\n')).toEqual([])
  }, 120_000)
})

