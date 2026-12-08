import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DUMMY_PRESETS } from './compare'
import { evaluateCombat, statAt } from './math'
import { buildMatchPlan } from './planner'
import type { PlannerData } from './types'

const load = <T,>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../public/data/${name}.json`, import.meta.url), 'utf8'))

const data: PlannerData = {
  champions: load('champions'),
  items: load('items'),
  runes: load('runes'),
  matchupsWr: load('matchups_wr'),
}
const quiet = { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false }

describe('Step 4 Practice Tool calibration and build diversity', () => {
  it('matches owner-measured Ambessa L9 Practice Tool stats and pen scaling', () => {
    const ambessa = data.champions.find((c) => c.id === 'ambessa')!
    const seryldas = data.items.find((i) => i.id === 'seryldas_grudge')!
    expect(Math.round(statAt(ambessa, 9, 'armor'))).toBe(77)
    expect(Math.round(statAt(ambessa, 9, 'mr'))).toBe(52)

    const base = evaluateCombat(ambessa, 9, [], { keystoneId: 'none' }, DUMMY_PRESETS.practice_tool)
    const withSeryldas = evaluateCombat(
      ambessa,
      9,
      [seryldas],
      { keystoneId: 'none' },
      DUMMY_PRESETS.practice_tool,
    )
    expect(withSeryldas.extended10s.damage).toBeGreaterThan(base.extended10s.damage * 1.4)
  })

  it('prevents capstone Slot 1 traps and keeps archetype cores accurate', () => {
    const kayle = buildMatchPlan({
      role: 'Solo',
      championId: 'kayle',
      enemyLanerId: 'garen',
      gameState: 'ahead_even',
      threats: quiet,
      data,
    })
    expect(kayle.coreItems.slice(0, 2).map((i) => i.id)).toEqual(['nashors_tooth', 'dusk_and_dawn'])

    const rumble = buildMatchPlan({
      role: 'Solo',
      championId: 'rumble',
      enemyLanerId: 'garen',
      gameState: 'ahead_even',
      threats: quiet,
      data,
    })
    expect(rumble.coreItems[0].id).not.toBe('rabadons_deathcap')

    const urgot = buildMatchPlan({
      role: 'Solo',
      championId: 'urgot',
      enemyLanerId: 'garen',
      gameState: 'ahead_even',
      threats: quiet,
      data,
    })
    expect(urgot.coreItems[0].id).not.toBe('seryldas_grudge')

    const vayne = buildMatchPlan({
      role: 'Solo',
      championId: 'vayne',
      enemyLanerId: 'garen',
      gameState: 'ahead_even',
      threats: quiet,
      data,
    })
    expect(vayne.coreItems.map((i) => i.id)).not.toContain('eclipse')
  })

  it('maintains strong build diversity across Baron and Jungle rosters', () => {
    const baronKeys = new Set<string>()
    for (const id of Object.keys(data.matchupsWr.roles.Solo)) {
      const p = buildMatchPlan({
        role: 'Solo',
        championId: id,
        enemyLanerId: id === 'garen' ? 'darius' : 'garen',
        gameState: 'ahead_even',
        threats: quiet,
        data,
      })
      baronKeys.add(`${p.coreItems.map((i) => i.id).join(',')}@${p.runePage.keystoneId}`)
    }
    expect(baronKeys.size).toBeGreaterThanOrEqual(22)
  })
})
