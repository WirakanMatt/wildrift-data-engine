export type Role = 'Solo' | 'Jungle'
export type GameState = 'ahead_even' | 'behind'
export interface ThreatFlags {
  heavyHealing: boolean
  heavyShields: boolean
  critCarries: boolean
  heavyTanks: boolean
}
export interface CounterPickSuggestion {
  championId: string
  name: string
  winRateDelta: number
  reason: string
  subclass: string
}
export interface RunePage {
  keystoneId: string
  primaryTree: string
  primaryIds: [string, string, string]
  secondaryTree: string
  secondaryId: string
}
interface Named { id: string; name: string }
interface Purchase { name: string; cost: number; reason: string }
export interface MatchPlan {
  role?: Role
  championId: string
  enemyLanerId: string
  gameState: GameState
  runePage: RunePage
  starterItem: Purchase
  firstBack: Purchase
  boots: Named
  coreItems: Named[]
  flexItems: (Named & { trigger: string })[]
  whyBullets: [string, string, string]
}
interface Growth { base: number; perLevel: number }
export interface Champion extends Named {
  subclass: string
  archetype: string
  isRanged: boolean
  damageProfile?: { physical: number; magic: number; true: number }
  growthCurve?: number[]
  hardCC?: boolean
  hardCCSlots?: string[]
  skillSchedule?: Record<string, number[]>
  stats: {
    hp: Growth; mr: Growth; armor: Growth; ad: Growth
    attackSpeed: { base: number; ratio: number; baseBonusPct: number; perLevelPct: number }
  }
  abilities?: {
    id: string; base?: number[]; scaling?: Record<string, number | undefined>
    cooldown?: number[]; hits?: number; damageType?: string
  }[]
}
export interface Item extends Named {
  cost: number
  uniqueGroups: string[]
  stats: Record<string, number | undefined>
  passives?: {
    type: string; baseAdMult?: number; apRatio?: number; flat?: number
    meleePct?: number; rangedPct?: number; bonusMultiplier?: number
    targetMaxHpPerSec?: number; pct?: number; totalAdMult?: number
    damageType?: string; durationSec?: number; intervalSec?: number
    bonusHpRatio?: number; healMult?: number; baseDpsMin?: number
    baseDpsMax?: number; bonusHpDpsRatio?: number; healBonusHpPct?: number
    healApRatio?: number; doubleOnHit?: boolean
  }[]
}
export interface Rune extends Named { slot: string; tree: string; row?: number }
export interface Matchups {
  roles: Record<string, Record<string, { hardCounters: CounterPickSuggestion[] }>>
}
export interface PlannerData {
  champions: Champion[]
  items: Item[]
  runes: Rune[]
  matchupsWr: Matchups
}
export interface PlanInput {
  role?: Role
  championId: string
  enemyLanerId: string
  gameState: GameState
  threats: ThreatFlags
  data: PlannerData
}
export interface TargetDummy {
  maxHP: number; bonusHP: number; armor: number; mr: number
  incomingBurst: number; physicalShare: number
}

