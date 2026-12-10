import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getCountersForRole, getMatchupsForChampion } from './counters'
import {
  createEmptyDraft, exportedThreatIdSets, getDraftExcludedIds, inferThreatsFromEnemyComp, resolveEffectiveThreats,
} from './draft'
import type { Champion, Matchups } from './types'

const load = <T,>(n: string): T =>
  JSON.parse(readFileSync(new URL(`../../public/data/${n}.json`, import.meta.url), 'utf8'))
const champions = load<Champion[]>('champions')
const matchupsWr = load<Matchups>('matchups_wr')
const ids = new Set(champions.map(c => c.id))

describe('draft engine', () => {
  it('only references champion IDs that exist in champions.json', () => {
    for (const set of Object.values(exportedThreatIdSets)) {
      for (const id of set) expect(ids.has(id), `unknown champion id: ${id}`).toBe(true)
    }
  })

  it('empty draft yields no exclusions and no threats', () => {
    const draft = createEmptyDraft()
    expect(getDraftExcludedIds(draft).size).toBe(0)
    const { threats } = inferThreatsFromEnemyComp([], champions)
    expect(Object.values(threats).every(v => v === false)).toBe(true)
  })

  it('collects bans and picks, honoring keepIds', () => {
    const draft = { bans: ['zed', 'yasuo'], allyPicks: { Solo: 'garen' }, enemyPicks: { Mid: 'ahri' } }
    expect([...getDraftExcludedIds(draft)].sort()).toEqual(['ahri', 'garen', 'yasuo', 'zed'])
    expect(getDraftExcludedIds(draft, { keepIds: ['ahri'] }).has('ahri')).toBe(false)
  })

  it('filters banned/picked champions out of counters and matchups while still returning 3', () => {
    const base = getCountersForRole('Solo', 'garen', champions, matchupsWr)
    const excluded = new Set(base.map(b => b.championId))
    const filtered = getCountersForRole('Solo', 'garen', champions, matchupsWr, excluded)
    expect(filtered).toHaveLength(3)
    for (const f of filtered) expect(excluded.has(f.championId)).toBe(false)

    const m = getMatchupsForChampion('Solo', 'garen', champions, matchupsWr)
    const ex = new Set([...m.beats, ...m.counteredBy].map(x => x.championId))
    const mf = getMatchupsForChampion('Solo', 'garen', champions, matchupsWr, ex)
    expect(mf.beats).toHaveLength(3)
    expect(mf.counteredBy).toHaveLength(3)
    for (const x of [...mf.beats, ...mf.counteredBy]) expect(ex.has(x.championId)).toBe(false)
  })

  it('infers each threat flag from real champion IDs', () => {
    expect(inferThreatsFromEnemyComp(['soraka'], champions).threats.heavyHealing).toBe(true)
    expect(inferThreatsFromEnemyComp(['lulu'], champions).threats.heavyShields).toBe(true)
    expect(inferThreatsFromEnemyComp(['jinx'], champions).threats.critCarries).toBe(true)
    const tank = inferThreatsFromEnemyComp(['ornn'], champions)
    expect(tank.threats.heavyTanks).toBe(true)
    expect(tank.reasons.heavyTanks).toContain('Ornn')
  })

  it('requires 2 tank-class champions unless one is a super-tank', () => {
    const juggernauts = champions.filter(c => c.subclass === 'Juggernaut' && !exportedThreatIdSets.superTanks.has(c.id))
    expect(juggernauts.length).toBeGreaterThanOrEqual(2)
    expect(inferThreatsFromEnemyComp([juggernauts[0].id], champions).threats.heavyTanks).toBe(false)
    expect(inferThreatsFromEnemyComp([juggernauts[0].id, juggernauts[1].id], champions).threats.heavyTanks).toBe(true)
  })

  it('deduplicates and ignores unknown champion ids', () => {
    const r = inferThreatsFromEnemyComp(['jinx', 'jinx', 'not_a_champion'], champions)
    expect(r.reasons.critCarries).toEqual(['Jinx'])
  })

  it('manual overrides beat inferred values in both directions', () => {
    const inferred = { heavyHealing: true, heavyShields: false, critCarries: false, heavyTanks: false }
    const forcedOff = resolveEffectiveThreats(inferred, { heavyHealing: false })
    const forcedOn = resolveEffectiveThreats(inferred, { heavyShields: true })
    expect(forcedOff.heavyHealing).toBe(false)
    expect(forcedOn.heavyShields).toBe(true)
    expect(forcedOn.heavyHealing).toBe(true)
  })
})
