import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DUMMY_PRESETS } from './compare'
import { evaluateCombat, statAt } from './math'
import { buildMatchPlan } from './planner'
import type { GameState, PlannerData } from './types'

const load = <T,>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../public/data/${name}.json`, import.meta.url), 'utf8'))

const data: PlannerData = {
  champions: load('champions'),
  items: load('items'),
  runes: load('runes'),
  matchupsWr: load('matchups_wr'),
}
const quiet = { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false }
const champion = (id: string) => data.champions.find(c => c.id === id)!
const item = (id: string) => data.items.find(i => i.id === id)!
const plan = (championId: string, enemyLanerId = 'garen', gameState: GameState = 'ahead_even') => buildMatchPlan({
  championId, enemyLanerId, gameState, threats: quiet, data,
})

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

describe('Baron core survivability', () => {
  it.each([
    'aatrox', 'ambessa', 'camille', 'fiora', 'garen', 'jax', 'riven', 'yasuo', 'yone',
    'tryndamere', 'akali', 'sylas',
  ])('gives %s meaningful HP, resists or a survival passive', id => {
    for (const enemy of [id === 'garen' ? 'darius' : 'garen', id === 'akali' ? 'rumble' : 'akali']) {
      const core = plan(id, enemy).coreItems.map(i => item(i.id))
      const defensiveStats = core.reduce((sum, { stats }) =>
        sum + (stats.hp ?? 0) + 8 * ((stats.armor ?? 0) + (stats.mr ?? 0)), 0)
      const survivalItem = core.some(i =>
        ['deaths_dance', 'immortal_shieldbow', 'steraks_gage', 'zhonyas_hourglass'].includes(i.id))
      expect(defensiveStats >= 300 || survivalItem, `${id} vs ${enemy}: ${core.map(i => i.id).join(', ')}`).toBe(true)
    }
  })

  it('varies tank cores and uses mixed defenses and Grasp into physical lanes', () => {
    const tanks = ['dr_mundo', 'ksante', 'ornn', 'shen', 'sion', 'malphite', 'nautilus', 'poppy', 'chogath']
    const physicalLane = tanks.map(id => plan(id))
    const magicLane = tanks.map(id => plan(id, 'akali'))
    const coreKey = (p: ReturnType<typeof plan>) => p.coreItems.map(i => i.id).sort().join(',')
    const coreMR = (p: ReturnType<typeof plan>) => p.coreItems.reduce((sum, i) => sum + (item(i.id).stats.mr ?? 0), 0)

    expect(new Set(physicalLane.map(coreKey)).size).toBeGreaterThanOrEqual(3)
    expect(physicalLane.filter(p => p.coreItems.some(i =>
      ['amaranths_twinguard', 'unending_despair', 'hollow_radiance'].includes(i.id))).length).toBeGreaterThanOrEqual(5)
    expect(physicalLane.filter(p => p.runePage.keystoneId === 'grasp_of_the_undying').length).toBeGreaterThan(2)
    expect(magicLane.some(p => p.runePage.keystoneId === 'ice_overlord')).toBe(true)
    expect(magicLane.reduce((sum, p) => sum + coreMR(p), 0))
      .toBeGreaterThan(physicalLane.reduce((sum, p) => sum + coreMR(p), 0))
  })

  it.each(['garen', 'akali', 'ornn'])('opens Gnar with a bruiser item into %s', enemy => {
    for (const state of ['ahead_even', 'behind'] as const) {
      expect(['trinity_force', 'black_cleaver', 'steraks_gage']).toContain(plan('gnar', enemy, state).coreItems[0].id)
    }
  })

  it.each(['garen', 'akali', 'ornn', 'gnar'])('gives Rumble HP, stasis or magic resist penetration before Deathcap into %s', enemy => {
    const first = item(plan('rumble', enemy).coreItems[0].id)
    expect(first.id).not.toBe('rabadons_deathcap')
    expect((first.stats.hp ?? 0) > 0 || (first.stats.percentMagicPen ?? 0) > 0 ||
      (first.stats.percentMagicReduction ?? 0) > 0 || first.id === 'zhonyas_hourglass').toBe(true)
  })
})

describe('Baron defensive item and damage-window modeling', () => {
  const target = { ...DUMMY_PRESETS.practice_tool, incomingBurst: 2600, physicalShare: 0.55 }
  const page = { keystoneId: 'none' }

  it.each([
    ['yasuo', 1, 380], ['yasuo', 13, 380 + 320 * 12 / 14], ['yasuo', 15, 700],
    ['gnar', 1, 320], ['gnar', 13, 320 + 230 * 12 / 14], ['gnar', 15, 550],
  ] as const)('scales Shieldbow for %s at level %s', (id, level, shield) => {
    const shieldbow = item('immortal_shieldbow')
    const c = champion(id)
    const base = evaluateCombat(c, level, [{ ...shieldbow, passives: [] }], page, target)
    const lifeline = evaluateCombat(c, level, [shieldbow], page, target)
    const incoming = target.physicalShare * 100 / (100 + base.meta.effectiveArmor) +
      (1 - target.physicalShare) * 100 / (100 + base.meta.effectiveMR)

    expect(lifeline.hpAfterEnemyBurst - base.hpAfterEnemyBurst).toBeCloseTo(shield)
    expect(lifeline.weightedEHP - base.weightedEHP).toBeCloseTo(0.25 * shield / incoming)
  })

  it('applies Stasis to the post-resistance burst and sustained EHP', () => {
    const zhonyas = item('zhonyas_hourglass')
    const c = champion('rumble')
    const base = evaluateCombat(c, 13, [{ ...zhonyas, passives: [] }], page, target)
    const stasis = evaluateCombat(c, 13, [zhonyas], page, target)
    const incomingBurst = statAt(c, 13, 'hp') - base.hpAfterEnemyBurst

    expect(stasis.hpAfterEnemyBurst - base.hpAfterEnemyBurst).toBeCloseTo(0.35 * incomingBurst)
    expect(stasis.weightedEHP).toBeCloseTo(base.weightedEHP * 1.08)
  })

  it('credits only two seconds of The Equalizer in a short trade', () => {
    const rumble = champion('rumble')
    const equalizer = rumble.abilities!.find(a => a.id === 'rumble_r')!
    const combat = evaluateCombat({ ...rumble, abilities: [equalizer] }, 13, [], page, target)
    const fullDamage = equalizer.base![2] * 100 / (100 + target.mr)

    expect(combat.shortTrade2s.breakdown.abilities).toBeCloseTo(fullDamage * 2 / 5)
    expect(combat.skirmish5s.breakdown.abilities).toBeCloseTo(fullDamage)
    expect(combat.extended10s.breakdown.abilities).toBeCloseTo(fullDamage)
  })
})
