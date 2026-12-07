import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getBaronCounters } from './counters'
import { canBuy, effectiveResist, evaluateCombat, statAt } from './math'
import { buildBaronMatchPlan, resolveReactiveRunePage } from './planner'
import type { GameState, PlannerData, ThreatFlags } from './types'

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../../public/data/' + name + '.json', import.meta.url), 'utf8'))
}
const data: PlannerData = { champions: fixture('champions'), items: fixture('items'),
  runes: fixture('runes'), matchupsWr: fixture('matchups_wr') }
const quiet: ThreatFlags = { heavyHealing: false, heavyShields: false, critCarries: false, heavyTanks: false }
const plan = (championId: string, enemyLanerId = 'garen', gameState: GameState = 'ahead_even',
  threats: Partial<ThreatFlags> = {}) => buildBaronMatchPlan({ championId, enemyLanerId, gameState,
    threats: { ...quiet, ...threats }, data })
const champion = (id: string) => data.champions.find(c => c.id === id)!
const item = (id: string) => data.items.find(i => i.id === id)!
const rune = (id: string) => data.runes.find(r => r.id === id)!

describe('Baron counter picks', () => {
  it.each(['garen', 'ambessa', 'volibear', 'darius'])('returns the three strongest available counters to %s', id => {
    const picks = getBaronCounters(id, data.champions, data.matchupsWr)
    expect(picks).toHaveLength(3)
    expect(new Set(picks.map(x => x.championId)).size).toBe(3)
    const solo = data.matchupsWr.roles.Solo
    const ranked = solo[id].hardCounters.filter(x => solo[x.championId] && x.championId !== id)
      .sort((a, b) => a.winRateDelta - b.winRateDelta)
    for (const p of picks) {
      expect(solo[p.championId]).toBeDefined()
      expect(champion(p.championId)).toBeDefined()
      expect(p.championId).not.toBe(id)
      expect(p.reason.length).toBeGreaterThan(0)
    }
    expect(picks.slice(0, Math.min(3, ranked.length))).toEqual(ranked.slice(0, 3))
  })
  it('fills missing Juggernaut matchups with deterministic ranged counters', () => {
    const solo = { ...data.matchupsWr.roles.Solo, darius: { hardCounters: [] } }
    const suggestions = getBaronCounters('darius', data.champions, { roles: { Solo: solo } })
    expect(suggestions).toHaveLength(3)
    expect(suggestions.every(s => champion(s.championId).isRanged || s.subclass === 'Artillery')).toBe(true)
    expect(getBaronCounters('darius', [...data.champions].reverse(), { roles: { Solo: solo } })).toEqual(suggestions)
  })
})

describe('Baron plan behavior', () => {
  it('returns legal, diverse pages and six compatible purchases across the roster', () => {
    const keys = new Set<string>()
    for (const id of ['darius', 'garen', 'ambessa', 'ksante', 'ornn', 'jayce', 'rumble', 'gwen', 'jax', 'volibear', 'mordekaiser']) {
      const p = plan(id, id === 'garen' ? 'ambessa' : 'garen')
      const page = p.runePage
      expect(rune(page.keystoneId).slot).toBe('keystone')
      expect(page.primaryIds.map(k => [rune(k).slot, rune(k).tree, rune(k).row])).toEqual(
        [1, 2, 3].map(row => ['minor', page.primaryTree, row]))
      expect(rune(page.secondaryId)).toMatchObject({ slot: 'minor', tree: page.secondaryTree })
      expect([1, 2, 3]).toContain(rune(page.secondaryId).row)
      expect(page.primaryTree).not.toBe(page.secondaryTree)
      keys.add(page.keystoneId)
      expect(p.coreItems).toHaveLength(3)
      expect(p.flexItems).toHaveLength(2)
      const ids = [p.boots, ...p.coreItems, ...p.flexItems].map(i => i.id)
      const groups = ids.flatMap(k => item(k).uniqueGroups)
      expect(new Set(ids).size).toBe(6)
      expect(new Set(groups).size).toBe(groups.length)
      if (['gwen', 'rumble', 'mordekaiser'].includes(id))
        expect(ids.filter(k => ['black_cleaver', 'deaths_dance', 'steraks_gage'].includes(k))).toEqual([])
    }
    expect(keys.size).toBeGreaterThan(1)
    expect([...keys].some(k => !['conqueror', 'ice_overlord'].includes(k))).toBe(true)
  })
  it('adapts the starter and first recall to AD and AP lane pressure', () => {
    const even = plan('jayce')
    expect(even.starterItem.name).toBe('Long Sword')
    expect(even.boots.id).toBe('boots_of_dynamism')
    for (const [enemy, starter, boot] of [['garen', 'Ruby Crystal', 'plated_steelcaps'],
      ['akali', 'Null-Magic Mantle', 'mercurys_treads']]) {
      const p = plan('jayce', enemy, 'behind')
      expect(p.starterItem).toMatchObject({ name: starter, cost: 500 })
      expect(p.boots.id).toBe(boot)
      expect(p.firstBack.name).toBe(p.boots.name)
    }
  })
  it.each([
    ['heavyHealing', 'gwen', ['morellonomicon']],
    ['heavyShields', 'gwen', ['oceanids_trident']],
    ['critCarries', 'jax', ['randuins_omen']],
    ['heavyTanks', 'rumble', ['liandrys_torment']]
  ] as const)('puts the %s response in a flex slot', (flag, id, candidates) => {
    const p = plan(id, 'garen', 'ahead_even', { [flag]: true })
    expect(p.flexItems.some(i => candidates.some(k => k === i.id))).toBe(true)
    expect(p.coreItems).toEqual(plan(id).coreItems)
  })
  it('responds to lane health and trade pattern in the correct rune rows', () => {
    const page = (id: string, enemy: string) => resolveReactiveRunePage(champion(id), champion(enemy),
      'first_strike', [], data.runes)
    expect(page('jayce', 'ornn').primaryIds[1]).toBe('cut_down')
    expect(page('jayce', 'vayne').primaryIds[1]).toBe('coup_de_grace')
    expect(page('jax', 'vayne').primaryIds[1]).toBe('last_stand')
    expect(page('jayce', 'vayne').secondaryId).toBe('second_wind')
    expect(page('jayce', 'ambessa').secondaryId).toBe('bone_plating')
  })
})

describe('combat windows and shop restrictions', () => {
  const target = { maxHP: 2200, bonusHP: 300, armor: 100, mr: 60, physicalShare: 1, incomingBurst: 2600 }
  it('uses full engage resists and only 18% in sustained EHP', () => {
    const c = champion('ornn'), gear = item('iceborn_gauntlet')
    const simulate = (keystoneId: string) => evaluateCombat(c, 13, [gear], { keystoneId }, target)
    const base = simulate('none'), ice = simulate('ice_overlord')
    const hp = statAt(c, 13, 'hp') + gear.stats.hp!
    const armor = statAt(c, 13, 'armor') + gear.stats.armor!
    const bonus = 35 + 0.75 * gear.stats.armor!
    expect(ice.hpAfterEnemyBurst).toBeCloseTo(hp - 2600 * 100 / (100 + armor + bonus))
    expect(ice.weightedEHP - base.weightedEHP).toBeCloseTo(hp * bonus * 0.18 / 100)
  })
  it('ramps Conqueror across distinct windows', () => {
    const result = evaluateCombat(champion('jax'), 10, [], { keystoneId: 'conqueror' }, target)
    expect(result.shortTrade2s.conquerorUptime).toBeGreaterThanOrEqual(0.45)
    expect(result.extended10s.conquerorUptime).toBeGreaterThan(result.shortTrade2s.conquerorUptime)
    expect(result.extended10s.conquerorUptime).toBeLessThanOrEqual(0.9)
  })
  it('applies resistance operations in patch order and rejects incompatible purchases', () => {
    expect(effectiveResist(120, { flatReduction: 20, percentReduction: 0.3, percentPen: 0.2, flatPen: 10 })).toBeCloseTo(46)
    expect(canBuy(champion('jax'), [], item('runaans_hurricane'))).toBe(false)
    expect(canBuy(champion('gwen'), [], item('black_cleaver'))).toBe(false)
    expect(canBuy(champion('jax'), [item('trinity_force')], item('divine_sunderer'))).toBe(false)
  })
})

