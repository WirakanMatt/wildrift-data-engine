import type { Champion } from "../types";

export const BASE_CRIT_MULTIPLIER = 2.0;

// Patch 7.3: attack speed cap raised from 2.5 to 3.0 attacks per second
// (official Patch 7.3 notes; see HANDOFF.md).
export const MAX_ATTACK_SPEED = 3.0;

export const CRIT_DAMAGE_MODIFIERS: Record<string, number> = { jhin: 0.8, senna: 0.9, yasuo: 0.9, yone: 0.9 };

export function stackTimeUptime(champion: Champion, attackSpeed: number): number {
  const id = champion.id.toLowerCase();
  if (["garen", "renekton", "jax", "volibear"].includes(id)) return 0.9;
  const cadence = Math.min(1, Math.max(0, (attackSpeed - 0.55) / 1.35));
  const base = champion.subclass === "Marksman" || champion.subclass === "Skirmisher" ? 0.58 : 0.45;
  return Math.min(0.9, Math.max(0.45, base + cadence * 0.25));
}
