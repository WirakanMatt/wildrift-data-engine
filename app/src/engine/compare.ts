import { canBuy, evaluateCombat, statAt } from './math'
import type { Champion, Item, PlannerData, TargetDummy } from './types'

export type DummyPresetId = 'practice_tool' | 'squishy' | 'bruiser' | 'tank'

export const DUMMY_PRESETS: Record<DummyPresetId, TargetDummy> = {
  practice_tool: {
    maxHP: 10000,
    bonusHP: 0,
    armor: 100,
    mr: 100,
    incomingBurst: 0,
    physicalShare: 0.5,
  },
  squishy: {
    maxHP: 1950,
    bonusHP: 150,
    armor: 75,
    mr: 45,
    incomingBurst: 1900,
    physicalShare: 0.7,
  },
  bruiser: {
    maxHP: 2800,
    bonusHP: 800,
    armor: 120,
    mr: 65,
    incomingBurst: 2200,
    physicalShare: 0.75,
  },
  tank: {
    maxHP: 3700,
    bonusHP: 1600,
    armor: 210,
    mr: 110,
    incomingBurst: 1700,
    physicalShare: 0.55,
  },
}

export interface BuildCandidate {
  label: string
  keystoneId: string
  primaryIds?: [string, string, string]
  secondaryId?: string
  itemIds: string[]
}

export interface WindowReport {
  damage: number
  healing: number
  dps: number
  autos: number
  abilities: number
  itemProcs: number
  keystone: number
}

export interface BuildComparisonRow {
  label: string
  keystoneId: string
  itemIds: string[]
  itemNames: string[]
  legal: boolean
  goldCost: number
  maxMana: number
  aweAD: number
  weightedEHP: number
  hpAfterBurst: number
  short2s: WindowReport
  skirmish5s: WindowReport
  extended10s: WindowReport
  damagePer1000g5s: number
  duelScore5s: number
}

export interface CompareBuildsInput {
  championId: string
  level: number
  target: TargetDummy
  candidates: BuildCandidate[]
  data: PlannerData
  /** When true, Manamune in Slot 1 automatically upgrades to Muramana at level >= 10 (or 2+ items). */
  autoStackSlot1Manamune?: boolean
}

function resolveItems(
  champion: Champion,
  itemIds: string[],
  byId: Map<string, Item>,
  level: number,
  autoStackSlot1Manamune: boolean,
): { resolved: Item[]; legal: boolean } {
  const effectiveIds = [...itemIds]
  if (
    autoStackSlot1Manamune &&
    effectiveIds[0] === 'manamune' &&
    (level >= 10 || effectiveIds.length >= 2)
  ) {
    effectiveIds[0] = 'muramana'
  }
  const resolved: Item[] = []
  let legal = true
  for (const id of effectiveIds) {
    const item = byId.get(id)
    if (!item) throw new Error(`Unknown item in compareBuilds: ${id}`)
    if (!canBuy(champion, resolved, item)) legal = false
    resolved.push(item)
  }
  return { resolved, legal }
}

/** Build a realistic lane opponent target dummy at a given champion level. */
export function buildOpponentDummy(enemy: Champion, level: number, items: Item[] = []): TargetDummy {
  const bonusHP = items.reduce((s, i) => s + (i.stats.hp ?? 0), 0)
  const armor = statAt(enemy, level, 'armor') + items.reduce((s, i) => s + (i.stats.armor ?? 0), 0)
  const mr = statAt(enemy, level, 'mr') + items.reduce((s, i) => s + (i.stats.mr ?? 0), 0)
  const magicSpells = (enemy.abilities ?? []).filter((a) => a.damageType === 'magic').length
  const totalSpells = Math.max(1, (enemy.abilities ?? []).length)
  const physicalShare = 1 - 0.8 * (magicSpells / totalSpells)
  return {
    maxHP: statAt(enemy, level, 'hp') + bonusHP,
    bonusHP,
    armor,
    mr,
    incomingBurst: 600 + 130 * level,
    physicalShare,
  }
}

/** Compare candidate item + keystone builds side-by-side across 2s, 5s, and 10s combat windows. */
export function compareBuilds({
  championId,
  level,
  target,
  candidates,
  data,
  autoStackSlot1Manamune = true,
}: CompareBuildsInput): BuildComparisonRow[] {
  const champion = data.champions.find((c) => c.id === championId)
  if (!champion) throw new Error(`Unknown champion in compareBuilds: ${championId}`)
  const byId = new Map(data.items.map((i) => [i.id, i]))
  const enemyEffectiveHP = target.maxHP * (1 + (target.armor + target.mr) / 200)

  return candidates.map((candidate) => {
    const { resolved, legal } = resolveItems(
      champion,
      candidate.itemIds,
      byId,
      level,
      autoStackSlot1Manamune,
    )
    const evalResult = evaluateCombat(
      champion,
      level,
      resolved,
      {
        keystoneId: candidate.keystoneId,
        primaryIds: candidate.primaryIds,
        secondaryId: candidate.secondaryId,
      },
      target,
    )
    const toWindow = (
      w: typeof evalResult.shortTrade2s,
      seconds: number,
    ): WindowReport => ({
      damage: w.damage,
      healing: w.healing,
      dps: w.damage / seconds,
      autos: w.breakdown.autos,
      abilities: w.breakdown.abilities,
      itemProcs: w.breakdown.itemProcs,
      keystone: w.breakdown.keystone,
    })

    const short2s = toWindow(evalResult.shortTrade2s, 2)
    const skirmish5s = toWindow(evalResult.skirmish5s, 5)
    const extended10s = toWindow(evalResult.extended10s, 10)
    const goldCost = evalResult.meta.goldCost
    const damagePer1000g5s = goldCost > 0 ? (skirmish5s.damage / goldCost) * 1000 : skirmish5s.damage
    const enemyDmgTakenRatio =
      Math.max(0, target.incomingBurst - skirmish5s.healing) / Math.max(1, evalResult.weightedEHP)
    const duelScore5s =
      (skirmish5s.damage / Math.max(1, enemyEffectiveHP)) * (3000 / Math.max(2600, goldCost)) -
      0.5 * enemyDmgTakenRatio

    return {
      label: candidate.label,
      keystoneId: candidate.keystoneId,
      itemIds: resolved.map((i) => i.id),
      itemNames: resolved.map((i) => i.name),
      legal,
      goldCost,
      maxMana: evalResult.meta.maxMana,
      aweAD: evalResult.meta.aweAD,
      weightedEHP: evalResult.weightedEHP,
      hpAfterBurst: evalResult.hpAfterEnemyBurst,
      short2s,
      skirmish5s,
      extended10s,
      damagePer1000g5s,
      duelScore5s,
    }
  })
}
