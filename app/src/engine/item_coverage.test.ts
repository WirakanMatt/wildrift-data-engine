import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import champions from '../../public/data/champions.json'
import items from '../../public/data/items.json'
import overrides from '../../public/data/overrides.json'

const byId = new Map(items.map(item => [item.id, item]))

describe('patch 7.3h item coverage', () => {
  it('resolves every override against the active patch catalogs', () => {
    expect(overrides.patch).toBe('7.3h')
    const championIds = new Set(champions.map(c => c.id))
    expect(overrides.champions.map(c => c.id).filter(id => !championIds.has(id))).toEqual([])
    expect(overrides.items.map(i => i.id).filter(id => !byId.has(id))).toEqual([])
  })

  it('keeps the live Bloodthirster and Collector stats authoritative', () => {
    expect(overrides.items.map(i => i.id)).not.toContain('bloodthirster')
    expect(overrides.items.map(i => i.id)).not.toContain('the_collector')
    const stats = byId.get('bloodthirster')?.stats
    expect(stats).toMatchObject({ ad: 75, vamp: 0.15 })
    expect(stats).not.toHaveProperty('critChance')
    expect(byId.get('the_collector')?.stats).toMatchObject({ ad: 50, flatArmorPen: 10, critChance: 0.25 })
  })

  it('uses the melee BotRK buff in both catalogs', () => {
    for (const catalog of [items, overrides.items]) {
      const blade = catalog.find(item => item.id === 'blade_of_the_ruined_king')
      expect(blade?.passives).toContainEqual(expect.objectContaining({
        type: 'onHitTargetCurrentHpPhysical', meleePct: 0.09,
      }))
    }
  })

  it('includes Fated Ashes and populated Gluttonous Greaves', () => {
    expect(byId.get('fated_ashes')).toMatchObject({ cost: 800, stats: { ap: 30 } })
    expect(Object.keys(byId.get('gluttonous_greaves')?.stats ?? {})).not.toHaveLength(0)
  })

  it('gives every completed item stats', () => {
    expect(items.filter(i => i.cost >= 2000 && !Object.keys(i.stats ?? {}).length).map(i => i.id)).toEqual([])
  })

  it('covers every catalog passive with an explicit type check in combat math', () => {
    const math = readFileSync(new URL('./math.ts', import.meta.url), 'utf8')
    const handled = new Set(Array.from(math.matchAll(/\.type\s*[!=]==\s*['"]([^'"]+)['"]/g), match => match[1]))
    const used = new Set(items.flatMap(i => (i.passives ?? []).map(p => p.type)))
    expect([...used].filter(type => !handled.has(type))).toEqual([])
  })
})
