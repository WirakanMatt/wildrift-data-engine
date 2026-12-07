import type { BuildConfig, Champion, ChampionArchetype, EvaluationResult, Item, Rune, TargetDummy, ThreatProfile } from "../types";
import { evaluateBuild } from "./evaluateBuild";

// Windowed keystone evaluation (docs/engine-spec.md sections 3-4).
//
// evaluateBuild is a single snapshot. This module calls it with the keystone
// inactive (0 stacks) and fully active, then blends the two over three fight
// windows (2s trade, 5s skirmish, 10s extended fight) using each keystone's
// timing: ramps, cooldowns, proc counts and Ice Overlord's 2.5s resist window.
//
// Keystone constants come from the Tencent CN 7.3 rune tooltips (runes.json
// cnDetailInfo). Timing assumptions marked Heuristic are design choices.

export type FightWindow = 2 | 5 | 10;
/** Global tuning knobs (Estimated; swept against community-build agreement on half the roster, tested on the other half). */
export const TUNING = { durabilityScale: 1 };
export const FIGHT_WINDOWS: readonly FightWindow[] = [2, 5, 10];

/** Seconds for the opening ability combo to land (Heuristic). */
const COMBO_SECONDS = 1.5;
/** Estimated: parsed base cooldowns under 2s are charge or resource gated (Shyvana R, Teemo R): no repeat casts. */
const MIN_REPEAT_COOLDOWN = 2;
/**
 * When the wearer's first immobilize lands (Heuristic): tanks and enchanters
 * open with CC; other champions usually land it inside their combo.
 */
function iceTriggerSeconds(archetype?: ChampionArchetype): number {
  return archetype === "VanguardTank" || archetype === "Enchanter" ? 0.5 : COMBO_SECONDS;
}
/**
 * Ice Overlord triggers on immobilizing a champion. Kit rule (Heuristic, from
 * champion.hardCCSlots / conditionalCCSlots parsed from CN tooltips):
 * - an unconditional hard CC on a basic ability or passive lands in any trade;
 * - CC only on the ultimate, or only behind a condition (wall, both sides),
 *   is not counted on in short trades, only in the extended fight window.
 */
export const ICE_LATE_CC_MIN_WINDOW: FightWindow = 10;
export function iceTriggers(champion: Champion, w: FightWindow): boolean {
  if (champion.hardCC === false) return false;
  const reliable = champion.hardCCSlots;
  if (!reliable) return true; // kit not classified (hand-made mocks): keep the old behavior
  if (reliable.some((s) => s !== "r")) return true;
  const late = reliable.length > 0 || (champion.conditionalCCSlots?.length ?? 0) > 0;
  return late && w >= ICE_LATE_CC_MIN_WINDOW;
}
const ICE_ACTIVE_SECONDS = 2.5; // CN 7.3 tooltip
const GRASP_INTERVAL_SECONDS = 3; // CN 7.3 tooltip
const FIRST_STRIKE_SECONDS = 3; // CN 7.3 tooltip
const FIRST_STRIKE_RELIABILITY = 0.8; // Heuristic: share of fights you hit first
const AERY_RETURN_SECONDS = 2; // Estimated
const FLEET_RECHARGE_SECONDS = 6; // Estimated (charge rates are not published)

/** Cumulative share of enemy damage landed by time t (Heuristic, spec section 4). */
const INCOMING_CURVES: Record<NonNullable<ThreatProfile["enemyComposition"]>, [number, number][]> = {
  DiveAssassin: [[0, 0], [2, 0.55], [5, 0.85], [10, 1]],
  Balanced: [[0, 0], [2, 0.4], [5, 0.75], [10, 1]],
  HeavyFrontline: [[0, 0], [2, 0.3], [5, 0.65], [10, 1]],
  PokeKite: [[0, 0], [2, 0.35], [5, 0.7], [10, 1]],
};

export function incomingShare(t: number, threat?: ThreatProfile): number {
  const curve = INCOMING_CURVES[threat?.enemyComposition ?? "Balanced"];
  if (t <= 0) return 0;
  for (let i = 1; i < curve.length; i++) {
    const [t1, v1] = curve[i];
    if (t <= t1) {
      const [t0, v0] = curve[i - 1];
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return 1;
}

interface WindowWeights { omega: [number, number, number]; damage: number; durability: number }

// Spec section 4 weights, with healing folded into durability and utility dropped
// (not modeled yet), renormalized. Heuristic.
const ARCHETYPE_WEIGHTS: Record<ChampionArchetype, WindowWeights> = {
  ADAssassin: { omega: [0.5, 0.35, 0.15], damage: 0.72, durability: 0.28 },
  APMage: { omega: [0.35, 0.4, 0.25], damage: 0.71, durability: 0.29 },
  APBruiser: { omega: [0.25, 0.4, 0.35], damage: 0.47, durability: 0.53 },
  ADFighter: { omega: [0.25, 0.4, 0.35], damage: 0.47, durability: 0.53 },
  CritMarksman: { omega: [0.15, 0.35, 0.5], damage: 0.78, durability: 0.22 },
  VanguardTank: { omega: [0.2, 0.3, 0.5], damage: 0.2, durability: 0.8 },
  Enchanter: { omega: [0.2, 0.4, 0.4], damage: 0.25, durability: 0.75 },
};

export type WindowFocus = "Standard" | "Burst" | "SustainedDPS" | "Survivability";

export function windowWeights(archetype: ChampionArchetype, focus: WindowFocus = "Standard"): WindowWeights {
  const base = ARCHETYPE_WEIGHTS[archetype];
  if (focus === "Burst") return { omega: [0.6, 0.3, 0.1], damage: Math.min(0.9, base.damage + 0.2), durability: Math.max(0.1, base.durability - 0.2) };
  if (focus === "SustainedDPS") return { ...base, omega: [0.1, 0.3, 0.6] };
  if (focus === "Survivability") return { ...base, damage: Math.max(0.1, base.damage - 0.25), durability: Math.min(0.9, base.durability + 0.25) };
  return base;
}

export interface WindowMetrics { damage: number; durability: number }

export interface KeystoneWindowResult {
  keystoneId: string;
  windows: Record<FightWindow, WindowMetrics>;
}

/** Snapshot stack count for the "active" evaluation. */
function activeStacks(rune: Rune): number {
  if (rune.id === "dark_harvest" || rune.id === "arcane_comet") return 1; // one proc, no banked souls
  return Math.max(1, rune.maxStacks);
}

const OPENER_START_SAMPLES = [0.15, 0.45, 0.75, 1.05, 1.35];
function expectedRepeats(w: number, cooldown: number): number {
  let total = 0;
  for (const s of OPENER_START_SAMPLES) total += Math.max(0, Math.floor((w - s) / cooldown));
  return total / OPENER_START_SAMPLES.length;
}

/**
 * Share of a fight a champion class spends attacking instead of casting or repositioning (Estimated, owner-approved
 * approach in docs/build-math-options.md: class templates instead of full kits). A mage whose kit data is incomplete
 * must not be valued as an auto-attacker. Tuned only on global agreement with community builds (docs/build-agreement.md).
 */
export const AUTO_UPTIME: Record<ChampionArchetype, number> = {
  ADAssassin: 0.55,
  APMage: 0.25,
  APBruiser: 0.7,
  ADFighter: 0.9,
  CritMarksman: 1,
  VanguardTank: 0.5,
  Enchanter: 0.3,
};

function snapshotDamage(ev: EvaluationResult, w: number): number {
  // The opening combo already contains one cast of each ability. A repeat cast only lands once the
  // cooldown has fully elapsed after that first cast, which happens somewhere in the 1.5s opener:
  // average whole repeats over those start times (no fractional casts, no cliff at exact boundaries).
  // Base cooldowns (before haste) under 2s in the parsed data are charge / resource gated (Shyvana R, Teemo R), so they do not repeat (Estimated).
  // Triggered passives (ids ending "_passive", e.g. Sylas) are charge-gated, not cooldown spells, so they do not repeat.
  const repeatCasts = ev.abilityBreakdown.reduce(
    (sum, a) => (a.cooldown > 0 && a.cooldown < 60 && (a.baseCooldown ?? a.cooldown) >= MIN_REPEAT_COOLDOWN && !a.id?.endsWith("_passive") ? sum + a.damage * expectedRepeats(w, a.cooldown) : sum),
    0
  );
  const uptime = AUTO_UPTIME[ev.archetype] ?? 1;
  return ev.comboBurst + (ev.autoDps * uptime + ev.dotDps) * w + repeatCasts;
}

/** Hits on the target by time t: the opening combo plus auto attacks (Modeled). */
function hitsBy(ev: EvaluationResult, t: number, autosOnly: boolean): number {
  const attackRate = ev.avgAutoDamage > 0 ? ev.autoDps / ev.avgAutoDamage : ev.stats.attackSpeed;
  const casts = autosOnly ? 0 : ev.abilityBreakdown.filter((a) => a.damage > 0).length * Math.min(1, t / COMBO_SECONDS);
  return casts + attackRate * t;
}

/** Average of min(1, hits(t)/need) over [from, to]. */
function averageRamp(ev: EvaluationResult, from: number, to: number, need: number, autosOnly: boolean): number {
  if (to <= from) return 0;
  const steps = 20;
  let sum = 0;
  for (let i = 1; i <= steps; i++) {
    sum += Math.min(1, hitsBy(ev, from + ((to - from) * i) / steps, autosOnly) / need);
  }
  return sum / steps;
}

/**
 * Ramp keystones: the opening combo is cast while stacks are still building,
 * so it gets the average stack fraction during the combo; the rest of the
 * window gets the average fraction after the combo.
 */
function rampDamage(off: EvaluationResult, on: EvaluationResult, w: number, need: number, autosOnly: boolean): number {
  const combo0 = off.comboBurst;
  const combo1 = on.comboBurst;
  const sustained0 = snapshotDamage(off, w) - combo0;
  const sustained1 = snapshotDamage(on, w) - combo1;
  const comboFraction = averageRamp(on, 0, Math.min(w, COMBO_SECONDS), need, autosOnly) * 0.5;
  const sustainedFraction = averageRamp(on, Math.min(w, COMBO_SECONDS), w, need, autosOnly);
  return combo0 + (combo1 - combo0) * comboFraction + sustained0 + (sustained1 - sustained0) * sustainedFraction;
}

function blendDamage(rune: Rune, champion: Champion, level: number, off: EvaluationResult, on: EvaluationResult, w: number, archetype?: ChampionArchetype): number {
  const d0 = snapshotDamage(off, w);
  const d1 = snapshotDamage(on, w);
  const procGain = Math.max(0, on.comboBurst - off.comboBurst);
  switch (rune.id) {
    case "conqueror":
      return rampDamage(off, on, w, 6, false);
    case "lethal_tempo":
      return rampDamage(off, on, w, 6, true);
    case "electrocute":
      // Three hits within 3s, cooldown 20-13s: at most one proc per window.
      return d0 + (hitsBy(on, w, false) >= 3 ? procGain : 0);
    case "empowerment": {
      const attackRate = on.avgAutoDamage > 0 ? on.autoDps / on.avgAutoDamage : on.stats.attackSpeed;
      const t3 = 3 / Math.max(0.2, attackRate);
      return d0 + (d1 - d0) * Math.max(0, 1 - t3 / w);
    }
    case "first_strike":
      return d0 + (d1 - d0) * (Math.min(FIRST_STRIKE_SECONDS, w) / w) * FIRST_STRIKE_RELIABILITY;
    case "arcane_comet": {
      const cd = 16 - (8 * (level - 1)) / 14; // CN 7.3: 16-8s by level
      return d0 + procGain * (1 + Math.floor(Math.max(0, w - COMBO_SECONDS) / cd));
    }
    case "dark_harvest":
      // Procs when the target drops under 50% HP: assume not inside a 2s trade (Heuristic).
      return d0 + (w >= 5 ? procGain : 0);
    case "aery":
      return d0 + procGain * Math.ceil(w / AERY_RETURN_SECONDS);
    case "grasp_of_the_undying":
      // CN 7.3: "every 3s in combat" - a fresh fight's first proc is at 3s.
      return d0 + procGain * Math.floor(w / GRASP_INTERVAL_SECONDS);
    case "ice_overlord":
      return d0 + (iceTriggers(champion, w as FightWindow) && w >= iceTriggerSeconds(archetype) + ICE_ACTIVE_SECONDS ? procGain : 0);
    case "fleet_footwork": {
      const procs = 1 + Math.floor(w / FLEET_RECHARGE_SECONDS);
      const attacks = Math.max(1, hitsBy(on, w, true));
      return d0 + (d1 - d0) * Math.min(1, procs / attacks);
    }
    default:
      // Phase Rush (haste applies in both snapshots), Guardian, none.
      return d0;
  }
}

function healing(rune: Rune, champion: Champion, level: number, off: EvaluationResult, on: EvaluationResult, w: number, damage: number): number {
  const ranged = champion.isRanged;
  switch (rune.id) {
    case "conqueror": {
      // Omnivamp only while at max stacks.
      const atMax = Math.max(0, averageRamp(on, 0, w, 6, false) * 2 - 1);
      return Math.max(0, on.stats.vamp - off.stats.vamp) * damage * atMax;
    }
    case "grasp_of_the_undying":
      return on.stats.maxHP * 0.013 * (ranged ? 0.4 : 1) * Math.floor(w / GRASP_INTERVAL_SECONDS);
    case "fleet_footwork": {
      const perProc = 15 + (95 * (level - 1)) / 14 + 0.15 * on.stats.bonusAD + 0.1 * on.stats.ap;
      return perProc * (1 + Math.floor(w / FLEET_RECHARGE_SECONDS));
    }
    default:
      return 0;
  }
}

function durability(rune: Rune, champion: Champion, off: EvaluationResult, on: EvaluationResult, w: number, heal: number, threat?: ThreatProfile, archetype?: ChampionArchetype): number {
  const trigger = iceTriggerSeconds(archetype);
  const incoming = Math.max(1, (threat?.incomingBurst ?? 3000) * incomingShare(w, threat));
  // weightedEHP already contains the self-shield (evaluateBuild effectiveHPBase): do not add it again.
  let ehp = off.weightedEHP;
  if (rune.id === "ice_overlord" && iceTriggers(champion, w as FightWindow) && w > trigger) {
    // Harmonic blend: damage landing inside the 2.5s window meets the boosted resists.
    const end = Math.min(w, trigger + ICE_ACTIVE_SECONDS);
    const share = (incomingShare(end, threat) - incomingShare(trigger, threat)) / Math.max(1e-9, incomingShare(w, threat));
    const active = on.weightedEHP;
    ehp = 1 / (share / active + (1 - share) / ehp);
  }
  return (ehp + heal) / incoming;
}

export function evaluateKeystoneWindows(
  champion: Champion,
  level: number,
  build: BuildConfig,
  allItems: Item[],
  allRunes: Rune[],
  target: TargetDummy,
  threat?: ThreatProfile,
  archetype?: ChampionArchetype
): KeystoneWindowResult {
  const rune = allRunes.find((r) => r.id === build.keystoneId);
  const off = evaluateBuild(champion, level, { ...build, keystoneStacks: 0 }, allItems, allRunes, target, threat);
  const on = rune
    ? evaluateBuild(champion, level, { ...build, keystoneStacks: activeStacks(rune) }, allItems, allRunes, target, threat)
    : off;
  const windows = {} as Record<FightWindow, WindowMetrics>;
  // Item/kit sustain (lifesteal, omnivamp, spellblade and drain heals) as healing per damage dealt.
  const healPerDamage = off.effectiveCombatHealing / Math.max(1, off.comboBurst + off.autoDps * 4);
  for (const w of FIGHT_WINDOWS) {
    const damage = rune ? blendDamage(rune, champion, level, off, on, w, archetype) : snapshotDamage(off, w);
    const heal = (rune ? healing(rune, champion, level, off, on, w, damage) : 0) + healPerDamage * damage;
    windows[w] = { damage, durability: rune ? durability(rune, champion, off, on, w, heal, threat, archetype) : durability({ id: "none", name: "none", slot: "keystone", maxStacks: 0 }, champion, off, off, w, heal, threat) };
  }
  return { keystoneId: build.keystoneId, windows };
}

/**
 * Geometric window score of `result` relative to `reference` (same champion,
 * level and threat). 1.0 means equal to the reference; higher is better.
 */
export function windowScore(result: KeystoneWindowResult, reference: KeystoneWindowResult, weights: WindowWeights): number {
  let log = 0;
  FIGHT_WINDOWS.forEach((w, i) => {
    const r = result.windows[w];
    const b = reference.windows[w];
    log += weights.omega[i] * (
      weights.damage * Math.log(Math.max(1e-9, r.damage) / Math.max(1e-9, b.damage)) +
      weights.durability * TUNING.durabilityScale * Math.log(Math.max(1e-9, r.durability) / Math.max(1e-9, b.durability))
    );
  });
  return Math.exp(log);
}

/** Keystones a champion may use; Ice Overlord needs an immobilize, Aery/Guardian are support keystones. */
export function eligibleKeystones(champion: Champion, archetype: ChampionArchetype, allRunes: Rune[]): Rune[] {
  return allRunes.filter((r) => {
    if (r.slot !== "keystone" || r.id === "none") return false;
    if (r.id === "ice_overlord" && !iceTriggers(champion, ICE_LATE_CC_MIN_WINDOW)) return false;
    if ((r.id === "aery" || r.id === "guardian") && archetype !== "Enchanter") return false;
    return true;
  });
}
