import { analyzeChampionKit } from "../calculator";
import type { Champion, ChampionArchetype, ChampionKitAnalysis, Rune, RunePage } from "../types";
import { CRIT_SKIRMISHER_IDS, ON_HIT_MARKSMAN_IDS, WAVE1_DRAIN_BRUISER_IDS, WAVE1_GRASP_IDS, WAVE1_HYBRID_DIVER_IDS, WAVE1_ON_HIT_BRUISER_IDS, WAVE4_BATTLEMAGE_IDS, WAVE4_BURN_ZONE_IDS, WAVE4_BURST_MAGE_IDS, WAVE5_TANK_SUPPORT_IDS, WAVE6_ENCHANTER_IDS, isAdArtilleryCaster, isApBurstAssassin, isSpellWeavingCritCaster } from "./idSets";
import type { StrategyFocus } from "./strategyTypes";

export function defaultRuneTemplate(
  archetype: ChampionArchetype,
  focus: StrategyFocus,
  isManaless: boolean,
  allRunes: Rune[],
  isMeleeHybrid = false,
  champion?: Champion,
  kitAnalysis?: ChampionKitAnalysis
): { keystoneId: string; keystoneStacks: number; runePage: RunePage } {
  const runeIds = new Set(allRunes.map((r) => r.id));
  const pick = (preferred: string, fallback: string) =>
    runeIds.has(preferred) ? preferred : fallback;
  if (champion?.id.toLowerCase() === "darius" && runeIds.has("conqueror")) {
    return {
      keystoneId: "conqueror",
      keystoneStacks: allRunes.find((rune) => rune.id === "conqueror")?.maxStacks ?? 0,
      runePage: {
        primaryTree: "Precision",
        primaryRow1: pick("brutal", "battle_zeal"),
        primaryRow2: pick("last_stand", "cut_down"),
        primaryRow3: pick("legend_haste", "legend_alacrity"),
        secondaryTree: "Resolve",
        secondaryRune: pick("bone_plating", "overgrowth"),
      },
    };
  }
  const resolvedKit =
    kitAnalysis ?? (champion ? analyzeChampionKit(champion) : undefined);
  const isArtilleryAd = Boolean(
    champion && isAdArtilleryCaster(champion, resolvedKit)
  );
  const isSpellCritNoAs = Boolean(
    champion &&
      resolvedKit &&
      isSpellWeavingCritCaster(champion, resolvedKit) &&
      !resolvedKit.needsAttackSpeed
  );

  const wave1Id = champion?.id.toLowerCase() ?? "";
  if (champion && (WAVE1_DRAIN_BRUISER_IDS.has(wave1Id) || WAVE1_HYBRID_DIVER_IDS.has(wave1Id) || WAVE1_ON_HIT_BRUISER_IDS.has(wave1Id) || WAVE1_GRASP_IDS.has(wave1Id) || wave1Id === "gnar")) {
    const keystoneId = pick(
      wave1Id === "gnar"
        ? "fleet_footwork"
        : WAVE1_GRASP_IDS.has(wave1Id)
        ? "grasp_of_the_undying"
        : "conqueror",
      "conqueror"
    );
    const grasp = keystoneId === "grasp_of_the_undying";
    const runePage: RunePage = grasp
      ? {
          primaryTree: "Resolve",
          primaryRow1: pick("unshakeable", "courage_of_the_colossus"),
          primaryRow2: pick("bone_plating", "second_wind"),
          primaryRow3: pick("overgrowth", "perseverance"),
          secondaryTree: "Precision",
          secondaryRune: pick("legend_haste", "legend_alacrity"),
        }
      : {
          primaryTree: "Precision",
          primaryRow1: pick("brutal", "triumph"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick(
            wave1Id === "gnar" ? "legend_alacrity" : "legend_haste",
            "legend_alacrity"
          ),
          secondaryTree: "Resolve",
          secondaryRune: pick("overgrowth", "bone_plating"),
        };
    const keystoneObj = allRunes.find((r) => r.id === keystoneId);
    return {
      keystoneId,
      keystoneStacks: keystoneObj?.maxStacks ?? 0,
      runePage,
    };
  }

  if (champion) {
    const cid = champion.id.toLowerCase();
    const wave2DoubleCrit = CRIT_SKIRMISHER_IDS.has(cid);
    const wave3OnHit = ON_HIT_MARKSMAN_IDS.has(cid);
    if (cid === "kayn_rhaast") {
      const keystoneId = pick("conqueror", "first_strike");
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Precision",
          primaryRow1: pick("battle_zeal", "brutal"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick("legend_haste", "legend_alacrity"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }
    if (cid === "kayn_shadow") {
      const keystoneId = pick(
        focus === "Burst" ? "electrocute" : "first_strike",
        "conqueror"
      );
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Domination",
          primaryRow1: pick("sudden_impact", "cheap_shot"),
          primaryRow2: pick("chain_assault", "tyrant"),
          primaryRow3: pick("eyeball_collector", "relentless_hunter"),
          secondaryTree: "Precision",
          secondaryRune: pick("cut_down", "legend_haste"),
        },
      };
    }
    if (wave2DoubleCrit) {
      const keystoneId = pick("conqueror", "lethal_tempo");
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Precision",
          primaryRow1: pick("brutal", "triumph"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick("legend_alacrity", "legend_haste"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }
    if (wave3OnHit) {
      const keystoneId = pick("lethal_tempo", pick("empowerment", "conqueror"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Precision",
          primaryRow1: pick("brutal", "triumph"),
          primaryRow2: pick("cut_down", "coup_de_grace"),
          primaryRow3: pick("legend_alacrity", "legend_haste"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }

    if (WAVE5_TANK_SUPPORT_IDS.has(cid)) {
      const keystoneId = pick("aftershock", pick("ice_overlord", "guardian"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Resolve",
          primaryRow1: pick("font_of_life", "unshakeable"),
          primaryRow2: pick("bone_plating", "second_wind"),
          primaryRow3: pick("overgrowth", "perseverance"),
          secondaryTree: "Sorcery",
          secondaryRune: pick("glacial_augment", "revitalize"),
        },
      };
    }
    if (WAVE6_ENCHANTER_IDS.has(cid)) {
      const keystoneId = pick(focus === "Survivability" ? "guardian" : "aery", "arcane_comet");
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Sorcery",
          primaryRow1: pick("manaflow_band", "font_of_life"),
          primaryRow2: pick("transcendence", "celerity"),
          primaryRow3: pick("gathering_storm", "scorch"),
          secondaryTree: "Resolve",
          secondaryRune: pick("revitalize", "bone_plating"),
        },
      };
    }
    if (cid === "rakan" || cid === "bard" || cid === "senna" || cid === "zyra" || cid === "lux") {
      const keystoneId = pick(
        cid === "senna" ? "fleet_footwork" : "glacial_augment",
        pick(cid === "senna" ? "aery" : "guardian", "arcane_comet")
      );
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: cid === "senna" ? "Precision" : "Resolve",
          primaryRow1: pick("font_of_life", "sudden_impact"),
          primaryRow2: pick("bone_plating", "second_wind"),
          primaryRow3: pick("revitalize", "overgrowth"),
          secondaryTree: "Sorcery",
          secondaryRune: pick("aery", "transcendence"),
        },
      };
    }
    if (WAVE4_BURN_ZONE_IDS.has(cid)) {
      const keystoneId = pick("arcane_comet", pick("electrocute", "first_strike"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: "Sorcery",
          primaryRow1: pick("manaflow_band", "axiom_arcanist"),
          primaryRow2: pick("transcendence", "absolute_focus"),
          primaryRow3: pick("scorch", "gathering_storm"),
          secondaryTree: "Domination",
          secondaryRune: pick("cheap_shot", "eyeball_collector"),
        },
      };
    }
    if (WAVE4_BATTLEMAGE_IDS.has(cid)) {
      const keystoneId = pick("conqueror", pick("phase_rush", "first_strike"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: keystoneId === "phase_rush" ? "Sorcery" : "Precision",
          primaryRow1: pick("battle_zeal", "brutal"),
          primaryRow2: pick("last_stand", "cut_down"),
          primaryRow3: pick("legend_haste", "transcendence"),
          secondaryTree: "Resolve",
          secondaryRune: pick("bone_plating", "overgrowth"),
        },
      };
    }
    if (WAVE4_BURST_MAGE_IDS.has(cid)) {
      const keystoneId = pick(focus === "Burst" ? "electrocute" : "first_strike", pick("arcane_comet", "conqueror"));
      return {
        keystoneId,
        keystoneStacks: allRunes.find((r) => r.id === keystoneId)?.maxStacks ?? 0,
        runePage: {
          primaryTree: keystoneId === "electrocute" ? "Domination" : "Sorcery",
          primaryRow1: pick("manaflow_band", "sudden_impact"),
          primaryRow2: pick("transcendence", "absolute_focus"),
          primaryRow3: pick("scorch", "gathering_storm"),
          secondaryTree: "Precision",
          secondaryRune: pick("cut_down", "coup_de_grace"),
        },
      };
    }
  }

  let keystoneId = "conqueror";
  let runePage: RunePage;

  if (isArtilleryAd) {
    if (focus === "Survivability" || focus === "SustainedDPS") {
      keystoneId = pick("conqueror", pick("first_strike", "electrocute"));
      runePage = {
        primaryTree: "Precision",
        primaryRow1: pick("brutal", "triumph"),
        primaryRow2:
          focus === "Survivability"
            ? pick("last_stand", "cut_down")
            : pick("cut_down", "last_stand"),
        primaryRow3: pick("legend_haste", "legend_bloodline"),
        secondaryTree: "Resolve",
        secondaryRune:
          focus === "Survivability"
            ? pick("bone_plating", "overgrowth")
            : pick("overgrowth", "bone_plating"),
      };
    } else {
      keystoneId = pick("first_strike", pick("electrocute", "conqueror"));
      runePage = {
        primaryTree: "Sorcery",
        primaryRow1: isManaless
          ? pick("axiom_arcanist", "botanist")
          : pick("manaflow_band", "axiom_arcanist"),
        primaryRow2: pick("transcendence", "absolute_focus"),
        primaryRow3: pick("gathering_storm", "scorch"),
        secondaryTree: runeIds.has("cut_down") ? "Precision" : "Domination",
        secondaryRune: runeIds.has("cut_down")
          ? "cut_down"
          : pick("sudden_impact", "eyeball_collector"),
      };
    }
  } else if (archetype === "Enchanter") {
    keystoneId =
      focus === "Survivability"
        ? pick("guardian", pick("aery", "conqueror"))
        : focus === "Burst"
        ? pick("arcane_comet", pick("aery", "first_strike"))
        : pick("aery", pick("arcane_comet", "first_strike"));
    runePage = {
      primaryTree: "Sorcery",
      primaryRow1: isManaless
        ? pick("axiom_arcanist", "botanist")
        : pick("manaflow_band", "axiom_arcanist"),
      primaryRow2: pick("transcendence", "celerity"),
      primaryRow3: pick("gathering_storm", "scorch"),
      secondaryTree: "Resolve",
      secondaryRune: pick("revitalize", "bone_plating"),
    };
  } else if (archetype === "VanguardTank") {
    keystoneId =
      focus === "SustainedDPS"
        ? pick("grasp_of_the_undying", pick("ice_overlord", "conqueror"))
        : focus === "Survivability"
        ? pick("ice_overlord", pick("guardian", "grasp_of_the_undying"))
        : pick("ice_overlord", pick("grasp_of_the_undying", "conqueror"));
    const usePrecisionSec =
      (focus === "SustainedDPS" || focus === "Burst") &&
      (runeIds.has("legend_haste") || runeIds.has("cut_down"));
    runePage = {
      primaryTree: "Resolve",
      primaryRow1: pick("unshakeable", "courage_of_the_colossus"),
      primaryRow2: pick("bone_plating", "second_wind"),
      primaryRow3: pick("overgrowth", "perseverance"),
      secondaryTree: usePrecisionSec ? "Precision" : "Sorcery",
      secondaryRune: usePrecisionSec
        ? focus === "Burst"
          ? pick("cut_down", pick("legend_haste", "triumph"))
          : pick("legend_haste", "triumph")
        : pick("transcendence", "gathering_storm"),
    };
  } else if (archetype === "APBruiser") {
    keystoneId = pick("conqueror", "electrocute");
    runePage = {
      primaryTree: "Precision",
      primaryRow1: pick("battle_zeal", "brutal"),
      primaryRow2:
        focus === "SustainedDPS"
          ? pick("cut_down", "last_stand")
          : pick("last_stand", "cut_down"),
      primaryRow3: pick("legend_haste", "legend_bloodline"),
      secondaryTree: "Resolve",
      secondaryRune:
        focus === "Survivability"
          ? pick("bone_plating", "overgrowth")
          : pick("overgrowth", "unshakeable"),
    };
  } else if (archetype === "ADAssassin" && !isMeleeHybrid) {
    keystoneId =
      focus === "Survivability" || focus === "SustainedDPS"
        ? pick("conqueror", pick("first_strike", "electrocute"))
        : focus === "Burst"
        ? pick("electrocute", pick("first_strike", "conqueror"))
        : pick("first_strike", pick("electrocute", "conqueror"));
    runePage = {
      primaryTree: "Domination",
      primaryRow1: pick("sudden_impact", "cheap_shot"),
      primaryRow2: pick("chain_assault", "tyrant"),
      primaryRow3: pick("eyeball_collector", "relentless_hunter"),
      secondaryTree: focus === "Survivability" ? "Resolve" : "Precision",
      secondaryRune:
        focus === "Survivability"
          ? pick("bone_plating", "overgrowth")
          : pick("cut_down", "coup_de_grace"),
    };
  } else if (archetype === "CritMarksman") {
    if (isSpellCritNoAs) {
      keystoneId =
        focus === "Burst"
          ? pick("first_strike", pick("fleet_footwork", "empowerment"))
          : focus === "SustainedDPS"
          ? pick("empowerment", pick("fleet_footwork", "first_strike"))
          : pick("fleet_footwork", pick("first_strike", "empowerment"));
      runePage =
        keystoneId === "first_strike"
          ? {
              primaryTree: "Sorcery",
              primaryRow1: isManaless
                ? pick("axiom_arcanist", "botanist")
                : pick("manaflow_band", "axiom_arcanist"),
              primaryRow2: pick("transcendence", "absolute_focus"),
              primaryRow3: pick("gathering_storm", "scorch"),
              secondaryTree: "Precision",
              secondaryRune: pick("cut_down", "legend_haste"),
            }
          : {
              primaryTree: "Precision",
              primaryRow1: pick("brutal", "triumph"),
              primaryRow2: pick("cut_down", "coup_de_grace"),
              primaryRow3: pick("legend_haste", "legend_bloodline"),
              secondaryTree: focus === "Survivability" ? "Resolve" : "Domination",
              secondaryRune:
                focus === "Survivability"
                  ? pick("bone_plating", "overgrowth")
                  : pick("eyeball_collector", "sudden_impact"),
            };
    } else {
      keystoneId =
        focus === "Survivability"
          ? pick("fleet_footwork", "lethal_tempo")
          : focus === "Burst"
          ? pick("empowerment", pick("first_strike", "lethal_tempo"))
          : pick("lethal_tempo", "empowerment");
      runePage = {
        primaryTree: "Precision",
        primaryRow1: pick("brutal", "triumph"),
        primaryRow2: pick("cut_down", "coup_de_grace"),
        primaryRow3: pick("legend_alacrity", "legend_bloodline"),
        secondaryTree: focus === "Survivability" ? "Resolve" : "Domination",
        secondaryRune:
          focus === "Survivability"
            ? pick("bone_plating", "overgrowth")
            : pick("eyeball_collector", "sudden_impact"),
      };
    }
  } else if (archetype === "APMage") {
    if (isApBurstAssassin(champion, resolvedKit)) {
      keystoneId =
        focus === "Survivability" || focus === "SustainedDPS"
          ? pick("conqueror", pick("electrocute", "first_strike"))
          : pick("electrocute", pick("first_strike", "conqueror"));
      runePage = {
        primaryTree: "Domination",
        primaryRow1: pick("sudden_impact", "cheap_shot"),
        primaryRow2: pick("chain_assault", "tyrant"),
        primaryRow3: pick("eyeball_collector", "relentless_hunter"),
        secondaryTree: focus === "Survivability" ? "Resolve" : "Precision",
        secondaryRune:
          focus === "Survivability"
            ? pick("bone_plating", "overgrowth")
            : pick("coup_de_grace", "cut_down"),
      };
    } else {
      keystoneId =
        focus === "Survivability"
          ? pick("first_strike", pick("arcane_comet", "conqueror"))
          : focus === "Burst"
          ? pick("electrocute", pick("first_strike", "arcane_comet"))
          : focus === "SustainedDPS"
          ? pick("conqueror", pick("arcane_comet", "first_strike"))
          : pick("arcane_comet", pick("first_strike", "conqueror"));
      const useResolveSec =
        focus === "Survivability" &&
        (runeIds.has("perseverance") || runeIds.has("overgrowth"));
      const useDomSec = !useResolveSec && runeIds.has("cheap_shot");
      runePage = {
        primaryTree: "Sorcery",
        primaryRow1: isManaless
          ? pick("axiom_arcanist", "botanist")
          : pick("manaflow_band", "axiom_arcanist"),
        primaryRow2: pick("transcendence", "absolute_focus"),
        primaryRow3: pick("gathering_storm", "scorch"),
        secondaryTree: useResolveSec
          ? "Resolve"
          : useDomSec
          ? "Domination"
          : "Precision",
        secondaryRune: useResolveSec
          ? pick("perseverance", "overgrowth")
          : useDomSec
          ? pick("cheap_shot", "eyeball_collector")
          : pick("cut_down", "coup_de_grace"),
      };
    }
  } else {
    // ADFighter
    keystoneId = pick("conqueror", "empowerment");
    runePage = {
      primaryTree: "Precision",
      primaryRow1: pick("brutal", "triumph"),
      primaryRow2:
        focus === "SustainedDPS" || focus === "Burst"
          ? pick("cut_down", "last_stand")
          : pick("last_stand", "cut_down"),
      primaryRow3:
        focus === "SustainedDPS"
          ? pick("legend_alacrity", "legend_haste")
          : pick("legend_haste", "legend_alacrity"),
      secondaryTree: "Resolve",
      secondaryRune:
        focus === "Survivability"
          ? pick("bone_plating", "overgrowth")
          : pick("overgrowth", "bone_plating"),
    };
  }

  const finalKeystone = runeIds.has(keystoneId)
    ? keystoneId
    : allRunes.find((r) => r.slot === "keystone")?.id ?? "none";
  const keystoneObj = allRunes.find((r) => r.id === finalKeystone);

  return {
    keystoneId: finalKeystone,
    keystoneStacks: keystoneObj?.maxStacks ?? 0,
    runePage,
  };
}
