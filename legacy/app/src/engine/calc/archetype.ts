import type { Champion, ChampionArchetype } from "../types";
import { AD_ASSASSIN_IDS, AP_ASSASSIN_IDS, AP_BRUISER_IDS, CRIT_MARKSMAN_IDS, ENCHANTER_IDS, VANGUARD_TANK_IDS } from "./championSets";

export function inferChampionArchetype(champion: Champion): ChampionArchetype {
  const cid = champion.id.toLowerCase();
  const magicShare = champion.damageProfile?.magic ?? 0;

  if (champion.subclass || champion.championClass) {
    const sub = champion.subclass;
    const cls = champion.championClass;
    if (sub === "Enchanter") return "Enchanter";
    if (sub === "Vanguard" || sub === "Warden" || cls === "Tank") {
      return "VanguardTank";
    }
    if (sub === "Catcher") {
      if (cid === "zyra") return "APMage";
      if (cid === "bard") return "Enchanter";
      return "VanguardTank";
    }
    if (sub === "Marksman" || cls === "Marksman") return "CritMarksman";
    if (sub === "Juggernaut" || sub === "Diver") {
      return magicShare >= 0.6 || AP_BRUISER_IDS.has(cid) ? "APBruiser" : "ADFighter";
    }
    if (sub === "Skirmisher") {
      if (magicShare >= 0.6 || AP_BRUISER_IDS.has(cid)) return "APBruiser";
      if (CRIT_MARKSMAN_IDS.has(cid)) return "CritMarksman";
      return "ADFighter";
    }
    if (sub === "Assassin") {
      return magicShare >= 0.6 || AP_ASSASSIN_IDS.has(cid) || AP_BRUISER_IDS.has(cid)
        ? "APMage"
        : "ADAssassin";
    }
    if (sub === "Artillery" || sub === "Burst") {
      if (cls === "Fighter") return "ADFighter";
      if (AP_BRUISER_IDS.has(cid)) return "APBruiser";
      return "APMage";
    }
    if (sub === "Battlemage") {
      return AP_BRUISER_IDS.has(cid) ? "APBruiser" : "APMage";
    }
    if (sub === "Specialist") {
      if (champion.archetype === "Tank" || champion.archetype === "VanguardTank" || VANGUARD_TANK_IDS.has(cid)) {
        return "VanguardTank";
      }
      if (AP_BRUISER_IDS.has(cid)) return "APBruiser";
      if (CRIT_MARKSMAN_IDS.has(cid)) return "CritMarksman";
      if (magicShare >= 0.6) return "APMage";
      return "ADFighter";
    }
  }

  if (champion.archetype) {
    if (champion.archetype === "Tank" || champion.archetype === "VanguardTank") {
      return "VanguardTank";
    }
    if (
      champion.archetype === "Enchanter" ||
      champion.archetype === "ADFighter" ||
      champion.archetype === "APBruiser" ||
      champion.archetype === "ADAssassin" ||
      champion.archetype === "CritMarksman" ||
      champion.archetype === "APMage"
    ) {
      return champion.archetype;
    }
  }
  if (ENCHANTER_IDS.has(cid)) return "Enchanter";
  if (AD_ASSASSIN_IDS.has(cid)) return "ADAssassin";
  if (VANGUARD_TANK_IDS.has(cid)) return "VanguardTank";
  if (AP_BRUISER_IDS.has(cid)) return "APBruiser";
  if (CRIT_MARKSMAN_IDS.has(cid)) return "CritMarksman";
  if (AP_ASSASSIN_IDS.has(cid)) return "APMage";

  if (champion.abilities.length > 0) {
    if (champion.abilities.some((a) => (a.scaling.bonusAD ?? 0) > 1.3)) {
      return "ADAssassin";
    }
    const hasApScaling = champion.abilities.some((a) => (a.scaling.ap ?? 0) >= 0.5);
    const hasAdScaling = champion.abilities.some(
      (a) => (a.scaling.totalAD ?? 0) + (a.scaling.bonusAD ?? 0) >= 0.8
    );
    if (hasApScaling && !hasAdScaling) return "APMage";
    if (hasAdScaling && !champion.isRanged) return "ADFighter";
  }

  const roles = (champion.roles ?? []).map((r) => r.toLowerCase());
  const hasRole = (...tokens: string[]) =>
    roles.some((r) => tokens.some((t) => r.includes(t)));

  if (hasRole("辅助", "support") && hasRole("坦克", "tank")) return "VanguardTank";
  if (hasRole("射手", "marksman")) return "CritMarksman";
  if (hasRole("法师", "mage")) return "APMage";
  if (hasRole("刺客", "assassin")) return "ADAssassin";
  if (hasRole("战士", "fighter")) return "ADFighter";
  if (hasRole("坦克", "tank")) return "VanguardTank";
  if (hasRole("辅助", "support")) return "Enchanter";

  return champion.isRanged ? "CritMarksman" : "ADFighter";
}
