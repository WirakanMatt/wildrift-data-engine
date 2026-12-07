import type { BuildConfig, Champion, ChampionArchetype, Item, Rune, TargetDummy } from "../types";
import { evaluateBuild } from "./evaluateBuild";
import { FIGHT_WINDOWS, type FightWindow, evaluateKeystoneWindows } from "./keystoneWindows";

/**
 * Head-to-head duel model (Modeled). Each side's damage is computed against the
 * other side's real HP, armor and magic resist (not a generic dummy), over the
 * same 2s / 5s / 10s windows used for keystones. Advantage > 0 favors side A.
 *
 * Per window: fraction of the opponent's effective HP removed, capped at 1
 * (a kill inside the window is a kill; overkill adds nothing), where effective HP
 * is max HP + self shield + omnivamp healing from the damage the opponent deals.
 * advantage = weighted sum over windows of ln(fracA) - ln(fracB).
 *
 * Known gaps (Heuristic, to be modeled): crowd control and mobility (who gets to
 * trade), range and kiting, ally shields/heals, passives not in the ability list,
 * and wave state. A duel is the first-order "stat check", not a full matchup.
 */
export const DUEL_WEIGHTS: Record<FightWindow, number> = { 2: 0.35, 5: 0.4, 10: 0.25 };

const NEUTRAL_TARGET: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };

export interface DuelSide {
  champion: Champion;
  level: number;
  build: BuildConfig;
  archetype: ChampionArchetype;
}

export interface DuelResult {
  /** Positive favors side A. Symmetric: duel(a, b) = -duel(b, a). */
  advantage: number;
  /** Fraction of the opponent's effective HP removed per window (0..1). */
  fractionA: Record<FightWindow, number>;
  fractionB: Record<FightWindow, number>;
}

function defenderOf(side: DuelSide, items: Item[], runes: Rune[]) {
  const ev = evaluateBuild(side.champion, side.level, { ...side.build, keystoneStacks: 0 }, items, runes, NEUTRAL_TARGET);
  const target: TargetDummy = {
    maxHP: ev.stats.maxHP,
    bonusHP: ev.stats.bonusHP,
    armor: ev.stats.armor,
    mr: ev.stats.mr,
  };
  return { target, maxHP: ev.stats.maxHP, shield: ev.selfShield, vamp: ev.stats.vamp };
}

export function duel(a: DuelSide, b: DuelSide, items: Item[], runes: Rune[]): DuelResult {
  const defA = defenderOf(a, items, runes);
  const defB = defenderOf(b, items, runes);
  const dmgA = evaluateKeystoneWindows(a.champion, a.level, a.build, items, runes, defB.target, undefined, a.archetype);
  const dmgB = evaluateKeystoneWindows(b.champion, b.level, b.build, items, runes, defA.target, undefined, b.archetype);
  const fractionA = {} as Record<FightWindow, number>;
  const fractionB = {} as Record<FightWindow, number>;
  let advantage = 0;
  for (const w of FIGHT_WINDOWS) {
    const dA = dmgA.windows[w].damage;
    const dB = dmgB.windows[w].damage;
    // Each side heals from the damage it deals (omnivamp), which raises the opponent's time to kill.
    const effA = defA.maxHP + defA.shield + defA.vamp * dA;
    const effB = defB.maxHP + defB.shield + defB.vamp * dB;
    const fA = Math.min(1, dA / Math.max(1, effB));
    const fB = Math.min(1, dB / Math.max(1, effA));
    fractionA[w] = fA;
    fractionB[w] = fB;
    advantage += DUEL_WEIGHTS[w] * (Math.log(Math.max(1e-6, fA)) - Math.log(Math.max(1e-6, fB)));
  }
  return { advantage, fractionA, fractionB };
}
