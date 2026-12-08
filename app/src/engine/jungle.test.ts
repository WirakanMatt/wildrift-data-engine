import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getCountersForRole } from './counters'
import { buildMatchPlan } from './planner'
import type { PlannerData } from './types'

const f = (n: string) => JSON.parse(readFileSync(new URL('../../public/data/' + n + '.json', import.meta.url), 'utf8'))
const data: PlannerData = { champions: f('champions'), items: f('items'), runes: f('runes'), matchupsWr: f('matchups_wr') }
const threats = { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false }

describe('Jungle role', () => {
  it('counters come from the Jungle list, never Teemo, and may include marksmen', () => {
    const jungle = Object.keys(data.matchupsWr.roles.Jungle)
    for (const id of jungle) {
      const picks = getCountersForRole('Jungle', id, data.champions, data.matchupsWr)
      expect(picks).toHaveLength(3)
      for (const p of picks) { expect(jungle).toContain(p.championId); expect(p.championId).not.toBe('teemo') }
    }
  })
  it('builds a legal plan for every Jungle champion in both states', () => {
    const jungle = Object.keys(data.matchupsWr.roles.Jungle)
    for (const id of jungle) for (const gameState of ['ahead_even', 'behind'] as const) {
      const p = buildMatchPlan({ role: 'Jungle', championId: id, enemyLanerId: 'lee_sin', gameState, threats, data })
      expect(p.coreItems).toHaveLength(3)
      expect(p.flexItems).toHaveLength(2)
      if (gameState === 'ahead_even') expect(p.starterItem.name).not.toBe('Null-Magic Mantle')
    }
  }, 20_000)
})
