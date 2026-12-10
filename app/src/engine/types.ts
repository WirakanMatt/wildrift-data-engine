export type Role = 'Solo' | 'Jungle' | 'Mid' | 'Duo' | 'Support'
export type GameState = 'ahead_even' | 'behind'
export interface ThreatFlags {
  heavyHealing: boolean
  heavyShields: boolean
  critCarries: boolean
  heavyTanks: boolean
}
export interface DraftState {
  bans: string[]
  allyPicks: Partial<Record<Role, string>>
  enemyPicks: Partial<Record<Role, string>>
}
export type ThreatOverrides = Partial<Record<keyof ThreatFlags, boolean>>
export interface ThreatInferenceResult {
  threats: ThreatFlags
  reasons: Record<keyof ThreatFlags, string[]>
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
export interface ComponentStep { name: string; cost: number }
export interface EarlyRecall { back: 1 | 2 | 3; name: string; cost: number; reason: string }
export interface CoreComponentOrder { itemId: string; itemName: string; steps: ComponentStep[] }
export interface AltBuildPlan {
  label: string
  keystoneId: string
  primaryIds: [string, string, string]
  secondaryId: string
  itemIds: string[]
}
export interface MatchPlan {
  role?: Role
  championId: string
  enemyLanerId: string
  gameState: GameState
  runePage: RunePage
  starterItem: Purchase
  firstBack: Purchase
  earlyRecalls?: EarlyRecall[]
  boots: Named
  bootUpgrade?: Named & { cost?: number; reason?: string }
  coreItems: Named[]
  coreComponentOrder?: CoreComponentOrder[]
  flexItems: (Named & { trigger: string })[]
  altBuild?: AltBuildPlan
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
    hp: Growth; mana?: Growth; mr: Growth; armor: Growth; ad: Growth
    attackSpeed: { base: number; ratio: number; baseBonusPct: number; perLevelPct: number }
  }
  abilities?: {
    id: string; base?: number[]; scaling?: Record<string, number | undefined>
    scalingByRank?: Record<string, number[]>; canCrit?: boolean
    cooldown?: number[]; hits?: number; damageType?: string; triggersOnHit?: boolean
  }[]
}
export interface ItemConversion {
  from: string
  to: string
  ratio: number
}
export interface ItemPassive {
  type: string; baseAdMult?: number; apRatio?: number; flat?: number
  meleePct?: number; rangedPct?: number; bonusMultiplier?: number
  targetMaxHpPerSec?: number; pct?: number; totalAdMult?: number
  damageType?: string; durationSec?: number; intervalSec?: number
  bonusHpRatio?: number; healMult?: number; baseDpsMin?: number
  baseDpsMax?: number; bonusHpDpsRatio?: number; healBonusHpPct?: number
  healApRatio?: number; doubleOnHit?: boolean
  healMeleePct?: number; healRangedPct?: number
  autoMaxManaPct?: number; abilityMeleePct?: number; abilityRangedPct?: number
  shieldFlatMelee?: number; shieldAdMelee?: number
  shieldFlatRanged?: number; shieldAdRanged?: number
  meleeMin?: number; meleeMax?: number; rangedMin?: number; rangedMax?: number
  burstMitigation?: number
  healBaseAdMult?: number; healAdMult?: number; healMissingHpPct?: number; cooldownSec?: number
  maxBonusPct?: number; capBonusHP?: number
  armorMrBonus?: number; penPct?: number; onHitMagic?: number
  tenacity?: number; maxHpPct?: number; bonusHpPct?: number; rangedMult?: number
  pctPerSec?: number; amount?: number
  everyN?: number; firstOnly?: boolean; missingHpAmp?: number
  uptime?: number; tag?: string; armorRatio?: number
}
export interface Item extends Named {
  cost: number
  uniqueGroups: string[]
  stats: Record<string, number | undefined>
  conversions?: ItemConversion[]
  passives?: ItemPassive[]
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

