import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getCountersForRole } from './counters'
import { buildMatchPlan } from './planner'
import type { PlannerData } from './types'

const f = (n: string) =>
  JSON.parse(readFileSync(new URL('../../public/data/' + n + '.json', import.meta.url), 'utf8'))
const data: PlannerData = {
  champions: f('champions'),
  items: f('items'),
  runes: f('runes'),
  matchupsWr: f('matchups_wr'),
}
const threats = { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false }
const QUEST_IDS = new Set(['bulwark_of_the_mountain', 'talisman_of_ascension', 'black_mist_scythe'])
const QUEST_NAMES = ['Bulwark of the Mountain', 'Talisman of Ascension', 'Black Mist Scythe']

describe('Duo and Support roles', () => {
  it('covers all 22 Duo champions cleanly without Support quest items or Slot 1 IE traps', () => {
    const duoIds = Object.keys(data.matchupsWr.roles.Duo)
    expect(duoIds).toHaveLength(22)
    for (const id of duoIds) {
      const picks = getCountersForRole('Duo', id, data.champions, data.matchupsWr)
      expect(picks).toHaveLength(3)
      for (const p of picks) {
        expect(duoIds).toContain(p.championId)
        expect(p.championId).not.toBe('teemo')
      }
      for (const gameState of ['ahead_even', 'behind'] as const) {
        const plan = buildMatchPlan({
          role: 'Duo',
          championId: id,
          enemyLanerId: id === 'jinx' ? 'caitlyn' : 'jinx',
          gameState,
          threats,
          data,
        })
        expect(plan.coreItems).toHaveLength(3)
        expect(plan.flexItems).toHaveLength(2)
        expect(QUEST_NAMES).not.toContain(plan.starterItem.name)
        for (const item of [...plan.coreItems, ...plan.flexItems]) {
          expect(QUEST_IDS.has(item.id)).toBe(false)
        }
        expect(plan.coreItems[0].id).not.toBe('infinity_edge')
      }
    }
  }, 30_000)

  it('covers all 35 Support champions with 500g Support Quest starters and legal plans', () => {
    const supIds = Object.keys(data.matchupsWr.roles.Support)
    expect(supIds).toHaveLength(35)
    for (const id of supIds) {
      const picks = getCountersForRole('Support', id, data.champions, data.matchupsWr)
      expect(picks).toHaveLength(3)
      for (const p of picks) {
        expect(supIds).toContain(p.championId)
        expect(p.championId).not.toBe('teemo')
      }
      for (const gameState of ['ahead_even', 'behind'] as const) {
        const plan = buildMatchPlan({
          role: 'Support',
          championId: id,
          enemyLanerId: id === 'thresh' ? 'leona' : 'thresh',
          gameState,
          threats,
          data,
        })
        expect(plan.coreItems).toHaveLength(3)
        expect(plan.flexItems).toHaveLength(2)
        expect(QUEST_NAMES).toContain(plan.starterItem.name)
        expect(plan.starterItem.cost).toBe(500)
      }
    }
  }, 30_000)

  it('routes spot-check Duo and Support archetypes to accurate starters, keystones, and cores', () => {
    const jinx = buildMatchPlan({ role: 'Duo', championId: 'jinx', enemyLanerId: 'caitlyn', gameState: 'ahead_even', threats, data })
    expect(['lethal_tempo', 'fleet_footwork', 'empowerment']).toContain(jinx.runePage.keystoneId)
    expect(jinx.coreItems[0].id).not.toBe('infinity_edge')

    const jhin = buildMatchPlan({ role: 'Duo', championId: 'jhin', enemyLanerId: 'caitlyn', gameState: 'ahead_even', threats, data })
    expect(['fleet_footwork', 'first_strike', 'empowerment']).toContain(jhin.runePage.keystoneId)
    expect(jhin.boots.id).toBe('boots_of_dynamism')

    const vayne = buildMatchPlan({ role: 'Duo', championId: 'vayne', enemyLanerId: 'jinx', gameState: 'ahead_even', threats, data })
    expect(['lethal_tempo', 'fleet_footwork', 'empowerment']).toContain(vayne.runePage.keystoneId)
    expect(vayne.coreItems.some(i => ['blade_of_the_ruined_king', 'terminus', 'guinsoos_rageblade'].includes(i.id))).toBe(true)

    const ezreal = buildMatchPlan({ role: 'Duo', championId: 'ezreal', enemyLanerId: 'jinx', gameState: 'ahead_even', threats, data })
    expect(ezreal.coreItems.map(i => i.id)).toContain('manamune')

    const lulu = buildMatchPlan({ role: 'Support', championId: 'lulu', enemyLanerId: 'thresh', gameState: 'ahead_even', threats, data })
    expect(lulu.starterItem.name).toBe('Talisman of Ascension')
    expect(['aery', 'guardian', 'arcane_comet']).toContain(lulu.runePage.keystoneId)

    const leona = buildMatchPlan({ role: 'Support', championId: 'leona', enemyLanerId: 'lulu', gameState: 'ahead_even', threats, data })
    expect(leona.starterItem.name).toBe('Bulwark of the Mountain')
    expect(['guardian', 'ice_overlord', 'grasp_of_the_undying']).toContain(leona.runePage.keystoneId)
    expect(['zekes_convergence', 'locket_of_the_iron_solari', 'knights_vow', 'redemption']).toContain(leona.coreItems[0].id)

    const pyke = buildMatchPlan({ role: 'Support', championId: 'pyke', enemyLanerId: 'lulu', gameState: 'ahead_even', threats, data })
    expect(pyke.starterItem.name).toBe('Black Mist Scythe')
    expect(pyke.coreItems.some(i => ['youmuus_ghostblade', 'duskblade_of_draktharr', 'edge_of_night', 'eclipse'].includes(i.id))).toBe(true)
  })
})
