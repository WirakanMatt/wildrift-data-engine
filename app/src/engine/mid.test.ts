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

describe('Mid role', () => {
  it('returns three counters from the Mid roster, never Teemo, and builds legal plans in both states', () => {
    const midIds = Object.keys(data.matchupsWr.roles.Mid)
    expect(midIds).toHaveLength(44)
    for (const id of midIds) {
      const picks = getCountersForRole('Mid', id, data.champions, data.matchupsWr)
      expect(picks).toHaveLength(3)
      for (const p of picks) {
        expect(midIds).toContain(p.championId)
        expect(p.championId).not.toBe('teemo')
      }
      for (const gameState of ['ahead_even', 'behind'] as const) {
        const plan = buildMatchPlan({
          role: 'Mid',
          championId: id,
          enemyLanerId: id === 'ahri' ? 'zed' : 'ahri',
          gameState,
          threats,
          data,
        })
        expect(plan.coreItems).toHaveLength(3)
        expect(plan.flexItems).toHaveLength(2)
      }
    }
  }, 30_000)

  it('routes AP mages, Katarina, and AD mid assassins to appropriate Mid cores', () => {
    for (const id of ['ahri', 'syndra']) {
      const p = buildMatchPlan({ role: 'Mid', championId: id, enemyLanerId: 'viktor', gameState: 'ahead_even', threats, data })
      expect(p.boots.id).toBe('boots_of_mana')
      expect(p.starterItem.name).toBe('Amplifying Tome')
    }
    const zed = buildMatchPlan({ role: 'Mid', championId: 'zed', enemyLanerId: 'ahri', gameState: 'ahead_even', threats, data })
    expect(zed.starterItem.name).toBe('Long Sword')
    expect(zed.coreItems.some(i => ['youmuus_ghostblade', 'duskblade_of_draktharr', 'eclipse', 'edge_of_night'].includes(i.id))).toBe(true)

    const ahriVsSyndra = buildMatchPlan({ role: 'Mid', championId: 'ahri', enemyLanerId: 'syndra', gameState: 'ahead_even', threats, data })
    expect(ahriVsSyndra.starterItem.name).toBe('Amplifying Tome')

    const galio = buildMatchPlan({ role: 'Mid', championId: 'galio', enemyLanerId: 'syndra', gameState: 'ahead_even', threats, data })
    expect(galio.coreItems.slice(1).map(i => i.id)).not.toContain('rod_of_ages')

    for (const id of ['hwei', 'ziggs', 'vel_koz']) {
      const artillery = buildMatchPlan({ role: 'Mid', championId: id, enemyLanerId: 'ahri', gameState: 'ahead_even', threats, data })
      expect(artillery.runePage.keystoneId).not.toBe('fleet_footwork')
    }
    const kayleMid = buildMatchPlan({ role: 'Mid', championId: 'kayle', enemyLanerId: 'ahri', gameState: 'ahead_even', threats, data })
    expect(kayleMid.coreItems.map(i => i.id)).toContain('nashors_tooth')

    const katarina = buildMatchPlan({ role: 'Mid', championId: 'katarina', enemyLanerId: 'ahri', gameState: 'ahead_even', threats, data })
    const katIds = katarina.coreItems.map(i => i.id)
    expect(katIds).not.toContain('lich_bane')
    expect(katIds).not.toContain('nashors_tooth')
  })
})
