import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getBaronCounters, getMatchupsForChampion } from './counters'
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
  it.each(Object.keys(data.matchupsWr.roles.Solo))('returns the six strongest available counters to %s', id => {
    const picks = getBaronCounters(id, data.champions, data.matchupsWr)
    expect(picks).toHaveLength(6)
    expect(new Set(picks.map(x => x.championId)).size).toBe(6)
    const solo = data.matchupsWr.roles.Solo
    const ranked = solo[id].hardCounters.filter(x => solo[x.championId] && x.championId !== id &&
      !['teemo', 'akshan'].includes(x.championId) && champion(x.championId).subclass !== 'Marksman')
      .sort((a, b) => a.winRateDelta - b.winRateDelta)
    for (const p of picks) {
      expect(solo[p.championId]).toBeDefined()
      expect(champion(p.championId)).toBeDefined()
      expect([id, 'teemo', 'akshan']).not.toContain(p.championId)
      expect(champion(p.championId).subclass).not.toBe('Marksman')
      expect(p.reason.length).toBeGreaterThan(0)
    }
    for (const [index, expected] of ranked.slice(0, 6).entries())
      expect(picks[index]).toMatchObject({ championId: expected.championId, winRateDelta: expected.winRateDelta })
    if (id === 'kalista') expect(picks.find(p => p.championId === 'nasus')?.reason).toMatch(/Wither/)
  })
  it('fills missing Juggernaut matchups with deterministic ranged counters', () => {
    const solo = { ...data.matchupsWr.roles.Solo, darius: { hardCounters: [] } }
    const suggestions = getBaronCounters('darius', data.champions, { roles: { Solo: solo } })
    expect(suggestions).toHaveLength(6)
    expect(suggestions.every(s => champion(s.championId).isRanged || s.subclass === 'Artillery')).toBe(true)
    expect(getBaronCounters('darius', [...data.champions].reverse(), { roles: { Solo: solo } })).toEqual(suggestions)
  })
  it('returns 3 beats and 3 counteredBy matchups without Teemo or pure Marksmen', () => {
    const { beats, counteredBy } = getMatchupsForChampion('Solo', 'garen', data.champions, data.matchupsWr)
    expect(beats).toHaveLength(6)
    expect(counteredBy).toHaveLength(6)
    for (const entry of [...beats, ...counteredBy]) {
      expect(entry.championId).not.toBe('teemo')
      expect(champion(entry.championId).subclass).not.toBe('Marksman')
    }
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
      expect(p.firstBack.name).not.toBe(p.boots.name)
      expect(p.firstBack.reason).toContain(p.coreItems[0].name)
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
      expect(p.firstBack.name).toBe(enemy === 'garen' ? 'Chain Vest' : 'Negatron Cloak')
    }
  })
  it.each([
    ['heavyHealing', 'gwen', ['morellonomicon']],
    ['heavyShields', 'gwen', ['oceanids_trident']],
    ['critCarries', 'jax', ['randuins_omen']],
    ['heavyTanks', 'rumble', ['liandrys_torment', 'bloodletters_curse', 'void_staff']]
  ] as const)('puts the %s response in a flex slot', (flag, id, candidates) => {
    const p = plan(id, 'garen', 'ahead_even', { [flag]: true })
    expect(p.flexItems.some(i => candidates.some(k => k === i.id))).toBe(true)
    expect(p.coreItems).toEqual(plan(id).coreItems)
  })
  it('buys class-matched anti-heal components when behind', () => {
    expect(plan('urgot', 'garen', 'behind', { heavyHealing: true }).firstBack.name).toBe("Executioner's Calling")
  })
  it('keeps Executioner\'s Calling and Slot 1 component on behind Solo Jayce vs Garen heavyHealing', () => {
    const jayce = plan('jayce', 'garen', 'behind', { heavyHealing: true })
    expect(jayce.firstBack.name).toBe("Executioner's Calling")
    expect(jayce.earlyRecalls?.some(r => r.name === jayce.coreComponentOrder![0].steps[0].name)).toBe(true)
  })
  it.each([
    ['urgot', ['trinity_force', 'blade_of_the_ruined_king', 'terminus', 'wits_end']],
    ['kennen', ['nashors_tooth', 'lich_bane', 'dusk_and_dawn']],
    ['rumble', ['nashors_tooth', 'lich_bane', 'dusk_and_dawn']]
  ] as const)('excludes low-value attack items from %s purchases', (id, traps) => {
    const p = plan(id, 'ornn', 'ahead_even', { heavyTanks: true })
    const purchases = [p.boots, ...p.coreItems, ...p.flexItems].map(i => i.id)
    for (const trap of traps) {
      expect(canBuy(champion(id), [], item(trap))).toBe(false)
      expect(purchases).not.toContain(trap)
    }
  })
  it('uses distinct archetype pools and item passives for tanks, AP bruisers, casters, and crit skirmishers', () => {
    const mundo = plan('dr_mundo')
    expect(mundo.runePage.keystoneId).toBe('grasp_of_the_undying')
    expect(mundo.coreItems.map(i => i.id)).toContain('heartsteel')
    expect(plan('singed').runePage.keystoneId).toBe('phase_rush')
    expect(plan('mordekaiser').runePage.keystoneId).toBe('conqueror')
    expect(plan('mordekaiser').coreItems.map(i => i.id)).not.toContain('nashors_tooth')
    expect(plan('yasuo').coreItems.map(i => i.id)).toContain('infinity_edge')
    expect(plan('ambessa').coreItems.map(i => i.id)).toContain('eclipse')
    expect(plan('garen').coreItems.map(i => i.id)).toContain('black_cleaver')
    // Patch 7.3h item passives make Kennen's core identical behind/ahead; the state still changes starter and boots.
    const kennenBehind = plan('kennen', 'garen', 'behind'), kennenEven = plan('kennen', 'garen', 'ahead_even')
    expect([kennenBehind.starterItem.name, kennenBehind.boots.id]).not.toEqual([kennenEven.starterItem.name, kennenEven.boots.id])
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
  it('starts Baron tanks with Ruby Crystal ahead/even and exposes component order + altBuild', () => {
    for (const id of ['ornn', 'malphite', 'ksante']) {
      const p = plan(id, 'garen', 'ahead_even')
      expect(p.starterItem.name).toBe('Ruby Crystal')
      expect(p.coreComponentOrder).toHaveLength(3)
      expect(p.coreComponentOrder?.every(c => c.steps.length > 0)).toBe(true)
      expect(p.altBuild?.itemIds).toHaveLength(3)
    }
  })
  it('routes 40% Grievous Wounds into early recalls and Core Slots 2-3 against healing threats', () => {
    const tankPlan = plan('ornn', 'aatrox')
    expect(tankPlan.earlyRecalls?.some(r => r.name === 'Bramble Vest')).toBe(true)
    expect(tankPlan.coreItems.slice(1).map(i => i.id)).toContain('thornmail')

    const adPlan = plan('garen', 'fiora')
    expect(adPlan.earlyRecalls?.some(r => r.name === "Executioner's Calling")).toBe(true)
    expect(adPlan.coreItems.slice(1).map(i => i.id)).toContain('chempunk_chainsword')

    const apPlan = plan('mordekaiser', 'vladimir')
    expect(apPlan.earlyRecalls?.some(r => r.name === 'Oblivion Orb')).toBe(true)
    expect(apPlan.coreItems.slice(1).map(i => i.id)).toContain('morellonomicon')
  })
  it('routes K\'Sante to Dawnshroud/Thornmail (no Iceborn default) and orders core components by matchup', () => {
    const ksante = plan('ksante', 'garen', 'ahead_even')
    expect(ksante.coreItems.map(i => i.id)).toContain('dawnshroud')
    expect(ksante.coreItems.map(i => i.id)).not.toContain('iceborn_gauntlet')
    expect(ksante.coreItems.map(i => i.id)).not.toContain('heartsteel')

    const vsAp = plan('ornn', 'akali', 'behind')
    const vsAd = plan('ornn', 'garen', 'ahead_even')
    const twinguardVsAp = vsAp.coreComponentOrder?.find(c => c.itemId === 'amaranths_twinguard')
    const twinguardVsAd = vsAd.coreComponentOrder?.find(c => c.itemId === 'amaranths_twinguard')
    if (twinguardVsAp) expect(twinguardVsAp.steps[0].name).toBe('Negatron Cloak')
    if (twinguardVsAd) expect(twinguardVsAd.steps[0].name).toBe('Chain Vest')

    const camilleBehind = plan('camille', 'garen', 'behind')
    const camilleEven = plan('camille', 'garen', 'ahead_even')
    const trinBehind = camilleBehind.coreComponentOrder?.find(c => c.itemId === 'trinity_force')
    const trinEven = camilleEven.coreComponentOrder?.find(c => c.itemId === 'trinity_force')
    if (trinBehind) expect(trinBehind.steps[0].name).toBe('Phage')
    if (trinEven) expect(trinEven.steps[0].name).toBe('Sheen')
  })
})

