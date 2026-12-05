import type { Champion } from "../types";

export const HYBRID_CHAMPION_IDS = new Set([
  "volibear",
  "jax",
  "shyvana",
  "warwick",
  "udyr",
  "kayle",
  "kaisa",
  "kai_sa",
  "varus",
  "ezreal",
  "katarina",
  "akali",
  "corki",
  "teemo",
  "malphite",
  "amumu",
  "cho_gath",
  "chogath",
  "gragas",
  "shen",
  "galio",
  "twisted_fate",
  "twitch",
  "nasus",
  "nunu",
  "nunu_willump",
  "xin_zhao",
]);

export function isHybridChampion(champion: Champion): boolean {
  return HYBRID_CHAMPION_IDS.has(champion.id.toLowerCase());
}
