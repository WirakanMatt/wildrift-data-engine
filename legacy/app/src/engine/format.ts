import type { Ability, Item, Rune } from "./types";

const ROLE_LABELS: Record<string, string> = {
  战士: "Fighter",
  法师: "Mage",
  射手: "Marksman",
  刺客: "Assassin",
  坦克: "Tank",
  辅助: "Support",
};

/**
 * Translates Tencent CN or English champion role tags into clean English labels.
 */
export function formatChampionRoles(roles?: string[]): string {
  if (!roles || roles.length === 0) return "";
  return roles.map((r) => ROLE_LABELS[r] ?? r).join("/");
}

/**
 * Formats an item's primary stats into a concise one-line summary for UI cards and pickers.
 */
export function formatItemStatsSummary(item: Item): string {
  const s = item.stats;
  const parts: string[] = [];
  if (s.ad) parts.push(`+${s.ad} AD`);
  if (s.ap) parts.push(`+${s.ap} AP`);
  if (s.hp) parts.push(`+${s.hp} HP`);
  if (s.mana) parts.push(`+${s.mana} Mana`);
  if (s.armor) parts.push(`+${s.armor} Armor`);
  if (s.mr) parts.push(`+${s.mr} MR`);
  if (s.attackSpeedPct) parts.push(`+${s.attackSpeedPct}% AS`);
  if (s.moveSpeedPct) parts.push(`+${s.moveSpeedPct}% MS`);
  if (s.abilityHaste) parts.push(`+${s.abilityHaste} Haste`);
  if (s.critChance && Math.round(s.critChance * 100) > 0) parts.push(`+${Math.round(s.critChance * 100)}% Crit`);
  if (s.flatArmorPen) parts.push(`+${s.flatArmorPen} Flat Pen`);
  if (s.percentArmorPen) parts.push(`+${Math.round(s.percentArmorPen * 100)}% AR Pen`);
  if (s.percentArmorReduction) parts.push(`${Math.round(s.percentArmorReduction * 100)}% Shred`);
  if (s.flatMagicPen) parts.push(`+${s.flatMagicPen} Magic Pen`);
  if (s.percentMagicPen) parts.push(`+${Math.round(s.percentMagicPen * 100)}% MR Pen`);
  if (s.healShieldPower) parts.push(`+${Math.round(s.healShieldPower * 100)}% H&S Power`);
  if (s.tenacity) parts.push(`+${Math.round(s.tenacity * 100)}% Tenacity`);
  if (s.vamp) parts.push(`+${Math.round(s.vamp * 100)}% Vamp`);
  return parts.length > 0 ? parts.join(" • ") : "Passive / Utility Item";
}

/**
 * Formats an ability's scaling ratios and crit/hit properties into a readable string.
 */
export function formatAbilityRatios(ability: Ability): string {
  const sc = ability.scaling;
  const parts: string[] = [];
  if (sc.bonusAD) parts.push(`+${Math.round(sc.bonusAD * 100)}% Bonus AD`);
  if (sc.totalAD) parts.push(`+${Math.round(sc.totalAD * 100)}% Total AD`);
  if (sc.ap) parts.push(`+${Math.round(sc.ap * 100)}% AP`);
  if (sc.bonusHP) parts.push(`+${Math.round(sc.bonusHP * 100)}% Bonus HP`);
  if (sc.targetMaxHP) parts.push(`+${Math.round(sc.targetMaxHP * 100)}% Target Max HP`);
  const baseText = parts.length > 0 ? parts.join(" • ") : "Base Damage Only";
  const suffixes: string[] = [];
  if (ability.hits > 1) suffixes.push(`${ability.hits} Hits`);
  if (ability.canCrit) suffixes.push("Can Crit");
  return suffixes.length > 0 ? `${baseText} (${suffixes.join(", ")})` : baseText;
}

/**
 * Formats exact numeric scaling bonuses of a Keystone or Minor Rune.
 */
export function formatRuneScaling(rune: Rune): string {
  const parts: string[] = [];
  if (rune.perStackAdaptiveAD) {
    parts.push(
      `+${rune.perStackAdaptiveAD.min}–${rune.perStackAdaptiveAD.max} AD/stack`
    );
  }
  if (rune.perStackAdaptiveAP) {
    parts.push(
      `+${rune.perStackAdaptiveAP.min}–${rune.perStackAdaptiveAP.max} AP/stack`
    );
  }
  if (rune.atMaxStacksOmnivamp) {
    parts.push(
      `${Math.round(rune.atMaxStacksOmnivamp.melee * 100)}%/${Math.round(
        rune.atMaxStacksOmnivamp.ranged * 100
      )}% Omnivamp (Melee/Ranged)`
    );
  }
  if (rune.atMaxStacksDamageAmp) {
    parts.push(
      `+${Math.round(rune.atMaxStacksDamageAmp.melee * 100)}%${
        rune.atMaxStacksDamageAmp.ranged !== rune.atMaxStacksDamageAmp.melee
          ? `/${Math.round(rune.atMaxStacksDamageAmp.ranged * 100)}%`
          : ""
      } Damage Amp`
    );
  }
  if (rune.perStackAttackSpeedPct) {
    parts.push(
      `+${rune.perStackAttackSpeedPct.melee}%/${rune.perStackAttackSpeedPct.ranged}% AS/stack`
    );
  }
  if (rune.onHitMaxStackDamage) {
    const oh = rune.onHitMaxStackDamage;
    parts.push(
      `${oh.meleeMin}–${oh.meleeMax} (${oh.rangedMin}–${oh.rangedMax} ranged) On-Hit`
    );
  }
  if (rune.energizedAttackSpeedPct) {
    parts.push(`+${rune.energizedAttackSpeedPct}% Energized AS`);
  }
  if (rune.procDamage) {
    const pd = rune.procDamage;
    const baseStr = pd.min === pd.max ? `${pd.min}` : `${pd.min}–${pd.max}`;
    const ratios: string[] = [baseStr];
    if (pd.perStack) ratios.push(`+${pd.perStack}/stack`);
    if (pd.bonusAD) ratios.push(`+${Math.round(pd.bonusAD * 100)}% bAD`);
    if (pd.ap) ratios.push(`+${Math.round(pd.ap * 100)}% AP`);
    if (pd.bonusHP) ratios.push(`+${Math.round(pd.bonusHP * 100)}% bHP`);
    parts.push(`Proc: ${ratios.join(" ")}`);
  }
  if (rune.bonusTrueDamagePct) {
    parts.push(`+${Math.round(rune.bonusTrueDamagePct * 100)}% Bonus True Dmg`);
  }
  if (rune.graspMaxHpPct) {
    parts.push(`${Math.round(rune.graspMaxHpPct * 100)}% Max HP Magic Proc`);
  }
  if (rune.bonusAbilityHaste) {
    parts.push(`+${rune.bonusAbilityHaste} Ability Haste`);
  }
  if (rune.bonusResistFlat) {
    parts.push(`+${rune.bonusResistFlat} Armor & MR`);
  }
  return parts.join(" • ");
}
