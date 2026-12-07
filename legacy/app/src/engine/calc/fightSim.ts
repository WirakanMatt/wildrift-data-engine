import type { BuildConfig, Champion, ChampionArchetype, Item, Rune, TargetDummy } from "../types";
import { evaluateBuild } from "./evaluateBuild";

/**
 * Event-driven 1v1 fight simulator (docs/reevaluation-2026-12-05.md, layer 3).
 *
 * Every number it returns is a sum over `ledger`, the list of timestamped events. Unlike the
 * window math in keystoneWindows.ts / duel.ts, it knows WHO DIES FIRST: a dead actor's future
 * attacks are cancelled, shields absorb before HP, and healing only happens while alive.
 *
 * Evidence: Modeled. Damage per hit comes from evaluateBuild (already mitigated by the opponent's
 * real armor / MR). The timing constants below are Estimated, not measured; the first Practice
 * Tool recordings should replace them (see docs/owner-failing-cases.md, phase E).
 *
 * NOT modeled (reported in `unsupported`, never silently ignored): crowd control, range / kiting,
 * mobility, ally peel, passives that are not in the ability list, wave state.
 */

/** Estimated: first ability lands 0.15s in; further abilities follow every 0.3s (the 1.5s opener). */
export const FIRST_CAST_SECONDS = 0.15;
export const OPENER_CAST_SPACING = 0.3;
/** Estimated: how long a self-shield absorbs once the opener starts. */
export const SHIELD_SECONDS = 3;
/** DoT damage is applied in half-second ticks. */
export const DOT_TICK_SECONDS = 0.5;
export const DEFAULT_HORIZON_SECONDS = 10;
const MAX_EVENT_GROUPS = 5000;
/** Estimated: abilities with a shorter parsed cooldown cast once (they are charge or resource gated). */
export const MIN_REPEAT_COOLDOWN = 2;
/** Estimated: Spellblade-style procs need a cast first and then have this internal cooldown. */
export const PROC_COOLDOWN_SECONDS = 1.5;

/** Estimated: time a melee fighter's gap-closer takes to put it in range. */
export const GAP_CLOSE_SECONDS = 0.3;
/** Ranges closer than this are the same class (no free hits). */
export const RANGE_CLASS_GAP = 100;

export const UNSUPPORTED_MECHANICS = [
  "crowd control",
  "range and kiting",
  "mobility",
  "ally peel and shields",
  "passives outside the ability list",
  "wave state",
] as const;

export interface SimAbility {
  id: string;
  /** Damage after the opponent's mitigation, one cast. */
  damage: number;
  /** Seconds between casts (already includes ability haste). */
  cooldown: number;
  /** Empowered-attack stacks this cast grants (Ambessa Feint: Q 2, W 1, E 1, R 1). */
  feintStacks?: number;
  /**
   * Missing-HP damage (Ambessa R, Cho'Gath-style executes): dealt = fixedDamage + factor x rate x (target missing HP now
   * + fixedDealt when `afterBase`). `damage` is the planning value used for ordering and cooldown checks only.
   */
  missing?: { fixedDamage: number; rate: number; factor: number; afterBase: boolean; fixedDealt: number };
  /**
   * Crowd control this cast applies to the opponent (Measured rules, owner 2026-12-06): "stun" stops the target's autos
   * and casts, "silence" stops casts only. Durations are NOT added: a new CC ends at max(current end, now + duration),
   * so a second CC landing before the first ends extends the total by less than its full length.
   */
  cc?: Array<{ kind: "stun" | "silence"; duration: number }>;
}

export interface SimActor {
  label: string;
  maxHP: number;
  /** Absorbs damage before HP for `shieldSeconds` after the opener starts. */
  shield: number;
  shieldSeconds?: number;
  /** Omnivamp as a fraction of damage dealt (0.1 = 10%). */
  vamp: number;
  /** Extra vamp that only heals from ability damage (Rhaast). */
  abilityVamp?: number;
  attackSpeed: number;
  /** Average mitigated damage per auto attack (crit, on-hit and runes already averaged in). */
  autoDamage: number;
  /** One-off bonus (spellblade, keystone burst) delivered with the first auto after the first cast. */
  procBurst: number;
  /** Sustained damage-over-time per second, ticking from the first cast. */
  dotDps: number;
  abilities: SimAbility[];
  /**
   * Cast-granted empowered attacks (Measured on Ambessa 2026-12-06): each cast adds `feintStacks` stacks (up to
   * maxStacks, each lasting durationSeconds); the next auto consumes one and adds `bonusDamage` (mitigated). The
   * empowered attack also heals with ability vamp (Measured 2026-12-06: the whole attack heals; empowered attacks can crit, already in bonusDamage and autoDamage).
   */
  feint?: { bonusDamage: number; maxStacks: number; durationSeconds: number; attackSpeedBonus?: number };
  /** Seconds before this side can act: a melee fighter walking to a ranged one (range model, owner-approved A1). */
  startDelay?: number;
  /** Override for tests and recordings. Default FIRST_CAST_SECONDS. */
  firstCastAt?: number;
  /** Override for tests and recordings. Default 0.5 / attackSpeed. */
  firstAutoAt?: number;
}

export type LedgerKind = "ability" | "auto" | "proc" | "dot";

export interface LedgerEvent {
  t: number;
  source: "A" | "B";
  kind: LedgerKind;
  /** Ability id for casts. */
  ref?: string;
  /** Damage after mitigation (what the target was about to take). */
  damage: number;
  absorbedByShield: number;
  hpLoss: number;
  /** Damage beyond the target's remaining HP. */
  overkill: number;
  /** Healing the source received from this hit (0 if the source was dead). */
  healed: number;
}

export interface FightResult {
  /** "none" means nobody died inside the horizon; "draw" means both died at the same instant. */
  winner: "A" | "B" | "draw" | "none";
  /** Death times; absent when that actor survived. */
  deathTime: { A?: number; B?: number };
  finalHP: { A: number; B: number };
  maxHP: { A: number; B: number };
  ledger: LedgerEvent[];
  /** Positive favors A, anti-symmetric: fight(a, b) = -fight(b, a). Winner by kill scores 1 to 2, else HP lost difference. */
  advantage: number;
  /**
   * Smooth, anti-symmetric score for search (about -1.5..1.5): HP fraction left on A minus on B at the end,
   * plus up to 0.5 for killing early. Unlike `advantage` it still separates two losing builds.
   */
  score: number;
  horizon: number;
  /** True when the event limit stopped the fight before the horizon; the result is partial. */
  truncated: boolean;
  unsupported: readonly string[];
  evidence: "Modeled";
}

interface ActorState {
  actor: SimActor;
  hp: number;
  shield: number;
  shieldUntil: number;
  alive: boolean;
  nextAuto: number;
  nextTick: number;
  nextCast: number[];
  procArmed: boolean;
  procReadyAt: number;
  firstCastAt: number;
  feintExpiries: number[];
  stunUntil: number;
  silenceUntil: number;
}

const EPS = 1e-9;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function start(actor: SimActor): ActorState {
  const delay = Math.max(0, finite(actor.startDelay ?? 0));
  const firstCastAt = (actor.firstCastAt ?? FIRST_CAST_SECONDS) + delay;
  const as = finite(actor.attackSpeed);
  const usable = actor.abilities.filter((a) => a.damage > 0 && a.cooldown > 0);
  return {
    actor,
    hp: Math.max(0, finite(actor.maxHP)),
    shield: Math.max(0, finite(actor.shield)),
    shieldUntil: firstCastAt + (actor.shieldSeconds ?? SHIELD_SECONDS),
    alive: actor.maxHP > 0,
    nextAuto: as > 0 ? (actor.firstAutoAt ?? 0.5 / as) + delay : Infinity,
    nextTick: actor.dotDps > 0 ? firstCastAt + DOT_TICK_SECONDS : Infinity,
    nextCast: usable.map((_, i) => firstCastAt + i * OPENER_CAST_SPACING),
    procArmed: false,
    procReadyAt: 0,
    firstCastAt,
    feintExpiries: [],
    stunUntil: 0,
    silenceUntil: 0,
  };
}

interface Packet {
  source: "A" | "B";
  kind: LedgerKind;
  ref?: string;
  damage: number;
}

/** Pure fight on plain numbers. Deterministic: same actors in, same ledger out. */
export function runFight(a: SimActor, b: SimActor, horizon = DEFAULT_HORIZON_SECONDS): FightResult {
  const state = { A: start(a), B: start(b) };
  const usable = {
    A: a.abilities.filter((x) => x.damage > 0 && x.cooldown > 0),
    B: b.abilities.filter((x) => x.damage > 0 && x.cooldown > 0),
  };
  const ledger: LedgerEvent[] = [];
  const deathTime: { A?: number; B?: number } = {};
  for (const side of ["A", "B"] as const) if (!state[side].alive) deathTime[side] = 0;
  let truncated = false;

  const nextTime = (): number => {
    let t = Infinity;
    for (const side of ["A", "B"] as const) {
      const s = state[side];
      if (!s.alive) continue;
      t = Math.min(t, s.nextAuto, s.nextTick, ...s.nextCast);
    }
    return t;
  };

  for (let guard = 0; ; guard++) {
    if (guard >= MAX_EVENT_GROUPS) {
      truncated = true;
      break;
    }
    if (!state.A.alive || !state.B.alive) break;
    const t = nextTime();
    if (!Number.isFinite(t) || t > horizon + EPS) break;

    // 1. Collect every action that happens at this instant (both sides, alive at its start).
    const packets: Packet[] = [];
    const ccApplications: Array<{ target: "A" | "B"; kind: "stun" | "silence"; duration: number }> = [];
    for (const side of ["A", "B"] as const) {
      const s = state[side];
      if (!s.alive) continue;
      const as = finite(s.actor.attackSpeed);
      s.nextCast.forEach((when, i) => {
        if (Math.abs(when - t) <= EPS) {
          const ab = usable[side][i];
          const foe = state[side === "A" ? "B" : "A"];
          const live = ab.missing
            ? ab.missing.fixedDamage +
              ab.missing.factor * ab.missing.rate * (Math.max(0, foe.actor.maxHP - foe.hp) + (ab.missing.afterBase ? ab.missing.fixedDealt : 0))
            : ab.damage;
          packets.push({ source: side, kind: "ability", ref: ab.id, damage: live });
          for (const c of ab.cc ?? []) ccApplications.push({ target: side === "A" ? "B" : "A", kind: c.kind, duration: c.duration });
          if (s.actor.procBurst > 0) s.procArmed = true;
          s.nextCast[i] = when + usable[side][i].cooldown;
          const stacks = s.actor.feint ? usable[side][i].feintStacks ?? 0 : 0;
          for (let k = 0; k < stacks; k++) s.feintExpiries.push(t + s.actor.feint!.durationSeconds);
          if (s.actor.feint && s.feintExpiries.length > s.actor.feint.maxStacks) {
            s.feintExpiries.splice(0, s.feintExpiries.length - s.actor.feint.maxStacks);
          }
        }
      });
      if (Math.abs(s.nextAuto - t) <= EPS) {
        s.feintExpiries = s.feintExpiries.filter((e) => e >= t - EPS);
        const empowered = s.actor.feint && s.feintExpiries.length > 0;
        if (empowered) s.feintExpiries.shift();
        packets.push({
          source: side,
          kind: "auto",
          ref: empowered ? "feint" : undefined,
          damage: Math.max(0, finite(s.actor.autoDamage)) + (empowered ? Math.max(0, finite(s.actor.feint!.bonusDamage)) : 0),
        });
        if (s.procArmed && t >= s.procReadyAt - EPS) {
          packets.push({ source: side, kind: "proc", damage: s.actor.procBurst });
          s.procArmed = false;
          s.procReadyAt = t + PROC_COOLDOWN_SECONDS;
        }
        // Feint (Measured text, Estimated size): an empowered attack is 50% faster, so the next auto comes sooner.
        const speed = as * (empowered ? 1 + (s.actor.feint?.attackSpeedBonus ?? 0) : 1);
        s.nextAuto = speed > 0 ? t + 1 / speed : Infinity;
      }
      if (Math.abs(s.nextTick - t) <= EPS) {
        packets.push({ source: side, kind: "dot", damage: Math.max(0, finite(s.actor.dotDps)) * DOT_TICK_SECONDS });
        s.nextTick = t + DOT_TICK_SECONDS;
      }
    }

    // 2. Apply them. Shield first, then HP. Healing waits until all damage at this instant is in.
    const pendingHeals: Array<{ index: number; source: "A" | "B"; amount: number }> = [];
    for (const p of packets) {
      const target = state[p.source === "A" ? "B" : "A"];
      const dmg = Math.max(0, p.damage);
      const shieldActive = target.shield > 0 && t >= target.firstCastAt - EPS ? t <= target.shieldUntil + EPS : false;
      const absorbed = shieldActive ? Math.min(target.shield, dmg) : 0;
      target.shield -= absorbed;
      const afterShield = dmg - absorbed;
      const hpLoss = Math.min(target.hp, afterShield);
      target.hp -= hpLoss;
      const overkill = afterShield - hpLoss;
      const src = state[p.source].actor;
      const vamp = Math.max(0, finite(src.vamp)) + (p.kind === "ability" || p.ref === "feint" ? Math.max(0, finite(src.abilityVamp ?? 0)) : 0);
      const heal = vamp * (dmg - overkill);
      ledger.push({ t, source: p.source, kind: p.kind, ref: p.ref, damage: dmg, absorbedByShield: absorbed, hpLoss, overkill, healed: 0 });
      if (heal > 0) pendingHeals.push({ index: ledger.length - 1, source: p.source, amount: heal });
    }

    // 2b. Crowd control lands after this instant's damage; the target's pending actions wait until it ends.
    for (const c of ccApplications) {
      const victim = state[c.target];
      if (!victim.alive) continue;
      if (c.kind === "stun") victim.stunUntil = Math.max(victim.stunUntil, t + c.duration);
      else victim.silenceUntil = Math.max(victim.silenceUntil, t + c.duration);
      const castBlock = Math.max(victim.stunUntil, victim.silenceUntil);
      const blocked = victim.nextCast.filter((w) => w > t + EPS && w < castBlock - EPS);
      if (blocked.length > 0) {
        const first = Math.min(...blocked);
        victim.nextCast = victim.nextCast.map((w) => (w > t + EPS && w < castBlock - EPS ? castBlock + (w - first) : w));
      }
      if (victim.nextAuto > t + EPS && victim.nextAuto < victim.stunUntil - EPS) victim.nextAuto = victim.stunUntil;
    }

    // 3. Deaths at this instant.
    for (const side of ["A", "B"] as const) {
      const s = state[side];
      if (s.alive && s.hp <= EPS) {
        s.alive = false;
        s.hp = 0;
        deathTime[side] = t;
      }
    }

    // 4. Healing only for sources that are still alive (no healing from beyond the grave).
    for (const h of pendingHeals) {
      const s = state[h.source];
      if (!s.alive) continue;
      const room = Math.max(0, s.actor.maxHP - s.hp);
      const healed = Math.min(room, h.amount);
      s.hp += healed;
      ledger[h.index].healed = healed;
    }

    if (!state.A.alive || !state.B.alive) break;
  }

  const deadA = deathTime.A !== undefined;
  const deadB = deathTime.B !== undefined;
  const winner: FightResult["winner"] =
    deadA && deadB ? (deathTime.A! < deathTime.B! - EPS ? "B" : deathTime.B! < deathTime.A! - EPS ? "A" : "draw") : deadB ? "A" : deadA ? "B" : "none";

  const lostFrac = (side: "A" | "B") => (state[side].actor.maxHP > 0 ? 1 - state[side].hp / state[side].actor.maxHP : 1);
  let advantage: number;
  if (winner === "A") advantage = 1 + state.A.hp / Math.max(1, a.maxHP);
  else if (winner === "B") advantage = -(1 + state.B.hp / Math.max(1, b.maxHP));
  else if (winner === "draw") advantage = 0;
  else advantage = lostFrac("B") - lostFrac("A");

  const frac = (side: "A" | "B") => (state[side].actor.maxHP > 0 ? state[side].hp / state[side].actor.maxHP : 0);
  const timeBonus = (t: number | undefined) => (t === undefined ? 0 : 0.5 * Math.max(0, 1 - t / horizon));
  const score = frac("A") - frac("B") + (winner === "A" ? timeBonus(deathTime.B) : winner === "B" ? -timeBonus(deathTime.A) : 0);

  return {
    winner,
    deathTime,
    finalHP: { A: state.A.hp, B: state.B.hp },
    maxHP: { A: a.maxHP, B: b.maxHP },
    ledger,
    advantage,
    score,
    horizon,
    truncated,
    unsupported: UNSUPPORTED_MECHANICS,
    evidence: "Modeled",
  };
}

export interface SimSide {
  champion: Champion;
  level: number;
  build: BuildConfig;
  archetype: ChampionArchetype;
}

const NEUTRAL_TARGET: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };

/**
 * Builds the two actors from evaluateBuild against each other's REAL defenses (no dummy),
 * then runs the fight. `procBurst` is the part of comboBurst that is not an ability cast or DoT.
 */
export function simulateDuel(a: SimSide, b: SimSide, items: Item[], runes: Rune[], horizon = DEFAULT_HORIZON_SECONDS): FightResult {
  const selfA = evaluateBuild(a.champion, a.level, a.build, items, runes, NEUTRAL_TARGET);
  const selfB = evaluateBuild(b.champion, b.level, b.build, items, runes, NEUTRAL_TARGET);
  const asTarget = (ev: typeof selfA): TargetDummy => ({
    maxHP: ev.stats.maxHP,
    bonusHP: ev.stats.bonusHP,
    armor: ev.stats.armor,
    mr: ev.stats.mr,
  });
  const offA = evaluateBuild(a.champion, a.level, a.build, items, runes, asTarget(selfB));
  const offB = evaluateBuild(b.champion, b.level, b.build, items, runes, asTarget(selfA));
  const actorA = actorFrom("A", offA, selfA, a.champion);
  const actorB = actorFrom("B", offB, selfB, b.champion);
  const closing = closingTime(a.champion, b.champion);
  if (closing.seconds > 0) (closing.melee === "A" ? actorA : actorB).startDelay = closing.seconds;
  const result = runFight(actorA, actorB, horizon);
  // Level 1-4: the engine gives every basic ability a rank at level 1, which is not how skill points work.
  const extra: string[] = [];
  if (Math.min(a.level, b.level) < 5) extra.push("skill-point allocation below level 5 (all basic abilities assumed learned)");
  if (closing.seconds > 0) {
    extra.push(`range: the ranged side gets ${closing.seconds.toFixed(2)}s of free actions while the melee side closes in; kiting after contact is not modeled (Heuristic ranges)`);
  }
  return extra.length ? { ...result, unsupported: [...result.unsupported, ...extra] } : result;
}

/** Seconds the shorter-ranged fighter needs to reach the other (A1, owner-approved): range gap / move speed, or a short dash. */
export function closingTime(a: Champion, b: Champion): { melee: "A" | "B"; seconds: number } {
  const rangeOf = (c: Champion) => c.attackRange ?? (c.isRanged ? 550 : 175);
  const ra = rangeOf(a);
  const rb = rangeOf(b);
  if (Math.abs(ra - rb) < RANGE_CLASS_GAP) return { melee: "A", seconds: 0 };
  const melee = ra < rb ? "A" : "B";
  const m = melee === "A" ? a : b;
  const gap = Math.abs(ra - rb);
  const speed = Math.max(1, (m.moveSpeed ?? 3.5) * 100);
  return { melee, seconds: m.gapCloser ? GAP_CLOSE_SECONDS : gap / speed };
}

function actorFrom(label: string, off: ReturnType<typeof evaluateBuild>, self: ReturnType<typeof evaluateBuild>, champion: Champion): SimActor {
  const feint = champion.passive?.mechanics?.feint;
  const abilityTotal = off.abilityBreakdown.reduce((s, x) => s + x.damage, 0);
  const procBurst = Math.max(0, off.comboBurst - abilityTotal - off.dotBurstContribution - off.onHitComboContribution);
  return {
    label,
    maxHP: self.stats.maxHP,
    shield: self.selfShield,
    vamp: Math.max(0, self.stats.vamp - self.stats.abilityVamp),
    abilityVamp: self.stats.abilityVamp,
    attackSpeed: off.stats.attackSpeed,
    autoDamage: off.avgAutoDamage,
    procBurst,
    dotDps: off.dotDps,
    feint: feint && off.feintBonusDamage > 0 ? { bonusDamage: off.feintBonusDamage, maxStacks: feint.maxStacks, durationSeconds: feint.durationSeconds, attackSpeedBonus: feint.attackSpeedBonus } : undefined,
    abilities: off.abilityBreakdown
      .filter((x) => !x.id?.endsWith("_passive"))
      // Estimated: cooldowns under 2s in the parsed data are charge / resource gated (Shyvana R, Teemo R), not spammable.
      .map((x) => ({ id: x.id ?? x.name, damage: x.damage, cooldown: (x.baseCooldown ?? x.cooldown) < MIN_REPEAT_COOLDOWN ? Infinity : x.cooldown, feintStacks: feint?.stacksByAbility[x.id ?? ""], missing: x.missing })),
  };
}
