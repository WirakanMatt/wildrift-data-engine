import type { Ability, Champion } from "../types";
import { inferChampionArchetype } from "./archetype";
import { isHybridChampion } from "./hybrid";

export function synthesizeArchetypeAbilities(champion: Champion): Ability[] {
  if (isHybridChampion(champion)) {
    return [
      {
        id: "syn_hybrid_primary",
        name: "Hybrid Primary Strike (Archetype)",
        damageType: "physical",
        base: [55, 100, 145, 190],
        scaling: { totalAD: 0.9, ap: 0.55 },
        cooldown: [7, 6, 5, 4],
        hits: 1,
        canCrit: false,
      },
      {
        id: "syn_hybrid_magic",
        name: "Hybrid Elemental Burst (Archetype)",
        damageType: "magic",
        base: [75, 125, 175, 225],
        scaling: { bonusAD: 0.65, ap: 0.75, bonusHP: 0.05 },
        cooldown: [10, 9, 8, 7],
        hits: 1,
        canCrit: false,
      },
      {
        id: "syn_hybrid_ult",
        name: "Hybrid Ultimate (Archetype)",
        damageType: "magic",
        base: [160, 275, 390, 390],
        scaling: { bonusAD: 1.0, ap: 0.9, targetMaxHP: 0.08 },
        cooldown: [75, 65, 55, 55],
        hits: 1,
        canCrit: false,
      },
    ];
  }

  const archetype = inferChampionArchetype(champion);
  switch (archetype) {
    case "APMage":
      return [
        {
          id: "syn_poke",
          name: "Primary Spell (Archetype)",
          damageType: "magic",
          base: [80, 140, 200, 260],
          scaling: { ap: 0.75 },
          cooldown: [7, 6, 5, 4],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_burst",
          name: "Secondary Burst (Archetype)",
          damageType: "magic",
          base: [70, 120, 170, 220],
          scaling: { ap: 0.65 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_ult",
          name: "Ultimate Combo (Archetype)",
          damageType: "magic",
          base: [160, 280, 400, 400],
          scaling: { ap: 0.9 },
          cooldown: [70, 60, 50, 50],
          hits: 1,
          canCrit: false,
        },
      ];
    case "APBruiser":
      return [
        {
          id: "syn_apb_q",
          name: "Skirmish Spell (Archetype)",
          damageType: "magic",
          base: [70, 125, 180, 235],
          scaling: { ap: 0.7, bonusHP: 0.03 },
          cooldown: [6.5, 5.5, 4.5, 3.5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_apb_e",
          name: "Sustained Zone (Archetype)",
          damageType: "magic",
          base: [85, 140, 195, 250],
          scaling: { ap: 0.65 },
          cooldown: [11, 10, 9, 8],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_apb_autos",
          name: "2-Auto Weave (Archetype)",
          damageType: "physical",
          base: [0, 0, 0, 0],
          scaling: { totalAD: 1.0 },
          cooldown: [4, 4, 4, 4],
          hits: 2,
          canCrit: false,
        },
      ];
    case "CritMarksman":
      return [
        {
          id: "syn_spell",
          name: "AD Skillshot (Archetype)",
          damageType: "physical",
          base: [50, 95, 140, 185],
          scaling: { bonusAD: 1.1 },
          cooldown: [8, 7, 6, 5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_autos",
          name: "3-Auto Skirmish (Archetype)",
          damageType: "physical",
          base: [0, 0, 0, 0],
          scaling: { totalAD: 1.0 },
          cooldown: [4, 4, 4, 4],
          hits: 3,
          canCrit: true,
        },
      ];
    case "ADAssassin":
      return [
        {
          id: "syn_q",
          name: "Primary AD Burst (Archetype)",
          damageType: "physical",
          base: [75, 135, 195, 255],
          scaling: { bonusAD: 1.35 },
          cooldown: [7, 6, 5, 4],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_w",
          name: "Secondary AD Strike (Archetype)",
          damageType: "physical",
          base: [60, 105, 150, 195],
          scaling: { bonusAD: 1.1 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_r",
          name: "Finisher Combo (Archetype)",
          damageType: "physical",
          base: [150, 250, 350, 350],
          scaling: { bonusAD: 1.5 },
          cooldown: [65, 55, 45, 45],
          hits: 1,
          canCrit: false,
        },
      ];
    case "VanguardTank":
      return [
        {
          id: "syn_tank_magic",
          name: "Engage / AOE Impact (Archetype)",
          damageType: "magic",
          base: [80, 130, 180, 230],
          scaling: { bonusHP: 0.08, ap: 0.4 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_tank_phys",
          name: "Follow-up Strike (Archetype)",
          damageType: "physical",
          base: [70, 115, 160, 205],
          scaling: { totalAD: 0.8, bonusHP: 0.06 },
          cooldown: [7, 6, 5, 4],
          hits: 1,
          canCrit: false,
        },
      ];
    case "Enchanter":
      return [
        {
          id: "syn_sup_q",
          name: "Utility Poke (Archetype)",
          damageType: "magic",
          base: [75, 120, 165, 210],
          scaling: { ap: 0.65 },
          cooldown: [8, 7, 6, 5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_sup_r",
          name: "Teamfight Ultimate (Archetype)",
          damageType: "magic",
          base: [130, 210, 290, 290],
          scaling: { ap: 0.75 },
          cooldown: [75, 65, 55, 55],
          hits: 1,
          canCrit: false,
        },
      ];
    case "ADFighter":
    default:
      return [
        {
          id: "syn_fighter_q",
          name: "Main Fighter Strike (Archetype)",
          damageType: "physical",
          base: [55, 95, 135, 175],
          scaling: { totalAD: 1.05 },
          cooldown: [6, 5.5, 5, 4.5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_fighter_e",
          name: "Gap-Closer Hit (Archetype)",
          damageType: "physical",
          base: [45, 85, 125, 165],
          scaling: { bonusAD: 0.9 },
          cooldown: [10, 9, 8, 7],
          hits: 1,
          canCrit: false,
        },
        {
          id: "syn_fighter_autos",
          name: "2-Auto Reset (Archetype)",
          damageType: "physical",
          base: [0, 0, 0, 0],
          scaling: { totalAD: 1.0 },
          cooldown: [4, 4, 4, 4],
          hits: 2,
          canCrit: true,
        },
      ];
  }
}
