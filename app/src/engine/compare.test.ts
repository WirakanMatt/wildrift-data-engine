import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compareBuilds, DUMMY_PRESETS } from './compare'
import { evaluateCombat } from './math'
import { buildMatchPlan, optimizeRunePage } from './planner'
import type { PlannerData } from './types'

const load = <T,>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../public/data/${name}.json`, import.meta.url), 'utf8'))

const data: PlannerData = {
  champions: load('champions'),
  items: load('items'),
  runes: load('runes'),
  matchupsWr: load('matchups_wr'),
}

const champ = (id: string) => data.champions.find((c) => c.id === id)!
const item = (id: string) => data.items.find((i) => i.id === id)!

describe('new Patch 7.3g mechanics and Comparator Lab', () => {
  it('adds champion base mana + Muramana Shock damage when stacked', () => {
    const jayce = champ('jayce')
    const manamune = evaluateCombat(jayce, 13, [item('manamune')], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    const muramana = evaluateCombat(jayce, 13, [item('muramana')], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    expect(muramana.meta.maxMana).toBeGreaterThan(1500)
    expect(muramana.meta.aweAD).toBeGreaterThan(25)
    expect(muramana.skirmish5s.breakdown.itemProcs).toBeGreaterThan(manamune.skirmish5s.breakdown.itemProcs)
    expect(muramana.skirmish5s.damage).toBeGreaterThan(manamune.skirmish5s.damage)
  })

  it('models Divine Sunderer healing and Dusk and Dawn doubleOnHit', () => {
    const jax = champ('jax')
    const sunderer = evaluateCombat(jax, 10, [item('divine_sunderer')], { keystoneId: 'grasp_of_the_undying' }, DUMMY_PRESETS.tank)
    const trinity = evaluateCombat(jax, 10, [item('trinity_force')], { keystoneId: 'grasp_of_the_undying' }, DUMMY_PRESETS.tank)
    expect(sunderer.skirmish5s.healing).toBeGreaterThan(trinity.skirmish5s.healing)

    const nashorsOnly = evaluateCombat(jax, 13, [item('nashors_tooth')], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    const duskPlusNashors = evaluateCombat(jax, 13, [item('dusk_and_dawn'), item('nashors_tooth')], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    const trinityPlusNashors = evaluateCombat(jax, 13, [item('trinity_force'), item('nashors_tooth')], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    expect(duskPlusNashors.skirmish5s.breakdown.itemProcs).toBeGreaterThan(nashorsOnly.skirmish5s.breakdown.itemProcs)
    expect(duskPlusNashors.skirmish5s.healing).toBeGreaterThan(trinityPlusNashors.skirmish5s.healing)
  })

  it('credits Sterak Gage AD/shield and Spear of Shojin ability amp', () => {
    const aatrox = champ('aatrox')
    const base = evaluateCombat(aatrox, 13, [], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    const steraks = evaluateCombat(aatrox, 13, [item('steraks_gage')], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    const shojin = evaluateCombat(aatrox, 13, [item('spear_of_shojin')], { keystoneId: 'conqueror' }, DUMMY_PRESETS.bruiser)
    expect(steraks.hpAfterEnemyBurst).toBeGreaterThan(base.hpAfterEnemyBurst + 400)
    expect(shojin.skirmish5s.breakdown.abilities).toBeGreaterThan(base.skirmish5s.breakdown.abilities * 1.25)
  })

  it('compares Slot 1 Manamune auto-stacked vs non-Tear cores in compareBuilds', () => {
    const rows = compareBuilds({
      championId: 'jayce',
      level: 10,
      target: DUMMY_PRESETS.bruiser,
      data,
      candidates: [
        { label: 'Manamune -> Youmuu', keystoneId: 'conqueror', itemIds: ['manamune', 'youmuus_ghostblade'] },
        { label: 'Eclipse -> Youmuu', keystoneId: 'conqueror', itemIds: ['eclipse', 'youmuus_ghostblade'] },
      ],
    })
    expect(rows).toHaveLength(2)
    expect(rows[0].itemIds[0]).toBe('muramana')
    expect(rows[0].legal).toBe(true)
    expect(rows[0].skirmish5s.damage).toBeGreaterThan(0)
  })

  it('co-optimizes minor runes across trees, populates Tier 3 boot upgrades, and blocks Jungle assassin Ice Overlord', () => {
    const jayce = champ('jayce')
    const garen = champ('garen')
    const muramana = item('muramana')
    const basePage = optimizeRunePage(jayce, garen, 'conqueror', [item('manamune'), item('youmuus_ghostblade'), item('seryldas_grudge')], data.runes)
    expect(basePage.page.primaryIds).toHaveLength(3)

    const withManaflow = evaluateCombat(
      jayce,
      13,
      [muramana, item('youmuus_ghostblade'), item('seryldas_grudge')],
      { keystoneId: 'conqueror', primaryIds: ['manaflow_band', 'transcendence', 'gathering_storm'] },
      DUMMY_PRESETS.bruiser,
    )
    const withoutManaflow = evaluateCombat(
      jayce,
      13,
      [muramana, item('youmuus_ghostblade'), item('seryldas_grudge')],
      { keystoneId: 'conqueror', primaryIds: ['botanist', 'transcendence', 'gathering_storm'] },
      DUMMY_PRESETS.bruiser,
    )
    expect(withManaflow.skirmish5s.damage).toBeGreaterThan(withoutManaflow.skirmish5s.damage)

    const mundoPlan = buildMatchPlan({
      role: 'Solo',
      championId: 'dr_mundo',
      enemyLanerId: 'garen',
      gameState: 'ahead_even',
      threats: { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false },
      data,
    })
    expect(mundoPlan.runePage.primaryTree).toBe('Resolve')
    expect(mundoPlan.bootUpgrade?.id).toBeDefined()

    const khaPlan = buildMatchPlan({
      role: 'Jungle',
      championId: 'kha_zix',
      enemyLanerId: 'lee_sin',
      gameState: 'ahead_even',
      threats: { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false },
      data,
    })
    expect(khaPlan.runePage.keystoneId).not.toBe('ice_overlord')
  })
})
