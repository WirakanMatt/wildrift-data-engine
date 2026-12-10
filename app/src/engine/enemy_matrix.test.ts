import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canBuy } from './math'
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
const off: ThreatFlags = { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false }
const all: ThreatFlags = { heavyHealing: true, heavyShields: true, critCarries: true, heavyTanks: true }
// Enemy archetypes drive magic share, all-in, hard-CC and ranged logic in the planner.
const enemySubclasses = ['Assassin', 'Marksman', 'Battlemage']
const stacking = new Set(['heartsteel', 'rod_of_ages', 'manamune', 'archangels_staff'])
const itemById = new Map(data.items.map(i => [i.id, i]))
const runeById = new Map(data.runes.map(r => [r.id, r]))

// Complements audit_matrix.test.ts, which only tries one enemy per champion.
describe.each(roles)('enemy-variation audit: %s', role => {
  it('builds legal plans against every enemy archetype', async () => {
    const violations: string[] = []
    let n = 0
    for (const championId of Object.keys(data.matchupsWr.roles[role])) {
      const c = data.champions.find(x => x.id === championId)!
      const enemies = new Set(enemySubclasses.flatMap(sub => data.champions.find(x => x.subclass === sub && x.id !== championId)?.id ?? []))
      for (const enemyLanerId of enemies) for (const gameState of states) for (const [name, threats] of [['off', off], ['all', all]] as const) {
        if (++n % 20 === 0) await new Promise<void>(resolve => setImmediate(resolve))
        const label = `${role}/${championId} vs ${enemyLanerId} ${gameState}/${name}`
        let plan
        try { plan = buildMatchPlan({ role, championId, enemyLanerId, gameState, threats, data }) } catch (e) { violations.push(`${label}: threw ${(e as Error).message}`); continue }
        const ids = [plan.boots.id, ...plan.coreItems.map(i => i.id), ...plan.flexItems.map(i => i.id)]
        const groups = ids.flatMap(id => itemById.get(id)?.uniqueGroups ?? [])
        if (ids.some(id => !itemById.has(id))) violations.push(`${label}: unknown item`)
        if (new Set(ids).size !== ids.length) violations.push(`${label}: duplicate item`)
        if (new Set(groups).size !== groups.length) violations.push(`${label}: duplicate unique group`)
        if (plan.coreItems.some(i => !canBuy(c, [], itemById.get(i.id)!))) violations.push(`${label}: off-archetype core`)
        if (plan.coreItems.slice(1).some(i => stacking.has(i.id))) violations.push(`${label}: stacking item after Slot 1`)
        if (plan.flexItems.some(i => stacking.has(i.id))) violations.push(`${label}: stacking item in flex`)
        if (plan.earlyRecalls?.[0]?.name !== plan.firstBack.name) violations.push(`${label}: firstBack/earlyRecalls mismatch`)
        const k = runeById.get(plan.runePage.keystoneId)
        if (k?.slot !== 'keystone') violations.push(`${label}: bad keystone`)
        if (plan.runePage.primaryIds.some(id => runeById.get(id)?.tree !== plan.runePage.primaryTree)) violations.push(`${label}: minor rune outside primary tree`)
        if (runeById.get(plan.runePage.secondaryId)?.tree === plan.runePage.primaryTree) violations.push(`${label}: secondary in primary tree`)
      }
    }
    expect(violations, violations.slice(0, 40).join('\n')).toEqual([])
  }, 120_000)
})
