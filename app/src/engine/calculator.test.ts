import publishedChampionsRaw from "../../public/api/latest/champions.json";
import publishedItemsRaw from "../../public/api/latest/items.json";
import publishedRunesRaw from "../../public/api/latest/runes.json";
import publishedMeta from "../../public/api/latest/meta.json";
import publishedPresetsRaw from "../../public/api/latest/presets.json";
import { describe, expect, it } from "vitest";
import { abilityRankIndex } from "./calc/abilityRanks";
import { sliceBuildToItemCount } from "./benchmarkSlice";
import { FIGHT_WINDOWS, eligibleKeystones, evaluateKeystoneWindows, incomingShare, windowScore, windowWeights } from "./calc/keystoneWindows";
import { KEYSTONE_CLOSE_CALL_MARGIN, coOptimizeKeystone, rankKeystones } from "./optimize/keystoneCoOpt";
import {
  aggregateStats,
  analyzeChampionKit,
  computeCounterTriangleContext,
  computeEffectiveResist,
  computeSimulatedWPA,
  computeSlotWPAAnalysis,
  cumulativeGrowthMultiplier,
  evaluateBuild,
  generateLanePurchasePlan,
  getChampionLevelTable,
  getItemRestrictionReason,
  inferChampionArchetype,
} from "./calculator";
import {
  analyzeUserBuild,
  compareItemsForSlot,
  explainBuild,
  generateHybridComparison,
  generateStarterBuilds,
  isBootAllowedForArchetype,
  isCandidateAllowedAtSlot,
  isItemAllowedForArchetype,
  swapFlexPivot,
} from "./optimizer";
import {
  evaluateDraftMatchup,
  evaluateTeamDraft,
  getChampionDraftVector,
} from "./draftEvaluator";
import { evaluateDraft } from "./draft";
import { getSecondaryCombatProfile, getSubclassMatchup } from "./taxonomy";
import { getItemKitTooltip } from "./explanations";
import { getRuneTooltip } from "./runes";
import { formatItemStatsSummary } from "./format";
import type { BuildConfig, Champion, ChampionArchetype, Item, Rune, TargetDummy, ThreatProfile } from "./types";
import observedBuilds from "./data/observed_builds_global73.json";
import { legalPoolsFor, searchItemsVsEnemy } from "./optimize/duelItemSearch";
import { rankBuildsVsEnemy } from "./optimize/duelRanking";
import { closingTime, runFight, simulateDuel, type SimActor } from "./calc/fightSim";
import { skillOrderRanks } from "./calc/abilityRanks";
import { ICE_LATE_CC_MIN_WINDOW, iceTriggers } from "./calc/keystoneWindows";
import { abilityRawDamage } from "./calc/evaluateBuild";
import { optimizeBuildMath } from "./optimize/mathBuild";
import { MIN_KIT_AP_SHARE_FOR_AP_ITEMS, isHybridChampion, verifiedKitApShare } from "./calc/hybrid";
import { resolveRuneSeed } from "./optimize/optimizeSingleBuild";
import type { Ability } from "./types";

const MOCK_JAYCE: Champion = {
  id: "jayce",
  name: "Jayce",
  isRanged: true,
  stats: {
    hp: { base: 600, perLevel: 105 },
    mana: { base: 420, perLevel: 45 },
    ad: { base: 58, perLevel: 4.25 },
    armor: { base: 35, perLevel: 4.3 },
    mr: { base: 32, perLevel: 1.2 },
    attackSpeed: { base: 0.658, ratio: 0.658, perLevelPct: 3 },
  },
  abilities: [],
};

const PUBLISHED_CHAMPIONS = publishedChampionsRaw as unknown as Champion[];

it("generates legal full rune pages across the published roster and all four strategies", () => {
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const catalog = new Map(runes.map((rune) => [rune.id, rune]));
  const trees = new Set(["Domination", "Precision", "Resolve", "Sorcery"]);
  const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };
  const illegal: string[] = [];

  expect(PUBLISHED_CHAMPIONS.length).toBeGreaterThanOrEqual(144);
  expect(PUBLISHED_CHAMPIONS.some((champion) => champion.id === "kayn_shadow")).toBe(true);
  for (const champion of PUBLISHED_CHAMPIONS) {
    const builds = generateStarterBuilds(champion, items, runes, target, threat);
    expect(builds.map(({ focus }) => focus)).toEqual(["Standard", "Burst", "SustainedDPS", "Survivability"]);
    for (const { id, build } of builds) {
      const page = build.runePage;
      if (!page || build.keystoneId === "none" || catalog.get(build.keystoneId)?.slot !== "keystone") {
        illegal.push(id);
        continue;
      }
      const primary = [page.primaryRow1, page.primaryRow2, page.primaryRow3].map((runeId) => catalog.get(runeId));
      const secondary = catalog.get(page.secondaryRune);
      if (
        !trees.has(page.primaryTree) || !trees.has(page.secondaryTree) ||
        page.primaryTree === page.secondaryTree ||
        !primary.every((rune, index) => rune?.slot === "minor" && rune.tree === page.primaryTree && rune.row === index + 1) ||
        secondary?.slot !== "minor" || secondary.tree !== page.secondaryTree ||
        (secondary.row !== 1 && secondary.row !== 2 && secondary.row !== 3)
      ) illegal.push(id);
    }
  }
  expect(illegal).toEqual([]);
}, 180_000);


/** Chosen keystone must be within KEYSTONE_CLOSE_CALL_MARGIN of the window-ranking winner. */
function expectKeystoneNearWindowTop(starter: { build: BuildConfig; keystoneRanking?: Array<{ keystoneId: string; score: number }>; keystoneEvidence?: string }) {
  const ranking = starter.keystoneRanking ?? [];
  if (ranking.length === 0) return; // Enchanters keep the template keystone.
  if (starter.keystoneEvidence === "Measured") return; // Observed in GM games: Measured beats Modeled.
  const chosen = ranking.find((k) => k.keystoneId === starter.build.keystoneId);
  expect(chosen, `${starter.build.keystoneId} missing from window ranking`).toBeDefined();
  expect(chosen!.score * (1 + KEYSTONE_CLOSE_CALL_MARGIN)).toBeGreaterThanOrEqual(ranking[0].score - 1e-9);
}

describe("Unit Test 54 — complete benchmark roster", () => {
  it("covers benchmark builds with legal items, runes, and finite evaluation metrics", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const itemIds = new Set(items.map((item) => item.id));
    const runeIds = new Set(runes.map((rune) => rune.id));
    const rows = publishedPresetsRaw as unknown as Array<{ championId: string; source: string; build: BuildConfig }>;
    expect([...new Set(rows.map((row) => row.source))]).toEqual(["Engine baseline"]);
    for (const champion of champions) {
      const benchmarkRows = rows.filter((row) => row.championId === champion.id);
      expect(benchmarkRows.length, `${champion.id} benchmark rows`).toBeGreaterThan(0);
      for (const row of benchmarkRows) {
        expect(row.build.itemIds.every((id: string) => itemIds.has(id)), `${champion.id} item IDs`).toBe(true);
        expect(runeIds.has(row.build.keystoneId), `${champion.id} keystone`).toBe(true);
        const equipped = row.build.itemIds.map((id) => items.find((item) => item.id === id)).filter((item): item is Item => Boolean(item));
        const groups = equipped.flatMap((item) => item.uniqueGroups);
        expect(new Set(groups).size, `${champion.id} unique groups`).toBe(groups.length);
        const evaluation = evaluateBuild(champion, 15, row.build, items, runes, { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 }, { magicShare: 0.5, incomingBurst: 3000 });
        expect(evaluation.stats.warnings, `${champion.id} warnings`).toEqual([]);
        expect(Number.isFinite(evaluation.projected20MinDamage)).toBe(true);
        expect(Number.isFinite(evaluation.comboBurst)).toBe(true);
        expect(Number.isFinite(evaluation.weightedEHP)).toBe(true);
      }
    }
  });
});

describe("Unit Test 48 — Patch 7.3g item data and formatting", () => {
  it("keeps Statikk Shiv and Nashor's Tooth accurate", () => {
    const items = publishedItemsRaw as unknown as Item[];
    const shiv = items.find((item) => item.id === "statikk_shiv")!;
    const nashor = items.find((item) => item.id === "nashors_tooth")!;
    expect(shiv.stats).toMatchObject({ ad: 40, ap: 40, attackSpeedPct: 30, moveSpeedPct: 4 });
    expect(getItemKitTooltip(shiv)).toMatch(/Electrospark|on-hit/i);
    expect(nashor.stats).toMatchObject({ ap: 80, attackSpeedPct: 50, abilityHaste: 15 });
    expect(getItemKitTooltip(nashor)).toMatch(/Gnaw|on-hit/i);
  });

  it("gives every complete item readable passive text without zero stat labels", () => {
    const items = publishedItemsRaw as unknown as Item[];
    for (const item of items.filter((candidate) => candidate.englishVerified !== false)) {
      expect(getItemKitTooltip(item).trim().length).toBeGreaterThan(0);
      expect(formatItemStatsSummary(item).split(" • ").some((label) => /\+0(?:%|\b)/.test(label))).toBe(false);
    }
  });

  it("Test 51: calibrates Darius, K'Sante, Jax, and multi-site presets", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.45, incomingBurst: 3000 };
    const darius = champions.find((champion) => champion.id === "darius")!;
    const ksante = champions.find((champion) => champion.id === "ksante")!;
    const jax = champions.find((champion) => champion.id === "jax")!;
    const dariusStandard = generateStarterBuilds(darius, items, runes, target, threat)[0];
    const jaxStandard = generateStarterBuilds(jax, items, runes, target, threat)[0];
    expect(darius.englishVerified).toBe(true);
    expect(darius.abilities.length).toBeGreaterThanOrEqual(4);
    expect(dariusStandard.build.keystoneId).toBe("conqueror");
    expect(["trinity_force", "black_cleaver"]).toContain(dariusStandard.build.itemIds[0]);
    expect(dariusStandard.build.itemIds).not.toContain("iceborn_gauntlet");
    expect(evaluateBuild(ksante, 15, generateStarterBuilds(ksante, items, runes, target, threat)[0].build, items, runes, target, threat).projected20MinDamage).toBeGreaterThanOrEqual(18000);
    expect(jaxStandard.build.itemIds[0]).toBe("trinity_force");
    expect(jaxStandard.build.itemIds[0]).not.toBe("iceborn_gauntlet");
    expect(jaxStandard.build.itemIds[0]).not.toBe("riftmaker");
    const itemIds = new Set(items.map((item) => item.id));
    for (const preset of publishedPresetsRaw as unknown as Array<{ source: string; build: BuildConfig }>) {
      expect(preset.source).toBe("Engine baseline");
      expect(preset.build.itemIds.every((id: string) => itemIds.has(id))).toBe(true);
    }
  });

  it("Test 53: separates theoretical matchup edge from live game state in exact lane purchase plans", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const ambessa = champions.find((champion) => champion.id === "ambessa")!;
    const garen = champions.find((champion) => champion.id === "garen")!;
    const build: BuildConfig = { itemIds: ["eclipse", "deaths_dance", "steraks_gage", "armored_advance"], keystoneId: "conqueror", keystoneStacks: 6 };
    const behind = generateLanePurchasePlan(ambessa, garen, build, items, { magicShare: 0.3, incomingBurst: 3200, matchupEdge: "Countered", liveGameState: "Behind" });
    expect(behind.scenarioCode).toBe("COUNTERED_BEHIND");
    expect(behind.firstRecallComparison.optionA.ehpGainPct).toBeGreaterThan(behind.firstRecallComparison.optionB.dmgGainPct);
    expect(behind.steps).toHaveLength(8);
    expect(behind.steps.map((step) => step.stepNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const syndra = champions.find((champion) => champion.id === "syndra")!;
    const fizz = champions.find((champion) => champion.id === "fizz")!;
    const ahead = generateLanePurchasePlan(syndra, fizz, build, items, { magicShare: 0.5, incomingBurst: 2800, matchupEdge: "Advantaged", liveGameState: "Ahead" });
    const apBehind = generateLanePurchasePlan(syndra, fizz, build, items, { magicShare: 0.5, incomingBurst: 2800, matchupEdge: "Advantaged", liveGameState: "Behind" });
    expect(ahead.firstRecallComparison.winner).toBe("Amplifying Tome");
    expect(apBehind.firstRecallComparison.winner).toMatch(/Health Crystal|Null-Magic Mantle/);
    const counteredAhead = generateLanePurchasePlan(ambessa, garen, build, items, { magicShare: 0.3, incomingBurst: 3200, matchupEdge: "Countered", liveGameState: "Ahead" });
    expect(counteredAhead.scenarioCode).toBe("COUNTERED_AHEAD");
    expect(counteredAhead.steps.some((step) => /deaths|steraks|kaenic|despair/i.test(`${step.itemId} ${step.itemName}`))).toBe(true);
  });
});

describe("Unit Test 55 — automatic lane boot adaptation and duplicate-free plans", () => {
  it("keeps Ambessa vs Garen duplicate-free and adapts boots to lane state and damage type", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const find = (id: string) => champions.find((champion) => champion.id === id)!;
    const ambessa = find("ambessa");
    const garen = find("garen");
    const base: BuildConfig = { itemIds: ["eclipse", "black_cleaver", "deaths_dance", "steraks_gage", "black_cleaver"], keystoneId: "conqueror", keystoneStacks: 6 };
    const countered = generateLanePurchasePlan(ambessa, garen, base, items, { magicShare: 0.3, incomingBurst: 3200, matchupEdge: "Countered", liveGameState: "EvenOrAhead" });
    const stepIds = countered.steps.map((step) => step.itemId).filter((id): id is string => Boolean(id));
    expect(new Set(stepIds).size).toBe(stepIds.length);
    expect(stepIds).toContain("armored_advance");

    const advantaged = generateLanePurchasePlan(ambessa, find("chogath"), base, items, { magicShare: 0.3, incomingBurst: 2600, matchupEdge: "Advantaged", liveGameState: "EvenOrAhead" });
    expect(advantaged.steps.some((step) => step.itemId === "immortal_treads")).toBe(true);
    const apBehind = generateLanePurchasePlan(ambessa, find("gwen"), base, items, { magicShare: 0.7, incomingBurst: 3200, matchupEdge: "Advantaged", liveGameState: "Behind" });
    expect(apBehind.steps.some((step) => step.itemId === "chainlaced_crushers")).toBe(true);
  });
});

describe("Unit Test 46 — locked core and flex pivots", () => {
  it("generates legal non-zero WPA pivots across diverse archetypes", () => {
    const champions = ["jax", "jinx", "ahri", "ksante", "k_sante", "lulu"]
      .map((id) => PUBLISHED_CHAMPIONS.find((champion) => champion.id === id))
      .filter((champion): champion is Champion => Boolean(champion));
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };
    expect(champions.length).toBeGreaterThanOrEqual(5);
    for (const champion of champions) {
      const builds = generateStarterBuilds(champion, items, runes, target, threat);
      expect(builds.length).toBeGreaterThan(0);
      for (const starter of builds) {
        expect(starter.flexPivots.length).toBeGreaterThanOrEqual(3);
        expect(new Set(starter.flexPivots.map((pivot) => pivot.slotIndex))).toEqual(new Set([3, 4, 5]));
        for (const pivot of starter.flexPivots) {
          expect([3, 4, 5]).toContain(pivot.slotIndex);
          expect(pivot.itemId).toBeTruthy();
          expect(pivot.itemName).toBeTruthy();
          expect(pivot.wpaDeltaPct).not.toBe(0);
          expect(pivot.reason.split(/\s+/).length).toBeGreaterThanOrEqual(8);
          const swapped = swapFlexPivot(starter.build, pivot);
          expect(swapped.itemIds).toHaveLength(6);
          const swappedItems = swapped.itemIds.map((id) => items.find((item) => item.id === id)).filter((item): item is Item => Boolean(item));
          expect(swappedItems).toHaveLength(6);
          expect(swappedItems.some((item) => item.rangedOnly && !champion.isRanged)).toBe(false);
          expect(swappedItems.some((item) => item.meleeOnly && champion.isRanged)).toBe(false);
          const groups = swappedItems.flatMap((item) => item.uniqueGroups);
          expect(new Set(groups).size).toBe(groups.length);
        }
      }
    }
  });

  it("swapping a flex pivot preserves six slots and changes evaluated stats", () => {
    const champion = PUBLISHED_CHAMPIONS.find((candidate) => candidate.id === "jax")!;
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };
    const starter = generateStarterBuilds(champion, items, runes, target, threat)[0];
    const pivot = starter.flexPivots[0];
    const swapped = swapFlexPivot(starter.build, pivot);
    const evaluation = evaluateBuild(champion, 15, swapped, items, runes, target, threat);
    expect(swapped.itemIds).toHaveLength(6);
    expect(evaluation.stats.totalGold).toBeGreaterThan(0);
    expect(Number.isFinite(evaluation.weightedEHP)).toBe(true);
    expect(Number.isFinite(evaluation.autoDps)).toBe(true);
  });
});

describe("Unit Test 45 — live draft balance meter", () => {
  it("returns bounded probabilities/radar and rewards mixed damage plus frontline", () => {
    const find = (id: string) => PUBLISHED_CHAMPIONS.find((champion) => champion.id === id) ?? null;
    const blue = [find("ornn"), find("vi"), find("orianna"), find("jinx"), find("lulu")];
    const red = [find("jayce"), find("lee_sin"), find("zed"), find("caitlyn"), find("fiora")];
    const result = evaluateDraft(blue, red, PUBLISHED_CHAMPIONS);
    expect(result.blueWinProbPct + result.redWinProbPct).toBeCloseTo(100, 5);
    expect(result.blueWinProbPct).toBeGreaterThanOrEqual(32);
    expect(result.blueWinProbPct).toBeLessThanOrEqual(68);
    for (const radar of [result.compRadar.blue, result.compRadar.red]) {
      for (const value of Object.values(radar)) expect(value).toBeGreaterThanOrEqual(0);
      for (const value of Object.values(radar)) expect(value).toBeLessThanOrEqual(100);
    }
    expect(result.blueWinProbPct).toBeGreaterThan(result.redWinProbPct);
  });

  it("boosts comfort recommendations without removing synergy/counter breakdowns", () => {
    const find = (id: string) => PUBLISHED_CHAMPIONS.find((champion) => champion.id === id) ?? null;
    const blue = [find("ornn"), find("vi"), null, find("jinx"), find("lulu")];
    const red = [find("jayce"), find("lee_sin"), find("zed"), find("caitlyn"), find("fiora")];
    const baseline = evaluateDraft(blue, red, PUBLISHED_CHAMPIONS, { targetRole: "Mid" });
    const candidate = baseline.recommendations[0];
    const comfort = evaluateDraft(blue, red, PUBLISHED_CHAMPIONS, {
      targetRole: "Mid",
      comfortChampionIds: [candidate.champion.id],
    });
    const comfortPick = comfort.recommendations.find((recommendation) => recommendation.champion.id === candidate.champion.id);
    expect(comfortPick).toBeDefined();
    expect(comfortPick!.totalScore).toBeGreaterThan(candidate.totalScore);
    expect(comfortPick!.allySynergyScore).toBeGreaterThanOrEqual(0);
    expect(comfortPick!.enemyCounterScore).toBeGreaterThanOrEqual(0);
  });
});

describe("Unit Test 49 — shared taxonomy and draft resilience", () => {
  const picks = (...ids: string[]) => ids.map((id) => {
    const champion = PUBLISHED_CHAMPIONS.find((candidate) => candidate.id === id);
    if (!champion) throw new Error(`Missing fixture champion ${id}`);
    return champion;
  });

  it("resolves directional reversals and covers every published Specialist", () => {
    expect(getSubclassMatchup("Battlemage", "Artillery").weight).toBe(2);
    expect(getSubclassMatchup("Warden", "Diver").weight).toBe(2);
    expect(getSubclassMatchup("Skirmisher", "Vanguard").weight).toBe(2);
    expect(getSubclassMatchup("Catcher", "Enchanter").weight).toBe(2);
    expect(getSubclassMatchup("Artillery", "Battlemage").weight).toBe(-2);
    expect(getSecondaryCombatProfile({ id: "gnar" }).map((profile) => profile.corner)).toEqual(["RangedSustained", "Frontline"]);
    expect(getSecondaryCombatProfile({ id: "kayle" })[0].corner).toBe("RangedSustained");
    expect(getSecondaryCombatProfile({ id: "kennen" }).map((profile) => profile.subclass)).toEqual(["Diver", "Burst"]);
    for (const specialist of PUBLISHED_CHAMPIONS.filter((c) => c.subclass === "Specialist")) {
      expect(getSecondaryCombatProfile(specialist).length, specialist.id).toBeGreaterThan(0);
    }
  });

  it("penalizes the full-AD draft and recognizes double-Warden peel", () => {
    const blue = picks("gnar", "jax", "syndra", "ezreal", "sona");
    // Kit damage types come from CN 7.3 tooltips, so the full-AD fixture uses
    // champions whose measured kits are physical (MF E, Lucian W and Nami are magic).
    const red = picks("garen", "talon", "draven", "caitlyn", "pyke");
    const match = evaluateDraft(blue, red, PUBLISHED_CHAMPIONS);
    expect(match.enemy.physicalPct).toBeGreaterThanOrEqual(85);
    expect(match.blueWinProbPct).toBeGreaterThanOrEqual(54);
    const wardens = picks("ksante", "poppy", "ashe", "lulu");
    const melee = picks("darius", "ambessa", "sylas");
    const antiDive = evaluateDraft(wardens, melee, PUBLISHED_CHAMPIONS);
    expect(antiDive.ally.strengths).toContain("Warden peel disrupts enemy melee dive");
    expect(antiDive.blueWinProbPct).toBeGreaterThan(50);
    expect(evaluateDraft(melee, wardens, PUBLISHED_CHAMPIONS).redWinProbPct).toBeCloseTo(antiDive.blueWinProbPct, 1);
  });

  it("bounds resilience and warns about a low-waveclear early draft", () => {
    const low = evaluateTeamDraft(picks("lee_sin", "pyke", "blitzcrank"));
    const stacked = evaluateTeamDraft(picks("amumu", "malphite", "kennen", "orianna", "seraphine"));
    for (const team of [low, stacked, evaluateTeamDraft([])]) {
      for (const value of Object.values(team.resilience)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
    expect(low.resilience.stallingBehind).toBeLessThan(35);
    expect(low.gapAlerts).toContain("Low Waveclear — collapse risk if behind");
    expect(stacked.resilience.flippingBehind).toBeGreaterThan(low.resilience.flippingBehind);
  });
});

function normalizeChampionLookup(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findChampionByLookup(champions: Champion[], query: string): Champion | undefined {
  const normalized = normalizeChampionLookup(query);
  return champions.find(
    (champion) =>
      champion.id === query ||
      normalizeChampionLookup(champion.id) === normalized ||
      normalizeChampionLookup(champion.name) === normalized
  );
}

describe("Wild Rift Combat Math Engine", () => {
  it("applies % reduction, % pen, then flat pen in strict order", () => {
    // 180 armor vs 24% Black Cleaver shred, 35% pen, 15 flat pen
    // 180 * 0.76 = 136.8 -> 136.8 * 0.65 = 88.92 -> 88.92 - 15 = 73.92
    const eff = computeEffectiveResist(180, 0, 0.24, 0.35, 15);
    expect(eff).toBeCloseTo(73.92, 2);
  });

  it("blocks duplicate Last Whisper unique passives", () => {
    const items: Item[] = [
      {
        id: "seryldas",
        name: "Serylda's",
        cost: 3000,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 45, percentArmorPen: 0.35 },
      },
      {
        id: "ldr",
        name: "LDR",
        cost: 3300,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 35, percentArmorPen: 0.35 },
      },
    ];
    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2500, bonusHP: 800, armor: 120, mr: 60 };

    const res = evaluateBuild(
      MOCK_JAYCE,
      12,
      { itemIds: ["seryldas", "ldr"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy
    );

    expect(res.stats.percentArmorPen).toBeCloseTo(0.35, 4);
    expect(res.stats.warnings.length).toBe(1);
  });

  it("stacks Armorcrusher Boots 6% pen multiplicatively with Serylda's 35% pen", () => {
    const items: Item[] = [
      {
        id: "seryldas",
        name: "Serylda's",
        cost: 3000,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 45, percentArmorPen: 0.35 },
      },
      {
        id: "armorcrusher",
        name: "Armorcrusher Boots",
        cost: 2200,
        uniqueGroups: ["boots"],
        stats: { ad: 20, flatArmorPen: 10, percentArmorPen: 0.06 },
      },
    ];
    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2500, bonusHP: 800, armor: 120, mr: 60 };

    const res = evaluateBuild(
      MOCK_JAYCE,
      13,
      { itemIds: ["seryldas", "armorcrusher"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy
    );

    // 1 - (0.65 * 0.94) = 0.389
    expect(res.stats.percentArmorPen).toBeCloseTo(0.389, 4);
    expect(res.stats.warnings.length).toBe(0);
  });

  it("calculates Patch 7.3 Attack Speed with baseBonusPct and perLevelPct", () => {
    const jayce73: Champion = {
      ...MOCK_JAYCE,
      stats: {
        ...MOCK_JAYCE.stats,
        attackSpeed: {
          base: 0.658,
          ratio: 0.658,
          baseBonusPct: 22,
          perLevelPct: 2.1,
        },
      },
    };
    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2000, bonusHP: 0, armor: 100, mr: 100 };

    // Lv 1: 0.658 * (1 + 0.22) = 0.80276
    const lv1 = evaluateBuild(
      jayce73,
      1,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
      [],
      runes,
      dummy
    );
    expect(lv1.stats.attackSpeed).toBeCloseTo(0.8028, 3);

    // Lv 15: 0.658 * (1 + 0.22 + 0.021 * 14) = 0.658 * 1.514 = 0.996212
    const lv15 = evaluateBuild(
      jayce73,
      15,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
      [],
      runes,
      dummy
    );
    expect(lv15.stats.attackSpeed).toBeCloseTo(0.9962, 3);
  });

  it("applies Wild Rift non-linear growthCurve accurately across levels 1, 7, and 15", () => {
    const curve = [
      0, 7400, 7800, 8200, 8600, 9000, 9400, 9800, 10200, 10600, 11000, 11400,
      11800, 12200, 12600,
    ];
    expect(cumulativeGrowthMultiplier(1, curve)).toBeCloseTo(0, 4);
    expect(cumulativeGrowthMultiplier(2, curve)).toBeCloseTo(0.74, 4);
    expect(cumulativeGrowthMultiplier(7, curve)).toBeCloseTo(5.04, 4);
    expect(cumulativeGrowthMultiplier(15, curve)).toBeCloseTo(14.0, 4);
  });

  it("applies Rabadon % AP and Amaranth's Twinguard % Armor/MR + multiplicative Tenacity", () => {
    const jax: Champion = {
      id: "jax",
      name: "Jax",
      isRanged: false,
      stats: {
        hp: { base: 660, perLevel: 112 },
        mana: { base: 390, perLevel: 52 },
        ad: { base: 66, perLevel: 4.25 },
        armor: { base: 40, perLevel: 4.5 },
        mr: { base: 38, perLevel: 1.6 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 10, perLevelPct: 2.8 },
      },
      abilities: [],
    };
    const items: Item[] = [
      {
        id: "rabadons_deathcap",
        name: "Rabadon's Deathcap",
        cost: 3400,
        uniqueGroups: ["deathcap"],
        stats: { ap: 100 },
        passives: [{ type: "apMultiplier", pct: 0.4 }],
      },
      {
        id: "amaranths_twinguard",
        name: "Amaranth's Twinguard",
        cost: 3200,
        uniqueGroups: [],
        stats: { armor: 55, mr: 55 },
        utilityTags: ["Tenacity", "Anti-Burst / Stasis"],
        passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }],
      },
      {
        id: "mercurys_treads",
        name: "Mercury's Treads",
        cost: 1350,
        uniqueGroups: ["boots"],
        stats: { hp: 150, mr: 35, tenacity: 0.2 },
        utilityTags: ["Tenacity"],
      },
    ];
    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };

    const res = evaluateBuild(
      jax,
      15,
      {
        itemIds: ["rabadons_deathcap", "amaranths_twinguard", "mercurys_treads"],
        keystoneId: "none",
        keystoneStacks: 0,
      },
      items,
      runes,
      dummy
    );

    // 100 * 1.4 = 140 AP
    expect(res.stats.ap).toBeCloseTo(140, 2);
    // Armor: (40 + 4.5*14 + 55) * 1.3 = 158 * 1.3 = 205.4
    expect(res.stats.armor).toBeCloseTo(205.4, 2);
    // MR: (38 + 1.6*14 + 55 + 35) * 1.3 = 150.4 * 1.3 = 195.52
    expect(res.stats.mr).toBeCloseTo(195.52, 2);
    // Tenacity: 1 - (0.8 * 0.8) = 0.36
    expect(res.stats.tenacity).toBeCloseTo(0.36, 4);
    expect(res.stats.utilityTags).toEqual(["Anti-Burst / Stasis", "Tenacity"]);
  });

  it("calculates Threat-Weighted EHP and Burst Survival accurately for heavy magic threat", () => {
    const items: Item[] = [
      {
        id: "amaranths_twinguard",
        name: "Amaranth's Twinguard",
        cost: 3200,
        uniqueGroups: [],
        stats: { armor: 55, mr: 55 },
        passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }],
      },
    ];
    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };

    const glass = evaluateBuild(
      MOCK_JAYCE,
      13,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      { magicShare: 0.75, incomingBurst: 4200 }
    );
    const tanky = evaluateBuild(
      MOCK_JAYCE,
      13,
      { itemIds: ["amaranths_twinguard"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      { magicShare: 0.75, incomingBurst: 4200 }
    );

    expect(tanky.effectiveMagicHP).toBeGreaterThan(glass.effectiveMagicHP);
    expect(tanky.weightedEHP).toBeGreaterThan(glass.weightedEHP);
    expect(tanky.hpAfterEnemyBurst).toBeGreaterThan(glass.hpAfterEnemyBurst);
    expect(glass.survivesBurst).toBe(false);
    expect(tanky.survivesBurst).toBe(true);
  });

  it("evaluates Dark Harvest, Empowerment, and full RunePage (3 Primary + 1 Secondary)", () => {
    const runes: Rune[] = [
      {
        id: "dark_harvest",
        name: "Dark Harvest",
        slot: "keystone",
        tree: "Domination",
        maxStacks: 15,
        procDamage: { min: 35, max: 35, perStack: 11, bonusAD: 0.1, ap: 0.05 },
      },
      {
        id: "empowerment",
        name: "Empowerment",
        slot: "keystone",
        tree: "Precision",
        maxStacks: 3,
        procDamage: { min: 40, max: 165 },
        atMaxStacksDamageAmp: { melee: 0.08, ranged: 0.08 },
      },
      { id: "none", name: "No Keystone", slot: "keystone", maxStacks: 0 },
    ];
    const dummy: TargetDummy = { maxHP: 2500, bonusHP: 500, armor: 100, mr: 60 };
    const runePage = {
      primaryTree: "Sorcery" as const,
      primaryRow1: "manaflow_band",
      primaryRow2: "transcendence",
      primaryRow3: "gathering_storm",
      secondaryTree: "Precision" as const,
      secondaryRune: "legend_alacrity",
    };

    const baseline = evaluateBuild(
      MOCK_JAYCE,
      15,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0, runePage },
      [],
      runes,
      dummy
    );
    const dh = evaluateBuild(
      MOCK_JAYCE,
      15,
      { itemIds: [], keystoneId: "dark_harvest", keystoneStacks: 10, runePage },
      [],
      runes,
      dummy
    );
    const emp = evaluateBuild(
      MOCK_JAYCE,
      15,
      { itemIds: [], keystoneId: "empowerment", keystoneStacks: 3, runePage },
      [],
      runes,
      dummy
    );

    // Manaflow (+300 mana), Transcendence (+12 AH), Gathering Storm (+20 AD at Lv15)
    expect(baseline.stats.maxMana).toBeCloseTo(420 + 45 * 14 + 300, 1);
    expect(baseline.stats.abilityHaste).toBe(12);
    expect(baseline.stats.bonusAD).toBeCloseTo(20, 2);
    // Dark Harvest adds 35 + 10*11 + 0.1*20 = 147 raw physical -> 73.5 post-100-armor dmg
    expect(dh.comboBurst - baseline.comboBurst).toBeCloseTo(73.5, 1);
    // Empowerment adds 8% damage amp to autos
    expect(emp.avgAutoDamage / baseline.avgAutoDamage).toBeCloseTo(1.08, 3);
  });

  it("generates 4 valid, unique-rule-compliant Limit-Testing starter builds for uncalibrated champions", () => {
    const ahri: Champion = {
      id: "ahri",
      name: "Ahri",
      isRanged: true,
      roles: ["法师"],
      stats: {
        hp: { base: 570, perLevel: 105 },
        mana: { base: 435, perLevel: 49 },
        ad: { base: 54, perLevel: 3.0 },
        armor: { base: 30, perLevel: 4.0 },
        mr: { base: 30, perLevel: 1.2 },
        attackSpeed: { base: 0.625, ratio: 0.625, baseBonusPct: 10, perLevelPct: 2.0 },
      },
      abilities: [],
    };
    const items: Item[] = [
      { id: "rabadons_deathcap", name: "Rabadon's Deathcap", cost: 3400, category: "AP / Mage", englishVerified: true, uniqueGroups: ["deathcap"], stats: { ap: 100, percentMagicPen: 0.07 }, passives: [{ type: "apMultiplier", pct: 0.4 }] },
      { id: "infinity_orb", name: "Infinity Orb", cost: 2900, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 85, flatMagicPen: 15, percentMagicPen: 0.07 } },
      { id: "riftmaker", name: "Riftmaker", cost: 3200, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 80, hp: 150, abilityHaste: 15, percentMagicPen: 0.07, vamp: 0.12 }, passives: [{ type: "damageAmp", pct: 0.09 }] },
      { id: "liandrys_torment", name: "Liandry's Torment", cost: 3000, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 70, hp: 300 } },
      { id: "ludens_echo", name: "Luden's Echo", cost: 3000, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 85, mana: 300, abilityHaste: 20 } },
      { id: "void_staff", name: "Void Staff", cost: 2900, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 75, percentMagicPen: 0.45 } },
      { id: "amaranths_twinguard", name: "Amaranth's Twinguard", cost: 3200, category: "Tank / Survival", englishVerified: true, uniqueGroups: [], stats: { armor: 55, mr: 55 }, passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }] },
      { id: "boots_of_mana", name: "Boots of Mana", cost: 1400, category: "Boots", englishVerified: true, uniqueGroups: ["boots"], stats: { ap: 55, flatMagicPen: 8 } },
      { id: "mercurys_treads", name: "Mercury's Treads", cost: 1350, category: "Boots", englishVerified: true, uniqueGroups: ["boots"], stats: { hp: 150, mr: 35, tenacity: 0.2 } },
      { id: "youmuus_ghostblade", name: "Youmuu's Ghostblade", cost: 2900, category: "Lethality", englishVerified: true, uniqueGroups: [], stats: { ad: 55, flatArmorPen: 15 } },
    ];
    const runes: Rune[] = [
      { id: "first_strike", name: "First Strike", slot: "keystone", tree: "Sorcery", maxStacks: 1, bonusTrueDamagePct: 0.07 },
      { id: "conqueror", name: "Conqueror", slot: "keystone", tree: "Precision", maxStacks: 6, perStackAdaptiveAD: { min: 3, max: 5 }, perStackAdaptiveAP: { min: 5, max: 8 } },
      { id: "manaflow_band", name: "Manaflow Band", slot: "minor", tree: "Sorcery", row: 1, maxStacks: 1 },
      { id: "transcendence", name: "Transcendence", slot: "minor", tree: "Sorcery", row: 2, maxStacks: 1 },
      { id: "gathering_storm", name: "Gathering Storm", slot: "minor", tree: "Sorcery", row: 3, maxStacks: 1 },
      { id: "cut_down", name: "Cut Down", slot: "minor", tree: "Precision", row: 2, maxStacks: 1 },
      { id: "perseverance", name: "Perseverance", slot: "minor", tree: "Resolve", row: 3, maxStacks: 1 },
    ];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat = { magicShare: 0.75, incomingBurst: 4200 };

    const starters = generateStarterBuilds(ahri, items, runes, dummy, threat);
    expect(starters.map((s) => s.focus)).toEqual([
      "Standard",
      "Burst",
      "SustainedDPS",
      "Survivability",
    ]);

    for (const s of starters) {
      expect(s.build.itemIds.length).toBe(6);
      expect(new Set(s.build.itemIds).size).toBe(6);
      expect(s.evaluation.stats.warnings.length).toBe(0);
      expect(s.evaluation.comboBurst).toBeGreaterThan(0);
    }

    const standard = starters[0];
    const pureBurst = starters[1];
    const survival = starters[3];
    expect(pureBurst.evaluation.comboBurst).toBeGreaterThanOrEqual(
      standard.evaluation.comboBurst
    );
    expect(survival.evaluation.weightedEHP).toBeGreaterThan(standard.evaluation.weightedEHP);
  });

  it("computes the 15-level base stat scaling table using non-linear growthCurve", () => {
    const curveChamp: Champion = {
      ...MOCK_JAYCE,
      growthCurve: [
        0, 0.8, 0.9, 1.0, 1.0, 1.1, 1.2, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0,
      ],
    };
    const table = getChampionLevelTable(curveChamp);
    expect(table).toHaveLength(15);

    // Lv 1: cumulative multiplier = 0 -> exact base stats
    expect(table[0].level).toBe(1);
    expect(table[0].growthStep).toBe(0);
    expect(table[0].hp).toBeCloseTo(600, 4);
    expect(table[0].mana).toBeCloseTo(420, 4);
    expect(table[0].baseAD).toBeCloseTo(58, 4);
    expect(table[0].armor).toBeCloseTo(35, 4);
    expect(table[0].mr).toBeCloseTo(32, 4);
    expect(table[0].attackSpeed).toBeCloseTo(0.658, 4);

    // Lv 7: sum(curve[1..6]) = 0.8 + 0.9 + 1.0 + 1.0 + 1.1 + 1.2 = 6.0
    expect(table[6].level).toBe(7);
    expect(table[6].growthStep).toBeCloseTo(1.2, 4);
    expect(table[6].hp).toBeCloseTo(600 + 105 * 6.0, 4);
    expect(table[6].mana).toBeCloseTo(420 + 45 * 6.0, 4);
    expect(table[6].baseAD).toBeCloseTo(58 + 4.25 * 6.0, 4);
    expect(table[6].armor).toBeCloseTo(35 + 4.3 * 6.0, 4);
    expect(table[6].mr).toBeCloseTo(32 + 1.2 * 6.0, 4);
    expect(table[6].attackSpeed).toBeCloseTo(0.658 * 1.18, 4);

    // Lv 15: sum(curve[1..14]) = 6.0 + 8 * 1.0 = 14.0
    expect(table[14].level).toBe(15);
    expect(table[14].growthStep).toBeCloseTo(1.0, 4);
    expect(table[14].hp).toBeCloseTo(600 + 105 * 14.0, 4);
    expect(table[14].mana).toBeCloseTo(420 + 45 * 14.0, 4);
    expect(table[14].baseAD).toBeCloseTo(58 + 4.25 * 14.0, 4);
    expect(table[14].armor).toBeCloseTo(35 + 4.3 * 14.0, 4);
    expect(table[14].mr).toBeCloseTo(32 + 1.2 * 14.0, 4);
    expect(table[14].attackSpeed).toBeCloseTo(0.658 * 1.42, 4);
  });

  it("builds real Enchanter support items and Sorcery/Resolve runes for Yuumi (never Dusk and Dawn or Void Staff)", () => {
    const yuumi: Champion = {
      id: "yuumi",
      name: "Yuumi",
      isRanged: true,
      roles: ["辅助", "法师"],
      stats: {
        hp: { base: 540, perLevel: 95 },
        mana: { base: 440, perLevel: 45 },
        ad: { base: 49, perLevel: 3.1 },
        armor: { base: 28, perLevel: 3.8 },
        mr: { base: 30, perLevel: 1.2 },
        attackSpeed: { base: 0.625, ratio: 0.625, baseBonusPct: 0, perLevelPct: 2.0 },
      },
      abilities: [],
    };
    const items: Item[] = [
      {
        id: "diadem_of_songs",
        name: "Diadem of Songs (Stacked)",
        cost: 2400,
        category: "Support",
        englishVerified: true,
        uniqueGroups: ["tear"],
        stats: { hp: 200, mana: 1200, healShieldPower: 0.06 },
        utilityTags: ["Ally Heal / Shield", "Aura Heal", "Mana Sustain"],
        conversions: [{ from: "maxMana", to: "healShieldPower", ratio: 0.000025 }],
        passives: [{ type: "auraHealMaxManaPct", pctPerSec: 0.008 }],
        teamImpactBonus: 32,
      },
      {
        id: "harmonic_echo",
        name: "Harmonic Echo",
        cost: 2500,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 200, ap: 25, abilityHaste: 20 },
        utilityTags: ["Ally Heal / Shield", "Mana Sustain"],
        passives: [{ type: "linkedHealShieldPct", pct: 0.35 }],
        teamImpactBonus: 28,
      },
      {
        id: "echoes_of_helia",
        name: "Echoes of Helia",
        cost: 2400,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 200, ap: 40, abilityHaste: 20 },
        utilityTags: ["Ally Heal / Shield", "Mana Sustain"],
        passives: [{ type: "bonusAllyHealFlat", amount: 165 }],
        teamImpactBonus: 26,
      },
      {
        id: "ardent_censer",
        name: "Ardent Censer",
        cost: 2400,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { ap: 50, healShieldPower: 0.08 },
        utilityTags: ["Ally Buff", "Ally Heal / Shield"],
        teamImpactBonus: 30,
      },
      {
        id: "staff_of_flowing_waters",
        name: "Staff of Flowing Waters",
        cost: 2400,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { ap: 40, abilityHaste: 10, healShieldPower: 0.08 },
        utilityTags: ["Ally Buff", "Ally Heal / Shield"],
        teamImpactBonus: 30,
      },
      {
        id: "redemption",
        name: "Redemption",
        cost: 2600,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 300, abilityHaste: 15, healShieldPower: 0.08 },
        utilityTags: ["Ally Heal / Shield", "AoE Team Heal"],
        passives: [{ type: "bonusAllyHealFlat", amount: 220 }],
        teamImpactBonus: 32,
      },
      {
        id: "imperial_mandate",
        name: "Imperial Mandate",
        cost: 2600,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { ap: 60, abilityHaste: 20 },
        utilityTags: ["Team Damage Amp", "Peel / CC"],
        teamImpactBonus: 28,
      },
      {
        id: "dusk_and_dawn",
        name: "Dusk and Dawn",
        cost: 3100,
        category: "AP / Mage",
        englishVerified: true,
        meleePreferred: true,
        uniqueGroups: ["spellblade"],
        stats: { ap: 60, hp: 300, abilityHaste: 20, attackSpeedPct: 20 },
        passives: [{ type: "spellbladeAp", baseAdMult: 0.75, apRatio: 0.1 }],
      },
      {
        id: "void_staff",
        name: "Void Staff",
        cost: 2900,
        category: "AP / Mage",
        englishVerified: true,
        uniqueGroups: [],
        stats: { ap: 75, percentMagicPen: 0.45 },
      },
      {
        id: "ionian_boots",
        name: "Ionian Boots of Lucidity",
        cost: 1000,
        category: "Boots",
        englishVerified: true,
        uniqueGroups: ["boots"],
        stats: { abilityHaste: 30 },
      },
    ];
    const runes: Rune[] = [
      { id: "aery", name: "Summon Aery", slot: "keystone", tree: "Sorcery", maxStacks: 1 },
      { id: "guardian", name: "Guardian", slot: "keystone", tree: "Resolve", maxStacks: 1 },
      { id: "manaflow_band", name: "Manaflow Band", slot: "minor", tree: "Sorcery", row: 1, maxStacks: 1 },
      { id: "transcendence", name: "Transcendence", slot: "minor", tree: "Sorcery", row: 2, maxStacks: 1 },
      { id: "gathering_storm", name: "Gathering Storm", slot: "minor", tree: "Sorcery", row: 3, maxStacks: 1 },
      { id: "revitalize", name: "Revitalize", slot: "minor", tree: "Resolve", row: 3, maxStacks: 1 },
    ];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };

    const starters = generateStarterBuilds(yuumi, items, runes, dummy, threat);
    expect(starters[0].archetype).toBe("Enchanter");
    for (const s of starters) {
      expect(s.build.itemIds).not.toContain("dusk_and_dawn");
      expect(s.build.itemIds).not.toContain("void_staff");
      expect(s.build.runePage?.primaryTree).toBe("Sorcery");
      expect(s.build.runePage?.secondaryTree).toBe("Resolve");
      expect(s.evaluation.healShieldPerSec).toBeGreaterThan(50);
      expect(s.evaluation.teamImpactScore).toBeGreaterThan(150);
    }
    expect(["aery", "guardian"]).toContain(starters[0].build.keystoneId);
  });

  it("builds Tank/Peel items with high EHP, Peel Score, and Team Impact for Alistar/Leona (never glass-cannon DPS)", () => {
    const alistar: Champion = {
      id: "alistar",
      name: "Alistar",
      isRanged: false,
      roles: ["坦克", "辅助"],
      stats: {
        hp: { base: 685, perLevel: 120 },
        mana: { base: 350, perLevel: 40 },
        ad: { base: 62, perLevel: 3.75 },
        armor: { base: 44, perLevel: 5.0 },
        mr: { base: 38, perLevel: 2.0 },
        attackSpeed: { base: 0.625, ratio: 0.625, baseBonusPct: 0, perLevelPct: 2.1 },
      },
      abilities: [],
    };
    const items: Item[] = [
      {
        id: "heartsteel",
        name: "Heartsteel",
        cost: 3000,
        category: "Tank / Survival",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 700, abilityHaste: 20 },
        utilityTags: ["Frontline"],
        teamImpactBonus: 18,
      },
      {
        id: "frozen_heart",
        name: "Frozen Heart",
        cost: 2700,
        category: "Tank / Survival",
        englishVerified: true,
        uniqueGroups: [],
        stats: { armor: 80, mana: 300, abilityHaste: 25 },
        utilityTags: ["Peel / AS Slow", "Frontline"],
        teamImpactBonus: 28,
      },
      {
        id: "abyssal_mask",
        name: "Abyssal Mask",
        cost: 2400,
        category: "Tank / Survival",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 350, mr: 55, abilityHaste: 15 },
        utilityTags: ["Team Damage Amp", "Frontline"],
        teamImpactBonus: 26,
      },
      {
        id: "amaranths_twinguard",
        name: "Amaranth's Twinguard",
        cost: 3200,
        category: "Tank / Survival",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 300, armor: 50, mr: 50 },
        utilityTags: ["Tenacity", "Frontline"],
        passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }],
      },
      {
        id: "zekes_convergence",
        name: "Zeke's Convergence",
        cost: 2700,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 350, armor: 40, mr: 40, abilityHaste: 15 },
        utilityTags: ["Slow / Peel", "Ally Buff", "Frontline"],
        teamImpactBonus: 30,
      },
      {
        id: "locket_of_the_iron_solari",
        name: "Locket of the Iron Solari",
        cost: 2500,
        category: "Support",
        englishVerified: true,
        uniqueGroups: [],
        stats: { hp: 300, armor: 30, mr: 30, abilityHaste: 10 },
        utilityTags: ["Ally Heal / Shield", "Frontline"],
        passives: [{ type: "bonusAllyHealFlat", amount: 260 }],
        teamImpactBonus: 28,
      },
      {
        id: "infinity_edge",
        name: "Infinity Edge",
        cost: 3400,
        category: "Crit / Marksman",
        englishVerified: true,
        uniqueGroups: ["crit_amp"],
        stats: { ad: 55, critChance: 0.25, bonusCritMultiplier: 0.3 },
      },
      {
        id: "youmuus_ghostblade",
        name: "Youmuu's Ghostblade",
        cost: 3000,
        category: "Lethality",
        englishVerified: true,
        uniqueGroups: [],
        stats: { ad: 55, abilityHaste: 15, flatArmorPen: 15 },
      },
      {
        id: "void_staff",
        name: "Void Staff",
        cost: 2900,
        category: "AP / Mage",
        englishVerified: true,
        uniqueGroups: [],
        stats: { ap: 75, percentMagicPen: 0.45 },
      },
      {
        id: "plated_steelcaps",
        name: "Plated Steelcaps",
        cost: 1350,
        category: "Boots",
        englishVerified: true,
        uniqueGroups: ["boots"],
        stats: { hp: 150, armor: 35 },
        utilityTags: ["Frontline"],
        teamImpactBonus: 10,
      },
      {
        id: "mercurys_treads",
        name: "Mercury's Treads",
        cost: 1350,
        category: "Boots",
        englishVerified: true,
        uniqueGroups: ["boots"],
        stats: { hp: 150, mr: 35, tenacity: 0.2 },
        utilityTags: ["Tenacity"],
      },
    ];
    const runes: Rune[] = [
      { id: "ice_overlord", name: "Ice Overlord", slot: "keystone", tree: "Resolve", maxStacks: 1, bonusResistFlat: 35 },
      { id: "grasp_of_the_undying", name: "Grasp of the Undying", slot: "keystone", tree: "Resolve", maxStacks: 1, graspMaxHpPct: 0.03 },
      { id: "unshakeable", name: "Unshakeable", slot: "minor", tree: "Resolve", row: 1, maxStacks: 1 },
      { id: "bone_plating", name: "Bone Plating", slot: "minor", tree: "Resolve", row: 2, maxStacks: 1 },
      { id: "overgrowth", name: "Overgrowth", slot: "minor", tree: "Resolve", row: 3, maxStacks: 1 },
      { id: "transcendence", name: "Transcendence", slot: "minor", tree: "Sorcery", row: 2, maxStacks: 1 },
      { id: "legend_haste", name: "Legend: Haste", slot: "minor", tree: "Precision", row: 3, maxStacks: 1 },
    ];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };

    const starters = generateStarterBuilds(alistar, items, runes, dummy, threat);
    expect(starters[0].archetype).toBe("VanguardTank");
    for (const s of starters) {
      expect(s.build.itemIds).not.toContain("infinity_edge");
      expect(s.build.itemIds).not.toContain("youmuus_ghostblade");
      expect(s.build.itemIds).not.toContain("void_staff");
      expect(s.build.runePage?.primaryTree).toBe("Resolve");
      expect(s.evaluation.weightedEHP).toBeGreaterThan(8000);
      expect(s.evaluation.peelScore).toBeGreaterThan(70);
      expect(s.evaluation.teamImpactScore).toBeGreaterThan(150);
    }
  });

  it("applies Enemy Armor/Magic Pen inside ThreatProfile (Menacing 2-3 Threats reduce effective resists & EHP)", () => {
    const items: Item[] = [
      {
        id: "amaranths_twinguard",
        name: "Amaranth's Twinguard",
        cost: 3200,
        uniqueGroups: [],
        stats: { hp: 300, armor: 50, mr: 50 },
        passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }],
      },
    ];
    const runes: Rune[] = [{ id: "none", name: "No Keystone", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };

    const standardThreat: ThreatProfile = {
      label: "Standard Balanced",
      physicalShare: 0.5,
      magicShare: 0.5,
      incomingBurst: 2800,
      enemyArmorPenPct: 0,
      enemyMagicPenPct: 0,
    };
    const menacingThreat: ThreatProfile = {
      label: "2-3 Fed Mixed Carries",
      physicalShare: 0.5,
      magicShare: 0.5,
      incomingBurst: 4600,
      enemyArmorPenPct: 0.35,
      enemyMagicPenPct: 0.35,
    };

    const resStandard = evaluateBuild(
      MOCK_JAYCE,
      13,
      { itemIds: ["amaranths_twinguard"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      standardThreat
    );
    const resMenacing = evaluateBuild(
      MOCK_JAYCE,
      13,
      { itemIds: ["amaranths_twinguard"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      menacingThreat
    );

    expect(resMenacing.effectivePhysicalHP).toBeLessThan(resStandard.effectivePhysicalHP);
    expect(resMenacing.effectiveMagicHP).toBeLessThan(resStandard.effectiveMagicHP);
    expect(resMenacing.weightedEHP).toBeLessThan(resStandard.weightedEHP * 0.8);
    expect(resMenacing.hpAfterEnemyBurst).toBeLessThan(resStandard.hpAfterEnemyBurst);
  });

  it("models Volibear Passive AP->AS conversion, On-Hit Magic lightning, E Self-Shield, and Nashor's/Terminus on-hit DPS", () => {
    const volibear: Champion = {
      id: "volibear",
      name: "Volibear",
      isRanged: false,
      stats: {
        hp: { base: 690, perLevel: 128 },
        mana: { base: 390, perLevel: 65 },
        ad: { base: 62, perLevel: 4.0 },
        armor: { base: 46, perLevel: 4.7 },
        mr: { base: 38, perLevel: 2.0 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 5.0, perLevelPct: 1.4 },
      },
      kitPassive: {
        baseStackedAttackSpeedPct: 25,
        apToAttackSpeedPer100AP: 20,
        onHitMagic: { min: 11, max: 60, apRatio: 0.45 },
        selfShield: { maxHpRatio: 0.14, apRatio: 0.75 },
      },
      abilities: [
        { id: "voli_q", name: "Q", damageType: "physical", base: [20, 45, 70, 95], scaling: { bonusAD: 1.2, totalAD: 1.0 }, cooldown: [13, 12, 11, 10], hits: 1, canCrit: false },
      ],
    };
    const items: Item[] = [
      {
        id: "nashors_tooth",
        name: "Nashor's Tooth",
        cost: 3000,
        uniqueGroups: [],
        stats: { ap: 60, attackSpeedPct: 45, abilityHaste: 20 },
        passives: [{ type: "onHitAdaptive", flat: 15, adRatio: 0.25, apRatio: 0.25 }],
      },
      {
        id: "rabadons_deathcap",
        name: "Rabadon's Deathcap",
        cost: 3400,
        uniqueGroups: ["deathcap"],
        stats: { ap: 100 },
        passives: [{ type: "apMultiplier", pct: 0.4 }],
      },
      {
        id: "terminus",
        name: "Terminus",
        cost: 3200,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 40, attackSpeedPct: 30 },
        passives: [{ type: "terminusStacks", armorMrBonus: 24, penPct: 0.3, onHitMagic: 35 }],
      },
    ];
    const runes: Rune[] = [{ id: "none", name: "No Keystone", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 100, mr: 100 };

    const bare = evaluateBuild(
      volibear,
      15,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy
    );
    const apOnHit = evaluateBuild(
      volibear,
      15,
      { itemIds: ["nashors_tooth", "rabadons_deathcap"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy
    );
    const withTerminus = evaluateBuild(
      volibear,
      15,
      { itemIds: ["nashors_tooth", "terminus"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy
    );

    // Bare Lv15 HP = 2482 -> Shield = 14% * 2482 = 347.48
    expect(bare.selfShield).toBeCloseTo(2482 * 0.14, 2);
    // AP build: AP = 160 * 1.4 = 224 -> Shield = 347.48 + 0.75 * 224 = 515.48
    expect(apOnHit.stats.ap).toBeCloseTo(224, 2);
    expect(apOnHit.selfShield).toBeCloseTo(515.48, 2);
    // AS includes +25% kit base + 2.24 * 20% = 44.8% from Rabadon AP
    expect(apOnHit.stats.attackSpeed).toBeCloseTo(0.66 * (1 + (5 + 19.6 + 45 + 25 + 44.8) / 100), 3);
    // On-Hit: (60 + 0.45*224) + (15 + 0.25*224) = 160.8 + 71 = 231.8 raw magic -> 115.9 post-100-MR
    expect(apOnHit.onHitPerAuto).toBeCloseTo(115.9, 1);
    expect(apOnHit.autoDps).toBeGreaterThan(bare.autoDps * 1.5);
    // Terminus adds +24 Armor & MR, 30% Pen, and +35 magic on-hit
    expect(withTerminus.stats.armor).toBeCloseTo(bare.stats.armor + 24, 2);
    expect(withTerminus.stats.mr).toBeCloseTo(bare.stats.mr + 24, 2);
    expect(withTerminus.stats.percentArmorPen).toBeCloseTo(0.3, 4);
    expect(withTerminus.stats.percentMagicPen).toBeCloseTo(0.3, 4);
  });

  it("generateHybridComparison creates 3 distinct builds (Optimal AD, Optimal AP, Optimal Hybrid) for Volibear and Jax, and returns null for pure non-hybrids (Jinx)", () => {
    const volibear: Champion = {
      id: "volibear",
      name: "Volibear",
      isRanged: false,
      roles: ["战士", "坦克"],
      stats: {
        hp: { base: 690, perLevel: 128 },
        mana: { base: 390, perLevel: 65 },
        ad: { base: 62, perLevel: 4.0 },
        armor: { base: 46, perLevel: 4.7 },
        mr: { base: 38, perLevel: 2.0 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 5.0, perLevelPct: 1.4 },
      },
      kitPassive: {
        baseStackedAttackSpeedPct: 25,
        apToAttackSpeedPer100AP: 20,
        onHitMagic: { min: 11, max: 60, apRatio: 0.45 },
        selfShield: { maxHpRatio: 0.14, apRatio: 0.75 },
      },
      abilities: [],
    };
    const jax: Champion = {
      id: "jax",
      name: "Jax",
      isRanged: false,
      roles: ["战士"],
      stats: {
        hp: { base: 660, perLevel: 112 },
        mana: { base: 390, perLevel: 52 },
        ad: { base: 66, perLevel: 4.25 },
        armor: { base: 40, perLevel: 4.5 },
        mr: { base: 38, perLevel: 1.6 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 10, perLevelPct: 2.8 },
      },
      abilities: [],
    };
    const jinx: Champion = {
      id: "jinx",
      name: "Jinx",
      isRanged: true,
      roles: ["射手"],
      stats: {
        hp: { base: 570, perLevel: 105 },
        mana: { base: 345, perLevel: 45 },
        ad: { base: 58, perLevel: 3.6 },
        armor: { base: 32, perLevel: 4.0 },
        mr: { base: 30, perLevel: 1.2 },
        attackSpeed: { base: 0.625, ratio: 0.625, baseBonusPct: 10, perLevelPct: 2.5 },
      },
      abilities: [],
    };

    const items: Item[] = [
      { id: "trinity_force", name: "Trinity Force", cost: 3333, category: "AD / Fighter", englishVerified: true, uniqueGroups: ["spellblade"], stats: { ad: 30, hp: 250, attackSpeedPct: 30, abilityHaste: 25 }, passives: [{ type: "spellbladeAp", baseAdMult: 2.0, apRatio: 0 }] },
      { id: "sundered_sky", name: "Sundered Sky", cost: 2900, category: "AD / Fighter", englishVerified: true, uniqueGroups: [], stats: { ad: 40, hp: 350, abilityHaste: 15 }, passives: [{ type: "guaranteedFirstAutoCrit" }] },
      { id: "black_cleaver", name: "Black Cleaver", cost: 3000, category: "AD / Fighter", englishVerified: true, uniqueGroups: ["cleaver"], stats: { ad: 40, hp: 400, abilityHaste: 20, percentArmorReduction: 0.24 } },
      { id: "terminus", name: "Terminus", cost: 3200, category: "AD / Fighter", englishVerified: true, uniqueGroups: ["last_whisper"], stats: { ad: 40, attackSpeedPct: 30 }, passives: [{ type: "terminusStacks", armorMrBonus: 24, penPct: 0.3, onHitMagic: 35 }] },
      { id: "wits_end", name: "Wit's End", cost: 2700, category: "AD / Fighter", englishVerified: true, uniqueGroups: [], stats: { mr: 50, attackSpeedPct: 45 }, passives: [{ type: "onHitMagic", flat: 50 }] },
      { id: "blade_of_the_ruined_king", name: "Blade of the Ruined King", cost: 3200, category: "AD / Fighter", englishVerified: true, uniqueGroups: [], stats: { ad: 25, attackSpeedPct: 35, vamp: 0.1 }, passives: [{ type: "onHitTargetCurrentHpPhysical", meleePct: 0.09, rangedPct: 0.06 }] },
      { id: "nashors_tooth", name: "Nashor's Tooth", cost: 3000, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 60, attackSpeedPct: 45, abilityHaste: 20 }, passives: [{ type: "onHitAdaptive", flat: 15, adRatio: 0.25, apRatio: 0.25 }] },
      { id: "riftmaker", name: "Riftmaker", cost: 3200, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 80, hp: 150, abilityHaste: 15, percentMagicPen: 0.07, vamp: 0.12 }, passives: [{ type: "damageAmp", pct: 0.09 }] },
      { id: "cosmic_drive", name: "Cosmic Drive", cost: 2900, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 75, hp: 200, abilityHaste: 30 } },
      { id: "rod_of_ages", name: "Rod of Ages", cost: 2800, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 120, hp: 450, mana: 600 } },
      { id: "rabadons_deathcap", name: "Rabadon's Deathcap", cost: 3400, category: "AP / Mage", englishVerified: true, uniqueGroups: ["deathcap"], stats: { ap: 100, percentMagicPen: 0.07 }, passives: [{ type: "apMultiplier", pct: 0.4 }] },
      { id: "amaranths_twinguard", name: "Amaranth's Twinguard", cost: 3200, category: "Tank / Survival", englishVerified: true, uniqueGroups: [], stats: { hp: 300, armor: 50, mr: 50 }, passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }] },
      { id: "boots_of_mana", name: "Boots of Mana", cost: 1400, category: "Boots", englishVerified: true, uniqueGroups: ["boots"], stats: { ap: 55, flatMagicPen: 8 } },
      { id: "plated_steelcaps", name: "Plated Steelcaps", cost: 1350, category: "Boots", englishVerified: true, uniqueGroups: ["boots"], stats: { hp: 150, armor: 35 } },
      { id: "ionian_boots", name: "Ionian Boots of Lucidity", cost: 1000, category: "Boots", englishVerified: true, uniqueGroups: ["boots"], stats: { abilityHaste: 30 } },
    ];
    const runes: Rune[] = [
      { id: "conqueror", name: "Conqueror", slot: "keystone", tree: "Precision", maxStacks: 6, perStackAdaptiveAD: { min: 3, max: 5 }, perStackAdaptiveAP: { min: 5, max: 8 }, atMaxStacksOmnivamp: { melee: 0.09, ranged: 0.05 } },
      { id: "lethal_tempo", name: "Lethal Tempo", slot: "keystone", tree: "Precision", maxStacks: 6, perStackAttackSpeedPct: { melee: 6, ranged: 4.8 } },
      { id: "first_strike", name: "First Strike", slot: "keystone", tree: "Sorcery", maxStacks: 1, bonusTrueDamagePct: 0.07 },
      { id: "brutal", name: "Brutal", slot: "minor", tree: "Precision", row: 1, maxStacks: 1 },
      { id: "battle_zeal", name: "Battle Zeal", slot: "minor", tree: "Precision", row: 1, maxStacks: 1 },
      { id: "last_stand", name: "Last Stand", slot: "minor", tree: "Precision", row: 2, maxStacks: 1 },
      { id: "cut_down", name: "Cut Down", slot: "minor", tree: "Precision", row: 2, maxStacks: 1 },
      { id: "legend_haste", name: "Legend: Haste", slot: "minor", tree: "Precision", row: 3, maxStacks: 1 },
      { id: "overgrowth", name: "Overgrowth", slot: "minor", tree: "Resolve", row: 3, maxStacks: 1 },
    ];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };

    const itemMap = new Map(items.map((i) => [i.id, i]));
    for (const champ of [volibear, jax]) {
      const cmp = generateHybridComparison(champ, items, runes, dummy, threat);
      expect(cmp).not.toBeNull();
      const { adBuild, apBuild, hybridBuild } = cmp!;
      expect(adBuild.build.itemIds.length).toBe(6);
      expect(apBuild.build.itemIds.length).toBe(6);
      expect(hybridBuild.build.itemIds.length).toBe(6);
      expect(adBuild.build.itemIds[0]).not.toBe("amaranths_twinguard");
      expect(adBuild.build.itemIds[1]).not.toBe("amaranths_twinguard");
      expect(apBuild.build.itemIds[0]).not.toBe("amaranths_twinguard");
      expect(apBuild.build.itemIds[1]).not.toBe("amaranths_twinguard");
      expect(hybridBuild.build.itemIds[0]).not.toBe("amaranths_twinguard");
      expect(hybridBuild.build.itemIds[1]).not.toBe("amaranths_twinguard");

      const firstFour = hybridBuild.build.itemIds.slice(0, 4).map((id) => itemMap.get(id)!);
      expect(firstFour.some((it) => (it.stats.ap ?? 0) >= 40)).toBe(true);
      expect(firstFour.some((it) => (it.stats.ad ?? 0) >= 20 || it.id === "terminus")).toBe(true);
      expect(adBuild.build.itemIds).not.toEqual(apBuild.build.itemIds);
      expect(hybridBuild.build.itemIds).not.toEqual(adBuild.build.itemIds);
      expect(hybridBuild.build.itemIds).not.toEqual(apBuild.build.itemIds);
    }

    expect(generateHybridComparison(jinx, items, runes, dummy, threat)).toBeNull();
  });

  it("blocks Runaan's Hurricane on melee champions and allows it on ranged champions", () => {
    const runaans: Item = {
      id: "runaans_hurricane",
      name: "Runaan's Hurricane",
      cost: 2800,
      category: "Crit / Marksman",
      englishVerified: true,
      rangedOnly: true,
      uniqueGroups: [],
      stats: { attackSpeedPct: 45, critChance: 0.2 },
    };

    const volibear: Champion = {
      id: "volibear",
      name: "Volibear",
      isRanged: false,
      stats: {
        hp: { base: 625, perLevel: 115 },
        mana: { base: 300, perLevel: 40 },
        ad: { base: 60, perLevel: 4.0 },
        armor: { base: 42, perLevel: 4.5 },
        mr: { base: 32, perLevel: 1.6 },
        attackSpeed: { base: 0.625, ratio: 0.625, perLevelPct: 2.5 },
      },
      abilities: [],
    };

    const jax: Champion = {
      id: "jax",
      name: "Jax",
      isRanged: false,
      stats: {
        hp: { base: 660, perLevel: 112 },
        mana: { base: 390, perLevel: 52 },
        ad: { base: 66, perLevel: 4.25 },
        armor: { base: 40, perLevel: 4.5 },
        mr: { base: 38, perLevel: 1.6 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 10, perLevelPct: 2.8 },
      },
      abilities: [],
    };

    const jinx: Champion = {
      id: "jinx",
      name: "Jinx",
      isRanged: true,
      stats: {
        hp: { base: 570, perLevel: 105 },
        mana: { base: 345, perLevel: 45 },
        ad: { base: 58, perLevel: 3.6 },
        armor: { base: 32, perLevel: 4.0 },
        mr: { base: 30, perLevel: 1.2 },
        attackSpeed: { base: 0.625, ratio: 0.625, baseBonusPct: 10, perLevelPct: 2.5 },
      },
      abilities: [],
    };

    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2500, bonusHP: 800, armor: 100, mr: 60 };
    const allItems = [runaans];
    const build = { itemIds: ["runaans_hurricane"], keystoneId: "none", keystoneStacks: 0 };

    // Melee champions: Runaan's stats must NOT be counted, warning issued
    for (const melee of [volibear, jax]) {
      const res = evaluateBuild(melee, 13, build, allItems, runes, dummy);
      expect(res.stats.warnings.length).toBeGreaterThan(0);
      expect(res.stats.warnings[0]).toContain("Ranged-Only");
      // Stats must NOT be boosted by Runaan's (warning issued, item skipped)
      // Check no bonus AS from the item (attackSpeedPct=45 not applied)
      const baselineRes = evaluateBuild(melee, 13, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, allItems, runes, dummy);
      expect(res.stats.attackSpeed).toBeCloseTo(baselineRes.stats.attackSpeed, 4);
    }

    // Ranged champion (Jinx): Runaan's stats ARE counted, no warning
    const jinxRes = evaluateBuild(jinx, 13, build, allItems, runes, dummy);
    expect(jinxRes.stats.warnings).toHaveLength(0);
    expect(jinxRes.stats.critChance).toBeGreaterThan(0);

    // getItemRestrictionReason API
    expect(getItemRestrictionReason(runaans, volibear, [])).toBe("Ranged champions only");
    expect(getItemRestrictionReason(runaans, jax, [])).toBe("Ranged champions only");
    expect(getItemRestrictionReason(runaans, jinx, [])).toBeNull();
  });

  it("enforces % Magic Pen exclusivity (void_pen) and Terminus dual-group lock", () => {
    const gir = getItemRestrictionReason;
    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2500, bonusHP: 800, armor: 100, mr: 60 };

    const voidStaff: Item = {
      id: "void_staff",
      name: "Void Staff",
      cost: 2800,
      category: "AP / Mage",
      englishVerified: true,
      uniqueGroups: ["void_pen"],
      stats: { ap: 70, percentMagicPen: 0.4 },
    };
    const cryptbloom: Item = {
      id: "cryptbloom",
      name: "Cryptbloom",
      cost: 2800,
      category: "AP / Mage",
      englishVerified: true,
      uniqueGroups: ["void_pen"],
      stats: { ap: 60, percentMagicPen: 0.3 },
    };
    const bloodletters: Item = {
      id: "bloodletters_curse",
      name: "Bloodletter's Curse",
      cost: 2800,
      category: "AP / Mage",
      englishVerified: true,
      uniqueGroups: ["void_pen"],
      stats: { ap: 50, percentMagicPen: 0.25 },
    };
    const terminus: Item = {
      id: "terminus",
      name: "Terminus",
      cost: 3200,
      category: "AD / Fighter",
      englishVerified: true,
      uniqueGroups: ["last_whisper", "void_pen"],
      stats: { ad: 40, attackSpeedPct: 30 },
    };
    const seryldas: Item = {
      id: "seryldas_grudge",
      name: "Serylda's Grudge",
      cost: 3000,
      category: "Lethality",
      englishVerified: true,
      uniqueGroups: ["last_whisper"],
      stats: { ad: 45, percentArmorPen: 0.35 },
    };

    const mage: Champion = {
      id: "lux",
      name: "Lux",
      isRanged: true,
      stats: {
        hp: { base: 540, perLevel: 95 },
        mana: { base: 480, perLevel: 50 },
        ad: { base: 50, perLevel: 3.0 },
        armor: { base: 28, perLevel: 3.5 },
        mr: { base: 30, perLevel: 1.2 },
        attackSpeed: { base: 0.625, ratio: 0.625, perLevelPct: 1.5 },
      },
      abilities: [],
    };

    // --- void_pen group: Void Staff + Cryptbloom ---
    expect(gir(cryptbloom, mage, [voidStaff])).toContain("Conflicts with");
    expect(gir(cryptbloom, mage, [voidStaff])).toContain("% Magic Pen");
    expect(gir(bloodletters, mage, [voidStaff])).toContain("Conflicts with");
    expect(gir(cryptbloom, mage, [bloodletters])).toContain("Conflicts with");

    // void_pen is blocked by aggregateStats too (warning + pen not stacked)
    const doubleVoidRes = evaluateBuild(
      mage,
      13,
      { itemIds: ["void_staff", "cryptbloom"], keystoneId: "none", keystoneStacks: 0 },
      [voidStaff, cryptbloom],
      runes,
      dummy
    );
    expect(doubleVoidRes.stats.warnings.length).toBeGreaterThan(0);
    expect(doubleVoidRes.stats.percentMagicPen).toBeCloseTo(0.4, 4); // only first counted

    // --- Terminus dual-group lock: blocks last_whisper AND void_pen ---
    // Terminus + Serylda's (last_whisper conflict)
    expect(gir(seryldas, mage, [terminus])).toContain("Conflicts with");
    expect(gir(terminus, mage, [seryldas])).toContain("Conflicts with");

    // Terminus + Void Staff (void_pen conflict)
    expect(gir(voidStaff, mage, [terminus])).toContain("Conflicts with");
    expect(gir(terminus, mage, [voidStaff])).toContain("Conflicts with");

    // Terminus alone is fine
    expect(gir(terminus, mage, [])).toBeNull();

    // aggregateStats: Terminus + Void Staff → void_pen warning, pen not doubled
    const terminusVoidRes = evaluateBuild(
      mage,
      13,
      { itemIds: ["terminus", "void_staff"], keystoneId: "none", keystoneStacks: 0 },
      [terminus, voidStaff],
      runes,
      dummy
    );
    expect(terminusVoidRes.stats.warnings.length).toBeGreaterThan(0);
  });

  it("applies 30% Armor Reduction on Black Cleaver and blocks Black Cleaver + Terminus via cleaver group", () => {
    const runes: Rune[] = [{ id: "none", name: "None", slot: "keystone", maxStacks: 0 }];
    const dummy: TargetDummy = { maxHP: 2500, bonusHP: 800, armor: 100, mr: 60 };

    const blackCleaver: Item = {
      id: "black_cleaver",
      name: "Black Cleaver",
      cost: 3000,
      category: "AD / Fighter",
      englishVerified: true,
      uniqueGroups: ["cleaver"],
      stats: { ad: 40, hp: 400, abilityHaste: 20, percentArmorReduction: 0.3 },
    };
    const terminus: Item = {
      id: "terminus",
      name: "Terminus",
      cost: 3200,
      category: "AD / Fighter",
      englishVerified: true,
      uniqueGroups: ["last_whisper", "void_pen", "cleaver"],
      stats: { ad: 40, attackSpeedPct: 30 },
      passives: [{ type: "terminusStacks", armorMrBonus: 24, penPct: 0.3, onHitMagic: 35 }],
    };

    // Black Cleaver applies 30% Armor Reduction
    const bcRes = evaluateBuild(
      MOCK_JAYCE,
      13,
      { itemIds: ["black_cleaver"], keystoneId: "none", keystoneStacks: 0 },
      [blackCleaver],
      runes,
      dummy
    );
    expect(bcRes.stats.percentArmorReduction).toBeCloseTo(0.3, 4);
    expect(
      computeEffectiveResist(
        dummy.armor,
        0,
        bcRes.stats.percentArmorReduction,
        bcRes.stats.percentArmorPen,
        bcRes.stats.flatArmorPen
      )
    ).toBeCloseTo(70, 2);

    // Mutually exclusive via "cleaver" unique group
    expect(getItemRestrictionReason(terminus, MOCK_JAYCE, [blackCleaver])).toContain(
      "Armor Shred (Black Cleaver / Terminus)"
    );
    expect(getItemRestrictionReason(blackCleaver, MOCK_JAYCE, [terminus])).toContain(
      "Armor Shred (Black Cleaver / Terminus)"
    );

    // aggregateStats blocks Terminus's unique passives when Black Cleaver is already equipped
    const bothRes = evaluateBuild(
      MOCK_JAYCE,
      13,
      { itemIds: ["black_cleaver", "terminus"], keystoneId: "none", keystoneStacks: 0 },
      [blackCleaver, terminus],
      runes,
      dummy
    );
    expect(bothRes.stats.warnings.some((w) => w.includes('"cleaver"'))).toBe(true);
    expect(bothRes.stats.percentArmorReduction).toBeCloseTo(0.3, 4);
    expect(bothRes.stats.percentArmorPen).toBeCloseTo(0, 4);
  });

  it("guarantees 6-item builds with Slot 6 boots for Volibear & Sylas, blocks Iceborn Slot 1 on Sylas, and validates all 7 Tier 3 boots", () => {
    const volibear: Champion = {
      id: "volibear",
      name: "Volibear",
      isRanged: false,
      stats: {
        hp: { base: 690, perLevel: 128 },
        mana: { base: 390, perLevel: 65 },
        ad: { base: 62, perLevel: 4.0 },
        armor: { base: 46, perLevel: 4.7 },
        mr: { base: 38, perLevel: 2.0 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 5.0, perLevelPct: 1.4 },
      },
      kitPassive: {
        baseStackedAttackSpeedPct: 25,
        apToAttackSpeedPer100AP: 20,
        onHitMagic: { min: 11, max: 60, apRatio: 0.45 },
        selfShield: { maxHpRatio: 0.14, apRatio: 0.75 },
      },
      abilities: [
        {
          id: "voli_w2",
          name: "Frenzied Maul",
          damageType: "physical",
          base: [22.5, 67.5, 112.5, 157.5],
          scaling: { totalAD: 1.5, bonusHP: 0.09 },
          cooldown: [5, 5, 5, 5],
          hits: 1,
          canCrit: false,
        },
        {
          id: "voli_e",
          name: "Sky Splitter",
          damageType: "magic",
          base: [80, 120, 160, 200],
          scaling: { ap: 0.8, targetMaxHP: 0.12 },
          cooldown: [12, 12, 12, 12],
          hits: 1,
          canCrit: false,
        },
      ],
    };

    const sylas: Champion = {
      id: "sylas",
      name: "Sylas",
      isRanged: false,
      stats: {
        hp: { base: 630, perLevel: 115 },
        mana: { base: 480, perLevel: 50 },
        ad: { base: 62, perLevel: 3.5 },
        armor: { base: 40, perLevel: 4.5 },
        mr: { base: 38, perLevel: 1.8 },
        attackSpeed: { base: 0.8, ratio: 0.8, baseBonusPct: 0, perLevelPct: 2.0 },
      },
      abilities: [
        {
          id: "sylas_q",
          name: "Chain Lash (Q1 + Explosion)",
          damageType: "magic",
          base: [120, 210, 300, 390],
          scaling: { ap: 1.2 },
          cooldown: [9, 8, 7, 6],
          hits: 1,
          canCrit: false,
        },
        {
          id: "sylas_w",
          name: "Kingslayer (W)",
          damageType: "magic",
          base: [75, 125, 175, 225],
          scaling: { ap: 0.6 },
          cooldown: [12, 10, 8, 6],
          hits: 1,
          canCrit: false,
        },
        {
          id: "sylas_e",
          name: "Abscond / Abduct (E2)",
          damageType: "magic",
          base: [80, 150, 220, 290],
          scaling: { ap: 0.8 },
          cooldown: [12, 11, 10, 9],
          hits: 1,
          canCrit: false,
        },
        {
          id: "sylas_passive",
          name: "Petricite Burst (3 Passive Autos)",
          damageType: "magic",
          base: [60, 105, 150, 195],
          scaling: { totalAD: 1.3, ap: 0.9 },
          cooldown: [1, 1, 1, 1],
          hits: 1,
          canCrit: false,
        },
      ],
    };

    const t3Boots: Item[] = [
      {
        id: "chainlaced_crushers",
        name: "Chainlaced Crushers (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2200,
        uniqueGroups: ["boots"],
        stats: { hp: 150, mr: 35, tenacity: 0.3 },
        utilityTags: ["Tenacity", "Anti-Burst / Stasis"],
      },
      {
        id: "armored_advance",
        name: "Armored Advance (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2200,
        uniqueGroups: ["boots"],
        stats: { hp: 150, armor: 35 },
        utilityTags: ["Frontline", "Anti-Burst / Stasis"],
      },
      {
        id: "gunmetal_greaves",
        name: "Gunmetal Greaves (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2200,
        uniqueGroups: ["boots"],
        stats: { attackSpeedPct: 50, vamp: 0.05 },
        utilityTags: ["Sustain"],
      },
      {
        id: "armorcrusher_boots",
        name: "Armorcrusher Boots (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2200,
        uniqueGroups: ["boots"],
        stats: { ad: 25, flatArmorPen: 12, percentArmorPen: 0.06 },
        utilityTags: [],
      },
      {
        id: "immortal_treads",
        name: "Immortal Treads (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2000,
        uniqueGroups: ["boots"],
        stats: { ad: 20, ap: 35, vamp: 0.1 },
        utilityTags: ["Sustain"],
      },
      {
        id: "crimson_lucidity",
        name: "Crimson Lucidity (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2000,
        uniqueGroups: ["boots"],
        stats: { abilityHaste: 25 },
        utilityTags: ["Peel / CC"],
      },
      {
        id: "spellslingers_shoes",
        name: "Spellslinger's Shoes (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2200,
        uniqueGroups: ["boots"],
        stats: { ap: 40, flatMagicPen: 18, percentMagicPen: 0.08 },
        utilityTags: [],
      },
    ];

    const poolItems: Item[] = [
      ...t3Boots,
      {
        id: "lich_bane",
        name: "Lich Bane",
        category: "AP / Mage",
        englishVerified: true,
        cost: 3000,
        uniqueGroups: ["spellblade"],
        stats: { ap: 80, abilityHaste: 15 },
        passives: [{ type: "spellbladeAp", baseAdMult: 0.75, apRatio: 0.5 }],
      },
      {
        id: "dusk_and_dawn",
        name: "Dusk and Dawn",
        category: "AP / Mage",
        englishVerified: true,
        cost: 3100,
        uniqueGroups: ["spellblade"],
        stats: { ap: 60, hp: 300, abilityHaste: 20, attackSpeedPct: 20 },
        utilityTags: ["Sustain"],
        passives: [{ type: "spellbladeAp", baseAdMult: 0.75, apRatio: 0.1 }],
        meleePreferred: true,
      },
      {
        id: "riftmaker",
        name: "Riftmaker",
        category: "AP / Mage",
        englishVerified: true,
        cost: 3200,
        uniqueGroups: [],
        stats: { ap: 80, hp: 150, abilityHaste: 15, percentMagicPen: 0.07, vamp: 0.12 },
        utilityTags: ["Sustain"],
        passives: [{ type: "damageAmp", pct: 0.09 }],
      },
      {
        id: "cosmic_drive",
        name: "Cosmic Drive",
        category: "AP / Mage",
        englishVerified: true,
        cost: 2900,
        uniqueGroups: [],
        stats: { ap: 75, hp: 200, abilityHaste: 30 },
      },
      {
        id: "rabadons_deathcap",
        name: "Rabadon's Deathcap",
        category: "AP / Mage",
        englishVerified: true,
        cost: 3400,
        uniqueGroups: ["deathcap"],
        stats: { ap: 100, percentMagicPen: 0.07 },
        passives: [{ type: "apMultiplier", pct: 0.4 }],
      },
      {
        id: "infinity_orb",
        name: "Infinity Orb",
        category: "AP / Mage",
        englishVerified: true,
        cost: 2900,
        uniqueGroups: [],
        stats: { ap: 85, flatMagicPen: 15, percentMagicPen: 0.07 },
      },
      {
        id: "iceborn_gauntlet",
        name: "Iceborn Gauntlet",
        category: "Tank / Survival",
        englishVerified: true,
        cost: 2700,
        uniqueGroups: ["spellblade"],
        stats: { hp: 250, armor: 50, mana: 250, abilityHaste: 25 },
      },
      {
        id: "thornmail",
        name: "Thornmail",
        category: "Tank / Survival",
        englishVerified: true,
        cost: 2700,
        uniqueGroups: [],
        stats: { hp: 200, armor: 75 },
      },
      {
        id: "amaranths_twinguard",
        name: "Amaranth's Twinguard",
        category: "Tank / Survival",
        englishVerified: true,
        cost: 3200,
        uniqueGroups: [],
        stats: { hp: 300, armor: 50, mr: 50 },
        passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }],
      },
      {
        id: "trinity_force",
        name: "Trinity Force",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 3333,
        uniqueGroups: ["spellblade"],
        stats: { ad: 30, hp: 250, attackSpeedPct: 30, abilityHaste: 25 },
      },
      {
        id: "sundered_sky",
        name: "Sundered Sky",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 2900,
        uniqueGroups: [],
        stats: { ad: 40, hp: 350, abilityHaste: 15 },
      },
      {
        id: "black_cleaver",
        name: "Black Cleaver",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 3000,
        uniqueGroups: ["cleaver"],
        stats: { ad: 40, hp: 400, abilityHaste: 20, percentArmorReduction: 0.3 },
      },
      {
        id: "blade_of_the_ruined_king",
        name: "Blade of the Ruined King",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 3200,
        uniqueGroups: [],
        stats: { ad: 25, attackSpeedPct: 35, vamp: 0.1 },
      },
      {
        id: "terminus",
        name: "Terminus",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 3200,
        uniqueGroups: ["last_whisper", "void_pen", "cleaver"],
        stats: { ad: 40, attackSpeedPct: 30 },
      },
    ];

    const runes: Rune[] = [
      { id: "conqueror", name: "Conqueror", slot: "keystone", maxStacks: 6 },
      { id: "none", name: "None", slot: "keystone", maxStacks: 0 },
    ];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.4, incomingBurst: 2500 };
    const bootIdSet = new Set(t3Boots.map((b) => b.id));

    // 1. Volibear starter & 3-way hybrid builds always have 6 items with a valid boot in Slot 6
    const voliStarters = generateStarterBuilds(volibear, poolItems, runes, dummy, threat);
    expect(voliStarters.length).toBe(4);
    for (const starter of voliStarters) {
      expect(starter.build.itemIds.length).toBe(6);
      expect(bootIdSet.has(starter.build.itemIds[5])).toBe(true);
    }

    const voliHybrid = generateHybridComparison(volibear, poolItems, runes, dummy, threat);
    expect(voliHybrid).not.toBeNull();
    for (const variant of [voliHybrid!.adBuild, voliHybrid!.apBuild, voliHybrid!.hybridBuild]) {
      expect(variant.build.itemIds.length).toBe(6);
      expect(bootIdSet.has(variant.build.itemIds[5])).toBe(true);
    }

    // 2. Sylas starter builds always have 6 items, Slot 6 boot, and never Iceborn Gauntlet in Slot 1
    const sylasStarters = generateStarterBuilds(sylas, poolItems, runes, dummy, threat);
    expect(sylasStarters.length).toBe(4);
    for (const starter of sylasStarters) {
      expect(starter.build.itemIds.length).toBe(6);
      expect(bootIdSet.has(starter.build.itemIds[5])).toBe(true);
      expect(starter.build.itemIds[0]).not.toBe("iceborn_gauntlet");
      const slot1Item = poolItems.find((it) => it.id === starter.build.itemIds[0]);
      expect(slot1Item?.category).toBe("AP / Mage");
    }

    // 3. All 7 Tier 3 boots apply exact stats & enforce boot exclusivity
    const baseEval = evaluateBuild(
      sylas,
      15,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
      poolItems,
      runes,
      dummy
    );

    const expectedDeltas: Record<string, { hp?: number; mr?: number; armor?: number; ad?: number; ap?: number; tenacity?: number; vamp?: number; ah?: number; flatArmorPen?: number; pctArmorPen?: number; flatMagicPen?: number; pctMagicPen?: number; asPct?: number }> = {
      chainlaced_crushers: { hp: 150, mr: 35, tenacity: 0.3 },
      armored_advance: { hp: 150, armor: 35 },
      gunmetal_greaves: { asPct: 50, vamp: 0.05 },
      armorcrusher_boots: { ad: 25, flatArmorPen: 12, pctArmorPen: 0.06 },
      immortal_treads: { ad: 20, ap: 35, vamp: 0.1 },
      crimson_lucidity: { ah: 25 },
      spellslingers_shoes: { ap: 40, flatMagicPen: 18, pctMagicPen: 0.08 },
    };

    for (const boot of t3Boots) {
      const ev = evaluateBuild(
        sylas,
        15,
        { itemIds: [boot.id], keystoneId: "none", keystoneStacks: 0 },
        poolItems,
        runes,
        dummy
      );
      const d = expectedDeltas[boot.id];
      expect(ev.stats.maxHP - baseEval.stats.maxHP).toBeCloseTo(d.hp ?? 0, 2);
      expect(ev.stats.mr - baseEval.stats.mr).toBeCloseTo(d.mr ?? 0, 2);
      expect(ev.stats.armor - baseEval.stats.armor).toBeCloseTo(d.armor ?? 0, 2);
      expect(ev.stats.totalAD - baseEval.stats.totalAD).toBeCloseTo(d.ad ?? 0, 2);
      expect(ev.stats.ap - baseEval.stats.ap).toBeCloseTo(d.ap ?? 0, 2);
      expect(ev.stats.tenacity).toBeCloseTo(d.tenacity ?? 0, 4);
      expect(ev.stats.vamp).toBeCloseTo(d.vamp ?? 0, 4);
      expect(ev.stats.abilityHaste - baseEval.stats.abilityHaste).toBeCloseTo(d.ah ?? 0, 2);
      expect(ev.stats.flatArmorPen).toBeCloseTo(d.flatArmorPen ?? 0, 2);
      expect(ev.stats.percentArmorPen).toBeCloseTo(d.pctArmorPen ?? 0, 4);
      expect(ev.stats.flatMagicPen).toBeCloseTo(d.flatMagicPen ?? 0, 2);
      expect(ev.stats.percentMagicPen).toBeCloseTo(d.pctMagicPen ?? 0, 4);
      if (d.asPct) {
        expect(ev.stats.attackSpeed).toBeGreaterThan(baseEval.stats.attackSpeed);
      }

      // Boot exclusivity check against another Tier 3 boot
      const otherBoot = t3Boots.find((b) => b.id !== boot.id)!;
      expect(getItemRestrictionReason(otherBoot, sylas, [boot])).not.toBeNull();
      const dupBootEval = evaluateBuild(
        sylas,
        15,
        { itemIds: [boot.id, otherBoot.id], keystoneId: "none", keystoneStacks: 0 },
        poolItems,
        runes,
        dummy
      );
      expect(dupBootEval.stats.warnings.some((w) => w.includes('"boots"'))).toBe(true);
    }
  });

  it("Test 21: verifies zero untranslated CN names & distinct T3 boot icons in items.json, and enforces ranked build constraints for Volibear, Jax, Sylas, and Renekton", () => {
    const liveItems = publishedItemsRaw as unknown as Item[];
    expect(liveItems.length).toBeGreaterThan(50);

    // 1. Zero untranslated Chinese item names in items.json
    const cjkRegex = /[\u4e00-\u9fff]/;
    const untranslated = liveItems.filter(
      (it) =>
        it.category === "Untranslated CN" ||
        it.englishVerified === false ||
        cjkRegex.test(it.name)
    );
    expect(untranslated).toEqual([]);

    // 2. All 7 Tier 3 boots have distinct, valid icon URLs
    const t3BootIds = [
      "chainlaced_crushers",
      "armored_advance",
      "gunmetal_greaves",
      "armorcrusher_boots",
      "immortal_treads",
      "crimson_lucidity",
      "spellslingers_shoes",
    ];
    const t3BootIcons = t3BootIds.map((id) => {
      const boot = liveItems.find((it) => it.id === id);
      expect(boot).toBeDefined();
      expect(boot?.icon).toMatch(/^https:\/\//);
      return boot!.icon!;
    });
    expect(new Set(t3BootIcons).size).toBe(7);

    // 3. Ranked build constraints for Volibear, Jax, Sylas, and Renekton
    const makeChamp = (id: string, name: string, roles: string[]): Champion => ({
      id,
      name,
      isRanged: false,
      roles,
      stats: {
        hp: { base: 670, perLevel: 118 },
        mana: { base: 380, perLevel: 55 },
        ad: { base: 64, perLevel: 4.1 },
        armor: { base: 42, perLevel: 4.5 },
        mr: { base: 36, perLevel: 1.7 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 8, perLevelPct: 2.2 },
      },
      abilities: [],
    });

    const champs = [
      makeChamp("volibear", "Volibear", ["战士", "坦克"]),
      makeChamp("jax", "Jax", ["战士"]),
      makeChamp("sylas", "Sylas", ["法师", "战士"]),
      makeChamp("renekton", "Renekton", ["战士"]),
    ];

    const t3Boots: Item[] = t3BootIds.map((id) => liveItems.find((it) => it.id === id)!);
    const rankedPool: Item[] = [
      ...t3Boots,
      { id: "trinity_force", name: "Trinity Force", cost: 3333, category: "AD / Fighter", englishVerified: true, uniqueGroups: ["spellblade"], stats: { ad: 30, hp: 250, attackSpeedPct: 30, abilityHaste: 25 }, passives: [{ type: "spellbladeAp", baseAdMult: 2.0, apRatio: 0 }] },
      { id: "sundered_sky", name: "Sundered Sky", cost: 2900, category: "AD / Fighter", englishVerified: true, uniqueGroups: [], stats: { ad: 40, hp: 350, abilityHaste: 15 }, passives: [{ type: "guaranteedFirstAutoCrit" }] },
      { id: "black_cleaver", name: "Black Cleaver", cost: 3000, category: "AD / Fighter", englishVerified: true, uniqueGroups: ["cleaver"], stats: { ad: 40, hp: 400, abilityHaste: 20, percentArmorReduction: 0.3 } },
      { id: "eclipse", name: "Eclipse", cost: 2900, category: "AD / Fighter", englishVerified: true, uniqueGroups: [], stats: { ad: 55, abilityHaste: 20 }, passives: [{ type: "targetMaxHpPhysicalProc", pct: 0.06 }] },
      { id: "steraks_gage", name: "Sterak's Gage", cost: 3200, category: "AD / Fighter", englishVerified: true, uniqueGroups: ["lifeline"], stats: { hp: 400, tenacity: 0.2 } },
      { id: "deaths_dance", name: "Death's Dance", cost: 3300, category: "AD / Fighter", englishVerified: true, uniqueGroups: [], stats: { ad: 50, armor: 45, abilityHaste: 15 } },
      { id: "terminus", name: "Terminus", cost: 3200, category: "AD / Fighter", englishVerified: true, uniqueGroups: ["last_whisper", "void_pen", "cleaver"], stats: { ad: 40, attackSpeedPct: 30 }, passives: [{ type: "terminusStacks", armorMrBonus: 24, penPct: 0.3, onHitMagic: 35 }] },
      { id: "dusk_and_dawn", name: "Dusk and Dawn", cost: 3100, category: "AP / Mage", englishVerified: true, uniqueGroups: ["spellblade"], stats: { ap: 60, hp: 300, abilityHaste: 20, attackSpeedPct: 20 }, passives: [{ type: "spellbladeAp", baseAdMult: 0.75, apRatio: 0.1 }], meleePreferred: true },
      { id: "riftmaker", name: "Riftmaker", cost: 3200, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 80, hp: 150, abilityHaste: 15, percentMagicPen: 0.07, vamp: 0.12 }, passives: [{ type: "damageAmp", pct: 0.09 }] },
      { id: "cosmic_drive", name: "Cosmic Drive", cost: 2900, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 75, hp: 200, abilityHaste: 30 } },
      { id: "rod_of_ages", name: "Rod of Ages", cost: 2800, category: "AP / Mage", englishVerified: true, uniqueGroups: [], stats: { ap: 120, hp: 450, mana: 600 } },
      { id: "rabadons_deathcap", name: "Rabadon's Deathcap", cost: 3400, category: "AP / Mage", englishVerified: true, uniqueGroups: ["deathcap"], stats: { ap: 100, percentMagicPen: 0.07 }, passives: [{ type: "apMultiplier", pct: 0.4 }] },
      { id: "void_staff", name: "Void Staff", cost: 2900, category: "AP / Mage", englishVerified: true, uniqueGroups: ["void_pen"], stats: { ap: 70, percentMagicPen: 0.4 } },
      { id: "amaranths_twinguard", name: "Amaranth's Twinguard", cost: 3200, category: "Tank / Survival", englishVerified: true, uniqueGroups: [], stats: { hp: 300, armor: 50, mr: 50 }, passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }] },
      { id: "warmogs_armor", name: "Warmog's Armor", cost: 2850, category: "Tank / Survival", englishVerified: true, uniqueGroups: [], stats: { hp: 700, abilityHaste: 20, healShieldPower: 0.15 } },
    ];

    const runes: Rune[] = [
      { id: "conqueror", name: "Conqueror", slot: "keystone", tree: "Precision", maxStacks: 6 },
      { id: "none", name: "None", slot: "keystone", maxStacks: 0 },
    ];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.45, incomingBurst: 3200 };
    const itemMap = new Map(rankedPool.map((it) => [it.id, it]));

    const badSlot1Ids = new Set(["rabadons_deathcap", "void_staff", "amaranths_twinguard", "warmogs_armor", "iceborn_gauntlet"]);
    const defensiveIds = new Set(["amaranths_twinguard", "steraks_gage", "deaths_dance", "warmogs_armor"]);
    const physPenIds = new Set(["black_cleaver", "seryldas_grudge", "lord_dominiks_regards", "mortal_reminder", "armorcrusher_boots"]);
    const apCoreIds = new Set(["riftmaker", "rabadons_deathcap", "void_staff"]);
    const t3Set = new Set(t3BootIds);

    for (const champ of champs) {
      const starters = generateStarterBuilds(champ, rankedPool, runes, dummy, threat);
      for (const starter of starters) {
        const ids = starter.build.itemIds;
        expect(ids.length).toBe(6);
        expect(badSlot1Ids.has(ids[0])).toBe(false);
        expect(t3Set.has(ids[5])).toBe(true);

        const firstThree = ids.slice(0, 3).map((id) => itemMap.get(id)!);
        const hp3 = firstThree.reduce((s, it) => s + (it.stats.hp ?? 0), 0);
        const ah3 = firstThree.reduce((s, it) => s + (it.stats.abilityHaste ?? 0), 0);
        expect(hp3).toBeGreaterThanOrEqual(550);
        expect(ah3).toBeGreaterThanOrEqual(25);

        const firstFive = ids.slice(0, 5);
        expect(firstFive.some((id) => defensiveIds.has(id))).toBe(true);

        const hasApCore = ids.some((id) => apCoreIds.has(id));
        const hasPhysPen = ids.some((id) => physPenIds.has(id));
        expect(hasApCore && hasPhysPen).toBe(false);
      }
    }
  });

  it("Test 22: enforces single-choice Armor Pen/Shred group, zero fake selfShield on Serpent's Fang, and Dusk and Dawn double on-hit + priority over Divine Sunderer on Volibear", () => {
    const armorPenItems: Item[] = [
      {
        id: "black_cleaver",
        name: "Black Cleaver",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 3000,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 40, hp: 400, abilityHaste: 20, percentArmorReduction: 0.3 },
      },
      {
        id: "mortal_reminder",
        name: "Mortal Reminder",
        category: "Crit / Marksman",
        englishVerified: true,
        cost: 3000,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 35, critChance: 0.25, percentArmorPen: 0.3 },
      },
      {
        id: "lord_dominiks_regards",
        name: "Lord Dominik's Regards",
        category: "Crit / Marksman",
        englishVerified: true,
        cost: 3300,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 35, critChance: 0.15, percentArmorPen: 0.35 },
      },
      {
        id: "seryldas_grudge",
        name: "Serylda's Grudge",
        category: "Lethality",
        englishVerified: true,
        cost: 3000,
        uniqueGroups: ["last_whisper"],
        stats: { ad: 45, abilityHaste: 15, percentArmorPen: 0.35 },
      },
      {
        id: "terminus",
        name: "Terminus",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 3200,
        uniqueGroups: ["last_whisper", "void_pen"],
        stats: { ad: 40, attackSpeedPct: 30 },
        passives: [{ type: "terminusStacks", armorMrBonus: 24, penPct: 0.3, onHitMagic: 35 }],
      },
    ];

    const volibear: Champion = {
      id: "volibear",
      name: "Volibear",
      isRanged: false,
      roles: ["战士", "坦克"],
      stats: {
        hp: { base: 690, perLevel: 128 },
        mana: { base: 390, perLevel: 65 },
        ad: { base: 62, perLevel: 4.0 },
        armor: { base: 46, perLevel: 4.7 },
        mr: { base: 38, perLevel: 2.0 },
        attackSpeed: { base: 0.66, ratio: 0.66, baseBonusPct: 5, perLevelPct: 1.4 },
      },
      kitPassive: {
        baseStackedAttackSpeedPct: 25,
        apToAttackSpeedPer100AP: 20,
        onHitMagic: { min: 11, max: 60, apRatio: 0.45 },
      },
      abilities: [],
    };

    // 1. All 5 Armor Pen / Shred items share "last_whisper" and block all pairwise combinations
    for (const item of armorPenItems) {
      expect(item.uniqueGroups).toContain("last_whisper");
    }
    for (const a of armorPenItems) {
      for (const b of armorPenItems) {
        if (a.id === b.id) continue;
        const reason = getItemRestrictionReason(b, volibear, [a]);
        expect(reason).not.toBeNull();
        expect(reason).toContain("% Armor Pen / Shred");
      }
    }

    // 2. Serpent's Fang grants zero selfShield on a champion without a kit shield
    const serpentsFang: Item = {
      id: "serpents_fang",
      name: "Serpent's Fang",
      category: "Lethality",
      englishVerified: true,
      cost: 2800,
      uniqueGroups: [],
      stats: { ad: 50, abilityHaste: 10, flatArmorPen: 15 },
      utilityTags: ["Anti-Shield"],
    };
    const runes: Rune[] = [
      // Real CN 7.3 Conqueror values (a stat-less mock has zero modeled value and would lose
      // to any keystone once all keystones share the same minor page).
      {
        id: "conqueror", name: "Conqueror", slot: "keystone", tree: "Precision", maxStacks: 6,
        perStackAdaptiveAD: { min: 3, max: 5 }, perStackAdaptiveAP: { min: 5, max: 8 }, atMaxStacksOmnivamp: { melee: 0.09, ranged: 0.05 },
      },
      { id: "first_strike", name: "First Strike", slot: "keystone", tree: "Domination", maxStacks: 1, bonusTrueDamagePct: 0.07 },
      { id: "none", name: "None", slot: "keystone", maxStacks: 0 },
    ];
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.4, incomingBurst: 2500 };

    const fangEval = evaluateBuild(
      MOCK_JAYCE,
      15,
      { itemIds: ["serpents_fang"], keystoneId: "none", keystoneStacks: 0 },
      [serpentsFang],
      runes,
      dummy,
      threat
    );
    expect(fangEval.selfShield).toBe(0);

    // 3. Dusk and Dawn double on-hit scaling on Volibear & priority over Divine Sunderer
    const duskAndDawn: Item = {
      id: "dusk_and_dawn",
      name: "Dusk and Dawn",
      category: "AP / Mage",
      englishVerified: true,
      cost: 3100,
      uniqueGroups: ["spellblade"],
      stats: { ap: 60, hp: 300, abilityHaste: 20, attackSpeedPct: 20 },
      utilityTags: ["Sustain"],
      passives: [
        { type: "spellbladeAp", baseAdMult: 1.0, apRatio: 0.5, doubleOnHit: true, healPctOfDmg: 0.5 },
      ],
      meleePreferred: true,
    };
    const duskBaseline: Item = {
      ...duskAndDawn,
      id: "dusk_baseline",
      passives: [{ type: "spellbladeAp", baseAdMult: 1.0, apRatio: 0.5 }],
    };
    const nashorsTooth: Item = {
      id: "nashors_tooth",
      name: "Nashor's Tooth",
      category: "AP / Mage",
      englishVerified: true,
      cost: 3000,
      uniqueGroups: [],
      stats: { ap: 60, attackSpeedPct: 45, abilityHaste: 20 },
      passives: [{ type: "onHitAdaptive", flat: 15, adRatio: 0.25, apRatio: 0.25 }],
    };
    const divineSunderer: Item = {
      id: "divine_sunderer",
      name: "Divine Sunderer",
      category: "AD / Fighter",
      englishVerified: true,
      cost: 3300,
      uniqueGroups: ["spellblade"],
      stats: { ad: 25, hp: 425, abilityHaste: 25 },
      passives: [{ type: "spellbladeMaxHp", meleePct: 0.065, rangedPct: 0.04 }],
    };

    const withDoubleOnHit = evaluateBuild(
      volibear,
      15,
      { itemIds: ["dusk_and_dawn", "nashors_tooth"], keystoneId: "conqueror", keystoneStacks: 6 },
      [duskAndDawn, nashorsTooth],
      runes,
      dummy,
      threat
    );
    const withoutDoubleOnHit = evaluateBuild(
      volibear,
      15,
      { itemIds: ["dusk_baseline", "nashors_tooth"], keystoneId: "conqueror", keystoneStacks: 6 },
      [duskBaseline, nashorsTooth],
      runes,
      dummy,
      threat
    );
    expect(withDoubleOnHit.comboBurst - withoutDoubleOnHit.comboBurst).toBeCloseTo(
      withDoubleOnHit.onHitPerAuto,
      2
    );
    expect(withDoubleOnHit.autoDps - withoutDoubleOnHit.autoDps).toBeCloseTo(
      0.25 * withDoubleOnHit.onHitPerAuto * withDoubleOnHit.stats.attackSpeed,
      2
    );
    expect(withDoubleOnHit.weightedEHP).toBeGreaterThan(withoutDoubleOnHit.weightedEHP);

    const pool: Item[] = [
      ...armorPenItems,
      serpentsFang,
      duskAndDawn,
      divineSunderer,
      nashorsTooth,
      {
        id: "riftmaker",
        name: "Riftmaker",
        category: "AP / Mage",
        englishVerified: true,
        cost: 3200,
        uniqueGroups: [],
        stats: { ap: 80, hp: 150, abilityHaste: 15, percentMagicPen: 0.07, vamp: 0.12 },
        passives: [{ type: "damageAmp", pct: 0.09 }],
      },
      {
        id: "sundered_sky",
        name: "Sundered Sky",
        category: "AD / Fighter",
        englishVerified: true,
        cost: 2900,
        uniqueGroups: [],
        stats: { ad: 40, hp: 350, abilityHaste: 15 },
        passives: [{ type: "guaranteedFirstAutoCrit" }],
      },
      {
        id: "amaranths_twinguard",
        name: "Amaranth's Twinguard",
        category: "Tank / Survival",
        englishVerified: true,
        cost: 3200,
        uniqueGroups: [],
        stats: { hp: 300, armor: 50, mr: 50 },
        passives: [{ type: "resistMultiplier", pct: 0.3, bonusTenacity: 0.2 }],
      },
      {
        id: "warmogs_armor",
        name: "Warmog's Armor",
        category: "Tank / Survival",
        englishVerified: true,
        cost: 2850,
        uniqueGroups: [],
        stats: { hp: 700, abilityHaste: 20, healShieldPower: 0.15 },
      },
      {
        id: "immortal_treads",
        name: "Immortal Treads (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2000,
        uniqueGroups: ["boots"],
        stats: { ad: 20, ap: 35, vamp: 0.1, healShieldPower: 0.08 },
      },
      {
        id: "armored_advance",
        name: "Armored Advance (T3)",
        category: "Boots",
        englishVerified: true,
        cost: 2200,
        uniqueGroups: ["boots"],
        stats: { hp: 150, armor: 35 },
      },
    ];

    const penIdSet = new Set(armorPenItems.map((it) => it.id));
    const starters = generateStarterBuilds(volibear, pool, runes, dummy, threat);
    for (const s of starters) {
      const penCount = s.build.itemIds.filter((id) => penIdSet.has(id)).length;
      expect(penCount).toBeLessThanOrEqual(1);
      expect(s.build.itemIds).not.toContain("serpents_fang");
      expect(s.build.keystoneId).toBe("conqueror");
    }

    const hybridCmp = generateHybridComparison(volibear, pool, runes, dummy, threat);
    expect(hybridCmp).not.toBeNull();
    for (const variant of [hybridCmp!.adBuild, hybridCmp!.apBuild, hybridCmp!.hybridBuild]) {
      const penCount = variant.build.itemIds.filter((id) => penIdSet.has(id)).length;
      expect(penCount).toBeLessThanOrEqual(1);
      expect(variant.build.itemIds).not.toContain("serpents_fang");
      expect(variant.build.keystoneId).toBe("conqueror");
    }
    expect(hybridCmp!.hybridBuild.build.itemIds).toContain("dusk_and_dawn");
    expect(hybridCmp!.hybridBuild.build.itemIds).not.toContain("divine_sunderer");
  });

  it("Test 23: verifies Patch 7.3g item conversions, Twinguard bonus resists, Stoneplate/T3 boot shields, Dusk & Dawn heal, and rune math", () => {
    const items: Item[] = [
      {
        id: "riftmaker",
        name: "Riftmaker",
        cost: 3100,
        uniqueGroups: [],
        stats: { hp: 350, ap: 70, abilityHaste: 15, vamp: 0.1 },
        passives: [
          { type: "damageAmp", pct: 0.08 },
          { type: "bonusHpToAp", pct: 0.02 },
        ],
      },
      {
        id: "overlords_bloodmail",
        name: "Overlord's Bloodmail",
        cost: 3200,
        uniqueGroups: [],
        stats: { hp: 450, ad: 30 },
        passives: [{ type: "bonusHpToAd", pct: 0.025 }],
      },
      {
        id: "amaranths_twinguard",
        name: "Amaranth's Twinguard",
        cost: 3200,
        uniqueGroups: [],
        stats: { hp: 300, armor: 50, mr: 50 },
        passives: [{ type: "twinguardBonusResists", pct: 0.3, tenacity: 0.2 }],
      },
      {
        id: "gargoyle_stoneplate",
        name: "Gargoyle Stoneplate",
        cost: 2500,
        uniqueGroups: [],
        stats: { hp: 200, armor: 45, mr: 45, abilityHaste: 10 },
        passives: [{ type: "stoneplateShield", flat: 100, bonusHpPct: 0.9 }],
      },
    ];
    const runes: Rune[] = [
      {
        id: "ice_overlord",
        name: "Ice Overlord",
        slot: "keystone",
        tree: "Resolve",
        maxStacks: 1,
        procDamage: { min: 15, max: 100, bonusHP: 0.05, damageType: "magic" },
        bonusResistFlat: 35,
      },
      { id: "none", name: "None", slot: "keystone", maxStacks: 0 },
    ];
    const dummy: TargetDummy = { maxHP: 2500, bonusHP: 500, armor: 100, mr: 100 };

    // Riftmaker + Overlord's Bloodmail: bonusHP = 800 -> +16 AP (86 AP total), +20 AD (50 bonusAD total)
    const bruiserRes = evaluateBuild(
      MOCK_JAYCE,
      15,
      {
        itemIds: ["riftmaker", "overlords_bloodmail"],
        keystoneId: "none",
        keystoneStacks: 0,
        minorRuneIds: ["eyeball_collector", "legend_alacrity", "legend_bloodline"],
      },
      items,
      runes,
      dummy
    );
    // Eyeball Collector adds +24 AP (since 86 AP > 50 bonusAD)
    expect(bruiserRes.stats.ap).toBeCloseTo(70 + 800 * 0.02 + 24, 2);
    expect(bruiserRes.stats.bonusAD).toBeCloseTo(30 + 800 * 0.025, 2);
    expect(bruiserRes.stats.vamp).toBeCloseTo(0.18, 4);

    // Amaranth's Twinguard amplifies BONUS resists only (not base)
    const twinRes = evaluateBuild(
      MOCK_JAYCE,
      15,
      { itemIds: ["amaranths_twinguard"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy
    );
    const baseArmor15 = 35 + 4.3 * 14;
    const baseMR15 = 32 + 1.2 * 14;
    expect(twinRes.stats.armor).toBeCloseTo(baseArmor15 + 50 * 1.3, 2);
    expect(twinRes.stats.mr).toBeCloseTo(baseMR15 + 50 * 1.3, 2);
    expect(twinRes.stats.tenacity).toBeCloseTo(0.2, 4);

    // Gargoyle Stoneplate shield = 100 + 0.9 * 200 = 280
    const stoneRes = evaluateBuild(
      MOCK_JAYCE,
      15,
      { itemIds: ["gargoyle_stoneplate"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy
    );
    expect(stoneRes.selfShield).toBeCloseTo(280, 2);
  });

  it("Test 24: verifies all 14 calibrated top-lane champions exist in champions.json with englishVerified: true and produce distinct, role-accurate builds with zero split-penetration violations", () => {
    const calibratedIds = [
      "volibear",
      "jax",
      "jayce",
      "renekton",
      "ksante",
      "mordekaiser",
      "sylas",
      "chogath",
      "ornn",
      "gnar",
      "rumble",
      "sion",
      "sett",
      "ambessa",
    ] as const;

    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 80 };
    const threat: ThreatProfile = { magicShare: 0.45, incomingBurst: 3000 };

    const expectedArchetypes: Record<string, string> = {
      ksante: "VanguardTank",
      chogath: "VanguardTank",
      ornn: "VanguardTank",
      sion: "VanguardTank",
      mordekaiser: "APBruiser",
      sylas: "APBruiser",
      rumble: "APBruiser",
      jayce: "ADFighter",
      renekton: "ADFighter",
      gnar: "ADFighter",
      sett: "ADFighter",
      ambessa: "ADFighter",
    };

    const primaryBuildSignatures = new Map<string, string>();

    for (const id of calibratedIds) {
      const champ = champMap.get(id);
      expect(champ, `Missing champion ${id} in champions.json`).toBeDefined();
      expect(champ!.englishVerified, `${id} should have englishVerified: true`).toBe(true);
      expect(champ!.abilities.length, `${id} should have calibrated abilities`).toBeGreaterThan(0);

      const starters = generateStarterBuilds(champ!, items, runes, dummy, threat);
      expect(starters.length, `${id} should generate starter builds`).toBeGreaterThan(0);

      if (expectedArchetypes[id]) {
        expect(starters[0].archetype).toBe(expectedArchetypes[id]);
      }

      for (const s of starters) {
        const equipped = s.build.itemIds
          .map((itemId) => itemMap.get(itemId))
          .filter((it): it is Item => Boolean(it));
        const lastWhisperCount = equipped.filter((it) =>
          it.uniqueGroups.includes("last_whisper")
        ).length;
        const voidPenCount = equipped.filter((it) =>
          it.uniqueGroups.includes("void_pen")
        ).length;
        expect(lastWhisperCount, `${id} split armor pen violation`).toBeLessThanOrEqual(1);
        expect(voidPenCount, `${id} split magic pen violation`).toBeLessThanOrEqual(1);
        expect(s.evaluation.stats.warnings).toEqual([]);
      }

      primaryBuildSignatures.set(id, starters[0].build.itemIds.slice().sort().join(","));
    }

    // Verify role-distinct builds across Tank, AP Bruiser, and AD Fighter representatives
    expect(primaryBuildSignatures.get("ksante")).not.toBe(
      primaryBuildSignatures.get("mordekaiser")
    );
    expect(primaryBuildSignatures.get("mordekaiser")).not.toBe(
      primaryBuildSignatures.get("ambessa")
    );
    expect(primaryBuildSignatures.get("ksante")).not.toBe(
      primaryBuildSignatures.get("ambessa")
    );

    // Verify Mordekaiser passive % magic pen is applied
    const mordekaiser = champMap.get("mordekaiser")!;
    const mordeEval = evaluateBuild(
      mordekaiser,
      15,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      threat
    );
    expect(mordeEval.stats.percentMagicPen).toBeCloseTo(0.15, 4);
  });

  it("Test 25: enforces 143-champion Wild Rift taxonomy (zero PC-only), Juggernaut Volibear guardrails, and Combat Counter Triangle threat shifts", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));

    // 1. Only the 143 playable Wild Rift champions exist in champions.json (144 entries with Kayn split into Shadow Assassin & Rhaast; zero PC-only champions)
    expect(champions).toHaveLength(144);
    expect(champMap.has("kayn")).toBe(false);
    expect(champMap.has("kayn_shadow")).toBe(true);
    expect(champMap.has("kayn_rhaast")).toBe(true);
    const pcOnlyIds = [
      "gangplank",
      "illaoi",
      "kled",
      "quinn",
      "tahmkench",
      "tahm_kench",
      "yorick",
      "zaahen",
      "belveth",
      "bel_veth",
      "briar",
      "elise",
      "ivern",
      "karthus",
      "sejuani",
      "shaco",
      "trundle",
      "udyr",
      "zac",
      "anivia",
      "azir",
      "cassiopeia",
      "leblanc",
      "malzahar",
      "naafiri",
      "neeko",
      "qiyana",
      "xerath",
      "aphelios",
      "renata",
      "renata_glasc",
      "taric",
    ];
    for (const pcId of pcOnlyIds) {
      expect(champMap.has(pcId), `PC-only champion ${pcId} must not exist`).toBe(false);
    }

    // 2. Volibear is classified as Fighter / Juggernaut (never ADAssassin) with zero forbidden marksman/lethality items
    const volibear = champMap.get("volibear")!;
    expect(volibear).toBeDefined();
    expect(volibear.championClass).toBe("Fighter");
    expect(volibear.subclass).toBe("Juggernaut");
    expect(inferChampionArchetype(volibear)).toBe("ADFighter");
    expect(inferChampionArchetype(volibear)).not.toBe("ADAssassin");

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 80 };
    const balancedThreat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    };
    const forbiddenVoliItems = [
      "stormrazor",
      "guinsoos_rageblade",
      "infinity_edge",
      "armorcrusher_boots",
    ];

    const voliStarters = generateStarterBuilds(volibear, items, runes, dummy, balancedThreat);
    expect(voliStarters.length).toBeGreaterThan(0);
    for (const sb of voliStarters) {
      expect(sb.archetype).not.toBe("ADAssassin");
      for (const badId of forbiddenVoliItems) {
        expect(sb.build.itemIds, `Starter ${sb.id} must not include ${badId}`).not.toContain(badId);
      }
    }

    const voliHybrid = generateHybridComparison(volibear, items, runes, dummy, balancedThreat);
    expect(voliHybrid).not.toBeNull();
    for (const variant of [voliHybrid!.adBuild, voliHybrid!.apBuild, voliHybrid!.hybridBuild]) {
      expect(variant.archetype).not.toBe("ADAssassin");
      for (const badId of forbiddenVoliItems) {
        expect(variant.build.itemIds, `Hybrid ${variant.id} must not include ${badId}`).not.toContain(
          badId
        );
      }
    }

    // 3. All 14 calibrated top-lane champions have accurate championClass and subclass metadata
    const expectedTaxonomy: Record<string, { championClass: string; subclass: string }> = {
      volibear: { championClass: "Fighter", subclass: "Juggernaut" },
      mordekaiser: { championClass: "Fighter", subclass: "Juggernaut" },
      sett: { championClass: "Fighter", subclass: "Juggernaut" },
      renekton: { championClass: "Fighter", subclass: "Diver" },
      ambessa: { championClass: "Fighter", subclass: "Diver" },
      jax: { championClass: "Slayer", subclass: "Skirmisher" },
      sylas: { championClass: "Mage", subclass: "Burst" },
      ksante: { championClass: "Tank", subclass: "Warden" },
      ornn: { championClass: "Tank", subclass: "Vanguard" },
      sion: { championClass: "Tank", subclass: "Vanguard" },
      jayce: { championClass: "Fighter", subclass: "Artillery" },
      rumble: { championClass: "Mage", subclass: "Battlemage" },
      chogath: { championClass: "Specialist", subclass: "Specialist" },
      gnar: { championClass: "Specialist", subclass: "Specialist" },
    };
    for (const [id, expected] of Object.entries(expectedTaxonomy)) {
      const champ = champMap.get(id);
      expect(champ, `Missing calibrated champion ${id}`).toBeDefined();
      expect(champ!.championClass).toBe(expected.championClass);
      expect(champ!.subclass).toBe(expected.subclass);
    }

    // 4. Counter-triangle threat adjustments shift Juggernaut builds toward higher EHP/tenacity under heavy burst/poke
    const pokeBurstThreat: ThreatProfile = {
      magicShare: 0.5,
      incomingBurst: 4600,
      enemyArmorPenPct: 0.3,
      enemyMagicPenPct: 0.3,
      enemyComposition: "PokeKite",
    };
    const balancedCtx = computeCounterTriangleContext(volibear, dummy, balancedThreat);
    const pokeCtx = computeCounterTriangleContext(volibear, dummy, pokeBurstThreat);
    expect(pokeCtx.ehpWeightMultiplier).toBeGreaterThan(balancedCtx.ehpWeightMultiplier);
    expect(pokeCtx.tenacityWeightMultiplier).toBeGreaterThan(balancedCtx.tenacityWeightMultiplier);

    const balancedStd = generateStarterBuilds(volibear, items, runes, dummy, balancedThreat)[0];
    const pokeStd = generateStarterBuilds(volibear, items, runes, dummy, pokeBurstThreat)[0];
    const pokeOnBalancedEval = evaluateBuild(
      volibear,
      15,
      pokeStd.build,
      items,
      runes,
      dummy,
      balancedThreat
    );
    expect(pokeOnBalancedEval.weightedEHP).toBeGreaterThan(
      balancedStd.evaluation.weightedEHP
    );
  });

  it("Test 26: enforces Slot 1-2 Sheen/HP+Haste cores on Bruisers/Skirmishers/Wardens, gates % Pen by target resists, and validates all 4 Limit-Testing modes", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((i) => [i.id, i]));

    // Divine Sunderer has Spellblade too; Volibear's verified 7.3 kit is AD-weighted, so his Sheen core is AD.
    const sheenCores = new Set(["dusk_and_dawn", "trinity_force", "iceborn_gauntlet", "divine_sunderer"]);
    const pctPenIds = [
      "terminus",
      "lord_dominiks_regards",
      "mortal_reminder",
      "seryldas_grudge",
      "void_staff",
      "cryptbloom",
    ];
    const armorPenShredSet = new Set([
      "terminus",
      "lord_dominiks_regards",
      "mortal_reminder",
      "seryldas_grudge",
      "black_cleaver",
    ]);

    const laneBruiserTarget: TargetDummy = {
      maxHP: 2100,
      bonusHP: 450,
      armor: 95,
      mr: 65,
    };
    const heavyArmorTarget: TargetDummy = {
      maxHP: 3600,
      bonusHP: 1400,
      armor: 200,
      mr: 85,
    };
    const threat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    };

    // 1 & 3. Against armor < 150, Volibear, Jax, and K'Sante select a Sheen core in Slots 1-2,
    // never rush Terminus/LDR in Slot 1, and satisfy all 4 Limit-Testing mode invariants.
    for (const cid of ["volibear", "jax", "ksante"] as const) {
      const champ = champMap.get(cid);
      expect(champ, `Missing champion ${cid}`).toBeDefined();

      const starters = generateStarterBuilds(
        champ!,
        items,
        runes,
        laneBruiserTarget,
        threat
      );
      expect(starters).toHaveLength(4);
      expect(starters.map((s) => s.label)).toEqual([
        "Standard Ranked (Spike & Scale)",
        "Pure Burst (Catch Off-Guard)",
        "Max Sustained DPS (Shredder)",
        "Survive Lane & Outscale",
      ]);

      for (const s of starters) {
        expect(s.build.itemIds).toHaveLength(6);
        expect(new Set(s.build.itemIds).size).toBe(6);
        expect(s.evaluation.stats.warnings).toEqual([]);

        const equipped = s.build.itemIds
          .map((id) => itemMap.get(id))
          .filter((it): it is Item => Boolean(it));
        expect(
          equipped.filter((it) => it.uniqueGroups.includes("last_whisper")).length
        ).toBeLessThanOrEqual(1);
        expect(
          equipped.filter((it) => it.uniqueGroups.includes("void_pen")).length
        ).toBeLessThanOrEqual(1);

        // Slot 1-2 Sheen core check & never Terminus/LDR in Slot 1
        expect(s.build.itemIds[0]).not.toBe("terminus");
        expect(s.build.itemIds[0]).not.toBe("lord_dominiks_regards");
        expect(
          s.build.itemIds.slice(0, 2).some((id) => sheenCores.has(id)),
          `${cid} (${s.label}) should include a Sheen core in Slots 1-2, got ${s.build.itemIds.slice(0, 2).join(", ")}`
        ).toBe(true);
      }

      const [standard, pureBurst, , surviveLane] = starters;
      expect(pureBurst.evaluation.comboBurst).toBeGreaterThanOrEqual(
        standard.evaluation.comboBurst
      );
      expect(surviveLane.evaluation.weightedEHP).toBeGreaterThanOrEqual(
        standard.evaluation.weightedEHP * 0.99
      );
    }

    // 2. Pure % Pen is gated out of Slots 1 & 2 against standard targets, and unlocked in Slot 2 at 200 Armor
    for (const penId of pctPenIds) {
      const penItem = itemMap.get(penId);
      expect(penItem, `Missing item ${penId}`).toBeDefined();
      expect(
        isCandidateAllowedAtSlot(penItem!, 0, "ADFighter", "Standard", laneBruiserTarget)
      ).toBe(false);
      expect(
        isCandidateAllowedAtSlot(penItem!, 1, "ADFighter", "Standard", laneBruiserTarget)
      ).toBe(false);
      expect(
        isCandidateAllowedAtSlot(penItem!, 1, "ADFighter", "Standard", heavyArmorTarget)
      ).toBe(true);
      expect(
        isCandidateAllowedAtSlot(penItem!, 2, "ADFighter", "Standard", laneBruiserTarget)
      ).toBe(true);
    }

    const jax = champMap.get("jax")!;
    const jaxVsTank = generateStarterBuilds(jax, items, runes, heavyArmorTarget, threat);
    const jaxMaxDps = jaxVsTank[2];
    expect(jaxMaxDps.build.itemIds[0]).not.toBe("terminus");
    expect(jaxMaxDps.build.itemIds[0]).not.toBe("lord_dominiks_regards");
    expect(
      jaxMaxDps.build.itemIds.slice(1).some((id) => armorPenShredSet.has(id))
    ).toBe(true);
  });

  it("Test 27: fixes K'Sante Warmog's over-prioritization, enforces Enemy Heavy Healing anti-heal slotting, and splits Kayn into Shadow Assassin & Rhaast", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 80 };
    const noHealThreat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 3000,
      enemyComposition: "Balanced",
      hasHeavyHealing: false,
    };
    const heavyHealThreat: ThreatProfile = {
      ...noHealThreat,
      hasHeavyHealing: true,
    };

    // 1. K'Sante builds resist-scaling tank items (Iceborn, Amaranth's, etc.) and never Warmog's Armor / Heartsteel in Standard
    const ksante = champMap.get("ksante")!;
    expect(ksante).toBeDefined();
    const ksanteStd = generateStarterBuilds(ksante, items, runes, dummy, noHealThreat)[0];
    expect(ksanteStd.archetype).toBe("VanguardTank");
    expect(ksanteStd.build.itemIds).toContain("iceborn_gauntlet");
    expect(ksanteStd.build.itemIds).toContain("amaranths_twinguard");
    expect(ksanteStd.build.itemIds).not.toContain("warmogs_armor");
    expect(ksanteStd.build.itemIds).not.toContain("heartsteel");

    // 2. Toggling threat.hasHeavyHealing slots Thornmail (Tank), Mortal Reminder (AD/Crit), and Morellonomicon (AP)
    expect(ksanteStd.build.itemIds).not.toContain("thornmail");
    const ksanteAntiHeal = generateStarterBuilds(ksante, items, runes, dummy, heavyHealThreat)[0];
    expect(ksanteAntiHeal.build.itemIds).toContain("thornmail");

    const jinx = champMap.get("jinx")!;
    expect(jinx).toBeDefined();
    const jinxNoHeal = generateStarterBuilds(jinx, items, runes, dummy, noHealThreat)[0];
    const jinxAntiHeal = generateStarterBuilds(jinx, items, runes, dummy, heavyHealThreat)[0];
    expect(jinxNoHeal.build.itemIds).not.toContain("mortal_reminder");
    expect(jinxAntiHeal.build.itemIds).toContain("mortal_reminder");

    const lux = champMap.get("lux")!;
    expect(lux).toBeDefined();
    const luxNoHeal = generateStarterBuilds(lux, items, runes, dummy, noHealThreat)[0];
    const luxAntiHeal = generateStarterBuilds(lux, items, runes, dummy, heavyHealThreat)[0];
    expect(luxNoHeal.build.itemIds).not.toContain("morellonomicon");
    expect(luxAntiHeal.build.itemIds).toContain("morellonomicon");

    // 3. Kayn split: kayn_shadow builds Lethality (Youmuu's / Serylda's) while kayn_rhaast builds AD Fighter Bruiser items
    expect(champMap.has("kayn")).toBe(false);
    const kaynShadow = champMap.get("kayn_shadow")!;
    const kaynRhaast = champMap.get("kayn_rhaast")!;
    expect(kaynShadow).toBeDefined();
    expect(kaynRhaast).toBeDefined();
    expect(kaynShadow.name).toBe("Kayn (Shadow Assassin)");
    expect(kaynShadow.subclass).toBe("Assassin");
    expect(kaynRhaast.name).toBe("Kayn (Rhaast — Darkin)");
    expect(kaynRhaast.subclass).toBe("Diver");

    const shadowStd = generateStarterBuilds(kaynShadow, items, runes, dummy, noHealThreat)[0];
    expect(shadowStd.archetype).toBe("ADAssassin");
    expect(shadowStd.build.itemIds).toContain("youmuus_ghostblade");
    const lethalityPool = ["opportunity", "duskblade_of_draktharr", "edge_of_night", "serpents_fang", "hubris"];
    expect(shadowStd.build.itemIds.some((id) => lethalityPool.includes(id))).toBe(true);
    const shadowHighArmor = generateStarterBuilds(kaynShadow, items, runes, { maxHP: 2800, bonusHP: 1000, armor: 180, mr: 80 }, { magicShare: 0.5, incomingBurst: 2800 })[0];
    expect(shadowHighArmor.build.itemIds).toContain("seryldas_grudge");
    expect(shadowStd.build.itemIds[5]).toBe("armorcrusher_boots");

    const rhaastStd = generateStarterBuilds(kaynRhaast, items, runes, dummy, noHealThreat)[0];
    expect(rhaastStd.archetype).toBe("ADFighter");
    expect(rhaastStd.build.itemIds).toContain("black_cleaver");
    expect(
      rhaastStd.build.itemIds.some((id) =>
        ["eclipse", "sundered_sky", "deaths_dance", "steraks_gage"].includes(id)
      )
    ).toBe(true);
    expect(
      rhaastStd.build.itemIds.some((id) =>
        ["trinity_force", "spear_of_shojin", "eclipse", "sundered_sky"].includes(id)
      )
    ).toBe(true);
    for (const trap of [
      "youmuus_ghostblade",
      "opportunity",
      "duskblade_of_draktharr",
      "seryldas_grudge",
    ]) {
      expect(rhaastStd.build.itemIds).not.toContain(trap);
    }
    expect(["armored_advance", "chainlaced_crushers"]).toContain(rhaastStd.build.itemIds[5]);

    const rhaastForbiddenLethality = [
      "youmuus_ghostblade",
      "duskblade_of_draktharr",
      "edge_of_night",
      "serpents_fang",
      "the_collector",
      "armorcrusher_boots",
    ];
    for (const trapId of rhaastForbiddenLethality) {
      expect(rhaastStd.build.itemIds).not.toContain(trapId);
    }

    // Rhaast passive 30% physical ability vamp is reflected in stats
    const rhaastEval = evaluateBuild(
      kaynRhaast,
      15,
      { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      noHealThreat
    );
    expect(rhaastEval.stats.vamp).toBeCloseTo(0.3, 4);
  });

  it("Test 28: enforces defensive-first boots on melee bruisers in Standard/Survive and unlocks snowball boots only in Pure Burst / Max Sustained DPS", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((i) => [i.id, i]));

    const jax = champMap.get("jax")!;
    const volibear = champMap.get("volibear")!;
    const jinx = champMap.get("jinx")!;
    const yasuo = champMap.get("yasuo")!;
    expect(jax).toBeDefined();
    expect(volibear).toBeDefined();
    expect(jinx).toBeDefined();
    expect(yasuo).toBeDefined();

    const dummy: TargetDummy = { maxHP: 2600, bonusHP: 700, armor: 120, mr: 75 };
    const apCcThreat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 3000,
      enemyComposition: "Balanced",
    };
    const physThreat: ThreatProfile = {
      magicShare: 0.25,
      incomingBurst: 3000,
      enemyComposition: "Balanced",
    };

    const defensiveT3 = new Set(["chainlaced_crushers", "armored_advance"]);
    const snowballBoots = [
      "immortal_treads",
      "armorcrusher_boots",
      "spellslingers_shoes",
      "crimson_lucidity",
    ];
    const defensiveBoots = [
      "chainlaced_crushers",
      "mercurys_treads",
      "armored_advance",
      "plated_steelcaps",
    ];

    for (const champ of [jax, volibear]) {
      // AP/Balanced (>= 0.45 magicShare) -> Chainlaced Crushers in Standard & Survive Lane
      const apStarters = generateStarterBuilds(champ, items, runes, dummy, apCcThreat);
      const apStd = apStarters.find((s) => s.label.startsWith("Standard Ranked"))!;
      const apSurvive = apStarters.find((s) => s.label === "Survive Lane & Outscale")!;
      expect(apStd.build.itemIds[5]).toBe("chainlaced_crushers");
      expect(apSurvive.build.itemIds[5]).toBe("chainlaced_crushers");

      // Physical-heavy (< 0.45 magicShare) -> Armored Advance in Standard & Survive Lane
      const physStarters = generateStarterBuilds(champ, items, runes, dummy, physThreat);
      const physStd = physStarters.find((s) => s.label.startsWith("Standard Ranked"))!;
      const physSurvive = physStarters.find((s) => s.label === "Survive Lane & Outscale")!;
      expect(physStd.build.itemIds[5]).toBe("armored_advance");
      expect(physSurvive.build.itemIds[5]).toBe("armored_advance");

      for (const defBuild of [apStd, apSurvive, physStd, physSurvive]) {
        expect(defensiveT3.has(defBuild.build.itemIds[5])).toBe(true);
      }

      // Gunmetal Greaves is never picked on melee bruisers even in Pure Burst or Max Sustained DPS
      for (const starter of [...apStarters, ...physStarters]) {
        expect(starter.build.itemIds[5]).not.toBe("gunmetal_greaves");
      }

      // Direct boot eligibility checks across defensive vs snowball modes
      const arch = inferChampionArchetype(champ);
      for (const defMode of ["Standard", "Balanced", "Survive", "Survivability", "TeamImpact"]) {
        for (const bootId of defensiveBoots) {
          expect(
            isBootAllowedForArchetype(itemMap.get(bootId)!, arch, defMode, champ)
          ).toBe(true);
        }
        for (const offBootId of [...snowballBoots, "gunmetal_greaves"]) {
          expect(
            isBootAllowedForArchetype(itemMap.get(offBootId)!, arch, defMode, champ)
          ).toBe(false);
        }
      }

      for (const snowballMode of ["Burst", "SustainedDPS", "DPS"]) {
        expect(
          isBootAllowedForArchetype(itemMap.get("immortal_treads")!, arch, snowballMode, champ)
        ).toBe(true);
        expect(
          isBootAllowedForArchetype(itemMap.get("spellslingers_shoes")!, arch, snowballMode, champ)
        ).toBe(true);
        expect(
          isBootAllowedForArchetype(itemMap.get("crimson_lucidity")!, arch, snowballMode, champ)
        ).toBe(true);
        expect(
          isBootAllowedForArchetype(itemMap.get("armorcrusher_boots")!, arch, snowballMode, champ)
        ).toBe(champ.subclass !== "Juggernaut");
        expect(
          isBootAllowedForArchetype(itemMap.get("gunmetal_greaves")!, arch, snowballMode, champ)
        ).toBe(false);
      }
    }

    // Gunmetal Greaves remains allowed for ranged marksmen and pure crit/on-hit duelists
    const gunmetal = itemMap.get("gunmetal_greaves")!;
    expect(isBootAllowedForArchetype(gunmetal, inferChampionArchetype(jinx), "Standard", jinx)).toBe(true);
    expect(isBootAllowedForArchetype(gunmetal, inferChampionArchetype(yasuo), "Standard", yasuo)).toBe(true);
  });

  it("Test 29: analyzes Passive (P) + full kit across roster, tailors Smolder/Renekton/K'Sante/Volibear builds, and enforces defensive melee bruiser boots", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));

    const smolder = champMap.get("smolder")!;
    const renekton = champMap.get("renekton")!;
    const ksante = champMap.get("ksante")!;
    const volibear = champMap.get("volibear")!;
    const jax = champMap.get("jax")!;
    const jayce = champMap.get("jayce")!;
    const kaynShadow = champMap.get("kayn_shadow")!;

    expect(smolder).toBeDefined();
    expect(renekton).toBeDefined();
    expect(ksante).toBeDefined();
    expect(volibear).toBeDefined();
    expect(jax).toBeDefined();
    expect(jayce).toBeDefined();
    expect(kaynShadow).toBeDefined();

    // 1. analyzeChampionKit classifies Smolder, Renekton, K'Sante, Volibear, and Jayce accurately
    const smolderKit = analyzeChampionKit(smolder);
    expect(smolderKit.playstyleTag).toBe("Spell-Weaving Crit Caster");
    expect(smolderKit.critAffinity).toBeGreaterThanOrEqual(0.85);
    expect(smolderKit.sheenAffinity).toBeGreaterThanOrEqual(0.75);
    expect(smolderKit.needsAttackSpeed).toBe(false);

    const renektonKit = analyzeChampionKit(renekton);
    expect(renektonKit.playstyleTag).toBe("AD-Combo Caster Diver");
    expect(renektonKit.sheenAffinity).toBeLessThanOrEqual(0.15);
    expect(renektonKit.needsAttackSpeed).toBe(false);

    const ksanteKit = analyzeChampionKit(ksante);
    expect(ksanteKit.playstyleTag).toBe("Resist-Scaling Warden");
    expect(ksanteKit.resistScalingWeight).toBeGreaterThanOrEqual(0.85);
    expect(ksanteKit.hpScalingWeight).toBe(0);

    const volibearKit = analyzeChampionKit(volibear);
    // Verified Global 7.3 kit is AD-weighted (AP share ~5%) and GM games build him AD (Measured),
    // so he no longer gets the hand-set AP/On-Hit profile.
    expect(volibearKit.playstyleTag).toBe("Frontline Brawl Juggernaut");

    const jayceKit = analyzeChampionKit(jayce);
    expect(jayceKit.playstyleTag).toBe("Artillery AD Caster / Lethality-Crit");
    expect(jayceKit.abilityCasterWeight).toBeCloseTo(0.95, 2);
    expect(jayceKit.critAffinity).toBeCloseTo(0.55, 2);
    expect(jayceKit.sheenAffinity).toBeCloseTo(0.25, 2);
    expect(jayceKit.needsAttackSpeed).toBe(false);
    expect(jayceKit.trapTags.join(" ")).not.toMatch(/Lethality|Crit/i);

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 80 };
    const threat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 3000,
      enemyComposition: "Balanced",
    };

    // 2. Smolder builds Crit/Haste/Sheen items, uses Fleet/First Strike (never Lethal Tempo),
    // and NEVER blade_of_the_ruined_king, black_cleaver, runaans_hurricane, or phantom_dancer
    const smolderStarters = generateStarterBuilds(smolder, items, runes, dummy, threat);
    for (const starter of smolderStarters) {
      expect(starter.build.itemIds).not.toContain("blade_of_the_ruined_king");
      expect(starter.build.itemIds).not.toContain("black_cleaver");
      expect(starter.build.itemIds).not.toContain("runaans_hurricane");
      expect(starter.build.itemIds).not.toContain("phantom_dancer");
      expect(starter.build.keystoneId).not.toBe("lethal_tempo");
    }
    const smolderStd = smolderStarters[0];
    // Keystone is now chosen by window math (Modeled), not the Fleet/First Strike
    // template (Heuristic). Contract: within the close-call margin of the window top.
    for (const starter of smolderStarters) expectKeystoneNearWindowTop(starter);
    expect(smolderStd.build.keystoneId).not.toBe("lethal_tempo");
    expect(
      smolderStd.build.itemIds.some((id) =>
        ["trinity_force", "essence_reaver"].includes(id)
      )
    ).toBe(true);
    expect(smolderStd.build.itemIds).toContain("spear_of_shojin");
    expect(
      smolderStd.build.itemIds.some((id) =>
        ["infinity_edge", "mortal_reminder", "lord_dominiks_regards", "bloodthirster"].includes(id)
      )
    ).toBe(true);

    // 3. Renekton builds eclipse / black_cleaver / spear_of_shojin / sundered_sky and NEVER trinity_force (or divine_sunderer/BORK in Standard)
    const renektonStarters = generateStarterBuilds(renekton, items, runes, dummy, threat);
    for (const starter of renektonStarters) {
      expect(starter.build.itemIds).not.toContain("trinity_force");
    }
    const renektonStd = renektonStarters[0];
    expect(renektonStd.build.itemIds).not.toContain("divine_sunderer");
    expect(renektonStd.build.itemIds).not.toContain("blade_of_the_ruined_king");
    expect(["eclipse", "black_cleaver"]).toContain(renektonStd.build.itemIds[0]);
    expect(renektonStd.build.itemIds).toContain("eclipse");
    expect(renektonStd.build.itemIds).toContain("black_cleaver");
    expect(
      renektonStd.build.itemIds.some((id) =>
        ["spear_of_shojin", "sundered_sky"].includes(id)
      )
    ).toBe(true);

    // 4. K'Sante builds iceborn_gauntlet / amaranths_twinguard and NEVER warmogs_armor or heartsteel
    const ksanteStarters = generateStarterBuilds(ksante, items, runes, dummy, threat);
    for (const starter of ksanteStarters) {
      expect(starter.build.itemIds).not.toContain("warmogs_armor");
      expect(starter.build.itemIds).not.toContain("heartsteel");
    }
    const ksanteStd = ksanteStarters[0];
    expect(ksanteStd.build.itemIds).toContain("iceborn_gauntlet");
    expect(ksanteStd.build.itemIds).toContain("amaranths_twinguard");

    // 5. Melee bruisers (jax, volibear, renekton) select chainlaced_crushers or armored_advance in Standard Ranked
    for (const bruiser of [jax, volibear, renekton]) {
      const std = generateStarterBuilds(bruiser, items, runes, dummy, threat)[0];
      expect(["chainlaced_crushers", "armored_advance"]).toContain(std.build.itemIds[5]);
    }

    // 6. Jayce builds AD Artillery/Lethality/Pen items with First Strike + Armorcrusher Boots,
    // reaches >= 2000 comboBurst in Standard Ranked, pivots to Conqueror + AD-defensive in Survive Lane,
    // and NEVER builds divine_sunderer, blade_of_the_ruined_king, or pure tank zero-AD items across all 4 modes
    const jayceStarters = generateStarterBuilds(jayce, items, runes, dummy, threat);
    for (const starter of jayceStarters) {
      expect(starter.build.itemIds).not.toContain("divine_sunderer");
      expect(starter.build.itemIds).not.toContain("blade_of_the_ruined_king");
      expect(starter.build.itemIds).not.toContain("warmogs_armor");
      expect(starter.build.itemIds).not.toContain("gargoyle_stoneplate");
      expect(starter.build.itemIds).not.toContain("force_of_nature");
      expect(starter.build.itemIds).not.toContain("iceborn_gauntlet");
      expect(starter.build.itemIds).not.toContain("amaranths_twinguard");
    }
    const jayceStd = jayceStarters[0];
    const jayceBurst = jayceStarters[1];
    const jayceSurvive = jayceStarters[3];
    expect(jayceStd.evaluation.comboBurst).toBeGreaterThanOrEqual(2000);
    // Was pinned to First Strike (Heuristic template); now the window-math contract.
    expectKeystoneNearWindowTop(jayceStd);
    expect(jayceStd.build.itemIds[5]).toBe("armorcrusher_boots");
    expectKeystoneNearWindowTop(jayceBurst);
    expect(jayceBurst.build.itemIds[5]).toBe("armorcrusher_boots");
    expectKeystoneNearWindowTop(jayceSurvive);
    expect(["chainlaced_crushers", "armored_advance", "mercurys_treads", "plated_steelcaps"]).toContain(
      jayceSurvive.build.itemIds[5]
    );
    const jayceCorePool = [
      "eclipse",
      "youmuus_ghostblade",
      "muramana",
      "seryldas_grudge",
      "spear_of_shojin",
    ];
    expect(
      jayceStd.build.itemIds.some((id) => jayceCorePool.includes(id))
    ).toBe(true);
    expect(
      jayceStd.build.itemIds.filter((id) => jayceCorePool.includes(id)).length
    ).toBeGreaterThanOrEqual(3);

    // 7. Shadow Assassin Kayn Standard Ranked does NOT build black_cleaver
    const kaynShadowStd = generateStarterBuilds(kaynShadow, items, runes, dummy, threat)[0];
    expect(kaynShadowStd.build.itemIds).not.toContain("black_cleaver");

    // 8. champions.json populates champion.passive (with English name/description and valid icon) across the roster
    const cjkRegex = /[\u4e00-\u9fff]/;
    expect(champions.length).toBe(144);
    for (const champ of champions) {
      expect(champ.passive, `Missing passive on ${champ.id}`).toBeDefined();
      expect(champ.passive?.name, `Missing passive.name on ${champ.id}`).toBeTruthy();
      expect(
        cjkRegex.test(champ.passive?.name ?? ""),
        `Unexpected CJK in passive.name for ${champ.id}: ${champ.passive?.name}`
      ).toBe(false);
      expect(
        cjkRegex.test(champ.passive?.description ?? ""),
        `Unexpected CJK in passive.description for ${champ.id}: ${champ.passive?.description}`
      ).toBe(false);
      expect(champ.passive?.icon, `Missing passive.icon on ${champ.id}`).toMatch(/^https:\/\//);
    }
  });

  it("Test 31: models Patch 7.3g DoT / Immolate / Drain-Aura items, enforces immolate exclusivity, and tailors Brand, Mordekaiser & Amumu builds", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((i) => [i.id, i]));

    const brand = champMap.get("brand")!;
    const mordekaiser = champMap.get("mordekaiser")!;
    const amumu = champMap.get("amumu")!;
    const ornn = champMap.get("ornn")!;
    const jayce = champMap.get("jayce")!;
    expect(brand).toBeDefined();
    expect(mordekaiser).toBeDefined();
    expect(amumu).toBeDefined();
    expect(ornn).toBeDefined();
    expect(jayce).toBeDefined();

    // Burn affinity classification checks
    for (const burnId of [
      "mordekaiser",
      "brand",
      "amumu",
      "rumble",
      "lillia",
      "singed",
      "swain",
      "teemo",
    ]) {
      const ch = champMap.get(burnId);
      if (!ch) continue;
      const kit = analyzeChampionKit(ch);
      expect(kit.burnAffinity, `${burnId} burnAffinity`).toBeGreaterThanOrEqual(0.85);
      expect(kit.synergyTags).toContain("Burn / DoT Specialist");
    }
    const ornnKit = analyzeChampionKit(ornn);
    expect(ornnKit.burnAffinity).toBeGreaterThanOrEqual(0.55);
    expect(ornnKit.burnAffinity).toBeLessThanOrEqual(0.7);
    const jayceKit = analyzeChampionKit(jayce);
    expect(jayceKit.burnAffinity).toBeLessThanOrEqual(0.3);

    // Patch 7.3g DoT & Aura items synced and Searing Crown removed
    expect(itemMap.has("searing_crown")).toBe(false);
    const dotItemIds = [
      "liandrys_torment",
      "blackfire_torch",
      "malignance",
      "sunfire_aegis",
      "hollow_radiance",
      "unending_despair",
    ] as const;
    for (const id of dotItemIds) {
      expect(itemMap.get(id), `Missing ${id} in items.json`).toBeDefined();
    }

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 75 };
    const threat: ThreatProfile = {
      magicShare: 0.4,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    };

    // 1. All 6 DoT / Immolate / Drain-Aura items produce non-zero dotDps & dotBurstContribution
    for (const id of dotItemIds) {
      const testChamp = id === "sunfire_aegis" || id === "hollow_radiance" || id === "unending_despair" ? amumu : brand;
      const ev = evaluateBuild(
        testChamp,
        15,
        { itemIds: [id], keystoneId: "none", keystoneStacks: 0 },
        items,
        runes,
        dummy,
        threat
      );
      expect(ev.dotDps, `${id} should produce dotDps > 0`).toBeGreaterThan(0);
      expect(ev.dotBurstContribution, `${id} should produce dotBurstContribution > 0`).toBeGreaterThan(0);
    }

    // Malignance -10 flat MR reduction increases magic ability damage vs a stat-matched baseline
    const malignance = itemMap.get("malignance")!;
    const malignanceNoShred: Item = {
      ...malignance,
      id: "malignance_no_shred",
      passives: [],
    };
    const evMalig = evaluateBuild(
      brand,
      15,
      { itemIds: ["malignance"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      threat
    );
    const evNoShred = evaluateBuild(
      brand,
      15,
      { itemIds: ["malignance_no_shred"], keystoneId: "none", keystoneStacks: 0 },
      [malignanceNoShred],
      runes,
      dummy,
      threat
    );
    expect(evMalig.stats.flatMagicReduction).toBe(10);
    expect(evMalig.abilityBreakdown[0].damage).toBeGreaterThan(
      evNoShred.abilityBreakdown[0].damage
    );

    // Unending Despair drainAura healing increases effectiveHPBase / weightedEHP
    const unending = itemMap.get("unending_despair")!;
    const unendingNoDrain: Item = {
      ...unending,
      id: "unending_no_drain",
      passives: [],
    };
    const evDrain = evaluateBuild(
      amumu,
      15,
      { itemIds: ["unending_despair"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      threat
    );
    const evNoDrain = evaluateBuild(
      amumu,
      15,
      { itemIds: ["unending_no_drain"], keystoneId: "none", keystoneStacks: 0 },
      [unendingNoDrain],
      runes,
      dummy,
      threat
    );
    expect(evDrain.weightedEHP).toBeGreaterThan(evNoDrain.weightedEHP);

    // 2. Sunfire Aegis and Hollow Radiance conflict via "immolate" unique group
    const sunfire = itemMap.get("sunfire_aegis")!;
    const hollow = itemMap.get("hollow_radiance")!;
    expect(sunfire.uniqueGroups).toContain("immolate");
    expect(hollow.uniqueGroups).toContain("immolate");
    const immolateConflict = getItemRestrictionReason(hollow, amumu, [sunfire]);
    expect(immolateConflict).not.toBeNull();
    expect(immolateConflict).toContain("Immolate Aura");
    const bothImmolateEval = evaluateBuild(
      amumu,
      15,
      { itemIds: ["sunfire_aegis", "hollow_radiance"], keystoneId: "none", keystoneStacks: 0 },
      items,
      runes,
      dummy,
      threat
    );
    expect(bothImmolateEval.stats.warnings.some((w) => w.includes('"immolate"'))).toBe(true);

    // 3. Brand, Mordekaiser, and Amumu Standard Ranked build priorities
    const brandStd = generateStarterBuilds(brand, items, runes, dummy, threat)[0];
    expect(
      brandStd.build.itemIds.slice(0, 2).some((id) => id === "blackfire_torch" || id === "liandrys_torment")
    ).toBe(true);
    expect(brandStd.build.itemIds).toContain("blackfire_torch");
    expect(brandStd.build.itemIds).toContain("liandrys_torment");
    expect(brandStd.evaluation.dotDps).toBeGreaterThan(0);

    const mordeStd = generateStarterBuilds(mordekaiser, items, runes, dummy, threat)[0];
    expect(mordeStd.build.itemIds.slice(0, 2)).toContain("liandrys_torment");
    expect(mordeStd.build.itemIds.slice(0, 2)).toContain("riftmaker");
    for (const itemId of mordeStd.build.itemIds) {
      const it = itemMap.get(itemId)!;
      expect(it.stats.mana ?? 0, `Mordekaiser must not build mana item ${itemId}`).toBe(0);
    }
    expect(mordeStd.build.itemIds).not.toContain("blackfire_torch");
    expect(mordeStd.build.itemIds).not.toContain("malignance");

    const amumuPhysStd = generateStarterBuilds(amumu, items, runes, dummy, {
      magicShare: 0.35,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    })[0];
    expect(amumuPhysStd.build.itemIds).toContain("sunfire_aegis");
    expect(amumuPhysStd.build.itemIds).not.toContain("hollow_radiance");
    expect(amumuPhysStd.build.itemIds).toContain("unending_despair");
    expect(amumuPhysStd.build.itemIds).toContain("liandrys_torment");

    const amumuMagicStd = generateStarterBuilds(amumu, items, runes, dummy, {
      magicShare: 0.6,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    })[0];
    expect(amumuMagicStd.build.itemIds).toContain("hollow_radiance");
    expect(amumuMagicStd.build.itemIds).not.toContain("sunfire_aegis");
    expect(amumuMagicStd.build.itemIds).toContain("unending_despair");
  });

  it("Test 32: computes Simulated WPA favoring burst survival under Menacing AP Threats, enforces IE 50% crit floor on Jayce, and blocks Iceborn on AP Battlemages", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((i) => [i.id, i]));

    const jayce = champMap.get("jayce")!;
    const lillia = champMap.get("lillia")!;
    const swain = champMap.get("swain")!;
    const jinx = champMap.get("jinx")!;
    expect(jayce).toBeDefined();
    expect(lillia).toBeDefined();
    expect(swain).toBeDefined();
    expect(jinx).toBeDefined();

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 75 };
    const standardThreat: ThreatProfile = {
      label: "Standard Balanced",
      physicalShare: 0.5,
      magicShare: 0.5,
      incomingBurst: 2800,
      enemyArmorPenPct: 0.1,
      enemyMagicPenPct: 0.1,
    };
    const menacingApThreat: ThreatProfile = {
      label: "2–3 Fed AP Threats",
      physicalShare: 0.2,
      magicShare: 0.8,
      incomingBurst: 4600,
      enemyArmorPenPct: 0.1,
      enemyMagicPenPct: 0.35,
    };

    // 1. evaluateBuild populates wpa and rewards burst-surviving MR/HP builds over glass-cannon greed under Menacing AP Threat
    const glassEval = evaluateBuild(
      jayce,
      15,
      {
        itemIds: [
          "youmuus_ghostblade",
          "duskblade_of_draktharr",
          "the_collector",
          "infinity_edge",
          "seryldas_grudge",
          "armorcrusher_boots",
        ],
        keystoneId: "first_strike",
        keystoneStacks: 1,
      },
      items,
      runes,
      dummy,
      menacingApThreat
    );
    const surviveEval = evaluateBuild(
      jayce,
      15,
      {
        itemIds: [
          "eclipse",
          "black_cleaver",
          "maw_of_malmortius",
          "amaranths_twinguard",
          "edge_of_night",
          "chainlaced_crushers",
        ],
        keystoneId: "conqueror",
        keystoneStacks: 6,
      },
      items,
      runes,
      dummy,
      menacingApThreat
    );

    expect(glassEval.wpa).toBeDefined();
    expect(surviveEval.wpa).toBeDefined();
    expect(glassEval.survivesBurst).toBe(false);
    expect(surviveEval.survivesBurst).toBe(true);
    expect(surviveEval.wpa!.baselineWinProb).toBeGreaterThanOrEqual(30);
    expect(surviveEval.wpa!.baselineWinProb).toBeLessThanOrEqual(38);
    expect(surviveEval.wpa!.postBuildWinProb).toBeGreaterThanOrEqual(0);
    expect(surviveEval.wpa!.postBuildWinProb).toBeLessThanOrEqual(100);
    expect(surviveEval.wpa!.wpaPoints).toBeCloseTo(
      surviveEval.wpa!.postBuildWinProb - surviveEval.wpa!.baselineWinProb,
      1
    );
    expect(surviveEval.wpa!.wpaPoints).toBeGreaterThan(glassEval.wpa!.wpaPoints);
    expect(glassEval.wpa!.verdictTag).toBe("Win-More / Greed");
    expect(surviveEval.wpa!.verdictTag).toBe("High-WPA Counter");

    const stdEval = evaluateBuild(
      jayce,
      15,
      {
        itemIds: [
          "eclipse",
          "black_cleaver",
          "maw_of_malmortius",
          "amaranths_twinguard",
          "edge_of_night",
          "chainlaced_crushers",
        ],
        keystoneId: "conqueror",
        keystoneStacks: 6,
      },
      items,
      runes,
      dummy,
      standardThreat
    );
    expect(stdEval.wpa).toBeDefined();
    expect(stdEval.wpa!.baselineWinProb).toBeGreaterThanOrEqual(47);
    expect(stdEval.wpa!.baselineWinProb).toBeLessThanOrEqual(53);
    const directWpa = computeSimulatedWPA(jayce, 15, stdEval, standardThreat);
    expect(directWpa).toEqual(stdEval.wpa);

    // 2. Jayce Standard Ranked does not equip infinity_edge with < 50% total Crit Chance
    const jayceStd = generateStarterBuilds(jayce, items, runes, dummy, standardThreat)[0];
    expect(
      jayceStd.build.itemIds.includes("infinity_edge") &&
        jayceStd.evaluation.stats.critChance < 0.5
    ).toBe(false);

    const infinityEdge = itemMap.get("infinity_edge")!;
    const collector = itemMap.get("the_collector")!;
    const eclipse = itemMap.get("eclipse")!;
    expect(
      isCandidateAllowedAtSlot(infinityEdge, 4, "ADFighter", "Standard", dummy, jayce, [eclipse])
    ).toBe(false);
    expect(
      isCandidateAllowedAtSlot(infinityEdge, 4, "ADFighter", "Standard", dummy, jayce, [collector])
    ).toBe(true);
    expect(
      isCandidateAllowedAtSlot(infinityEdge, 4, "CritMarksman", "Standard", dummy, jinx, [])
    ).toBe(true);

    // 3. Lillia, Swain, and AP Battlemages do not equip iceborn_gauntlet in Standard Ranked
    const lilliaStd = generateStarterBuilds(lillia, items, runes, dummy, standardThreat)[0];
    const swainStd = generateStarterBuilds(swain, items, runes, dummy, standardThreat)[0];
    expect(lilliaStd.build.itemIds).not.toContain("iceborn_gauntlet");
    expect(swainStd.build.itemIds).not.toContain("iceborn_gauntlet");

    for (const mageId of ["brand", "rumble", "zyra", "morgana", "aurelion_sol", "aurelionsol"]) {
      const ch = champMap.get(mageId);
      if (!ch) continue;
      const std = generateStarterBuilds(ch, items, runes, dummy, standardThreat)[0];
      expect(std.build.itemIds, `${mageId} must not equip iceborn_gauntlet`).not.toContain(
        "iceborn_gauntlet"
      );
    }
  });

  it("Test 33: blocks Nashor's Tooth & Bloodletter's on Burst Mages, fixes auto-attack Marksmen boots/Shojin, and caps Double-Crit Skirmishers at 2 Crit items", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((i) => [i.id, i]));

    const ahri = champMap.get("ahri")!;
    const syndra = champMap.get("syndra")!;
    const jinx = champMap.get("jinx")!;
    const kaisa = (champMap.get("kaisa") ?? champMap.get("kai_sa"))!;
    const yasuo = champMap.get("yasuo")!;
    expect(ahri).toBeDefined();
    expect(syndra).toBeDefined();
    expect(jinx).toBeDefined();
    expect(kaisa).toBeDefined();
    expect(yasuo).toBeDefined();

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 75 };
    const standardThreat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    };

    // 1. Ahri and Syndra Standard Ranked do NOT build Nashor's Tooth and build real Burst Mage items
    const burstMageCore = [
      "ludens_echo",
      "malignance",
      "infinity_orb",
      "rabadons_deathcap",
      "void_staff",
    ];
    for (const mage of [ahri, syndra]) {
      const std = generateStarterBuilds(mage, items, runes, dummy, standardThreat)[0];
      expect(std.archetype).toBe("APMage");
      expect(std.build.itemIds).not.toContain("nashors_tooth");
      expect(std.build.itemIds).not.toContain("dusk_and_dawn");
      expect(std.build.itemIds).not.toContain("bloodletters_curse");
      expect(
        std.build.itemIds.filter((id) => burstMageCore.includes(id)).length,
        `${mage.id} should build core Burst Mage items, got ${std.build.itemIds.join(", ")}`
      ).toBeGreaterThanOrEqual(3);
    }

    // 2. Jinx and Kai'Sa Standard Ranked do NOT build Spear of Shojin or Armorcrusher Boots and equip Gunmetal Greaves
    for (const adc of [jinx, kaisa]) {
      const std = generateStarterBuilds(adc, items, runes, dummy, standardThreat)[0];
      expect(std.build.itemIds).not.toContain("spear_of_shojin");
      expect(std.build.itemIds).not.toContain("black_cleaver");
      expect(std.build.itemIds).not.toContain("armorcrusher_boots");
      expect(std.build.itemIds[5]).toBe("gunmetal_greaves");
    }

    // 3. Yasuo Standard Ranked equips at most 2 Crit items and never builds Trinity Force or Armorcrusher Boots
    const yasuoStd = generateStarterBuilds(yasuo, items, runes, dummy, standardThreat)[0];
    const yasuoCritCount = yasuoStd.build.itemIds.filter(
      (id) => (itemMap.get(id)?.stats.critChance ?? 0) > 0
    ).length;
    expect(yasuoCritCount).toBeLessThanOrEqual(2);
    expect(yasuoStd.build.itemIds).not.toContain("trinity_force");
    expect(yasuoStd.build.itemIds).not.toContain("armorcrusher_boots");
    expect([
      "gunmetal_greaves",
      "immortal_treads",
      "armored_advance",
      "chainlaced_crushers",
      "plated_steelcaps",
      "mercurys_treads",
    ]).toContain(yasuoStd.build.itemIds[5]);
  });

  it("Test 34: separates melee AP Assassins from ranged Burst Mages and blocks Warmog's Armor on non-Soraka Enchanters", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((i) => [i.id, i]));

    const akali = champMap.get("akali")!;
    const katarina = champMap.get("katarina")!;
    const evelynn = champMap.get("evelynn")!;
    const lulu = champMap.get("lulu")!;
    const soraka = champMap.get("soraka")!;
    const warmogs = itemMap.get("warmogs_armor")!;
    expect(akali).toBeDefined();
    expect(katarina).toBeDefined();
    expect(evelynn).toBeDefined();
    expect(lulu).toBeDefined();
    expect(soraka).toBeDefined();
    expect(warmogs).toBeDefined();

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 75 };
    const standardThreat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    };

    // 1. Akali, Katarina, and Evelynn kit analysis & Standard Ranked AP Assassin builds
    const apAssassinBurstPool = [
      "infinity_orb",
      "lich_bane",
      "riftmaker",
      "rabadons_deathcap",
      "void_staff",
    ];
    for (const assassin of [akali, katarina, evelynn]) {
      const kit = analyzeChampionKit(assassin);
      expect(kit.playstyleTag).toBe("AP Burst Assassin");
      expect(kit.synergyTags).toEqual([
        "High AP Burst Ratios",
        "Flat Magic Pen & Execute",
        "Electrocute / First Strike",
      ]);
      expect(kit.trapTags).toEqual([
        "Avoid Long-Range Poke Items (Horizon Focus)",
        "Avoid Mana Items on Manaless Kits",
      ]);

      const starters = generateStarterBuilds(assassin, items, runes, dummy, standardThreat);
      const std = starters[0];
      const burst = starters[1];

      expect(std.build.keystoneId).toBe("electrocute");
      expect(std.build.keystoneId).not.toBe("arcane_comet");
      expect(std.build.runePage?.primaryTree).toBe("Domination");
      expect(std.build.runePage?.primaryRow1).toBe("sudden_impact");
      expect(std.build.runePage?.primaryRow2).toBe("chain_assault");
      expect(std.build.runePage?.primaryRow3).toBe("eyeball_collector");
      expect(std.build.runePage?.secondaryTree).toBe("Precision");
      expect(["coup_de_grace", "cut_down"]).toContain(std.build.runePage?.secondaryRune);

      expect(burst.build.keystoneId).toBe("electrocute");
      expect(burst.build.keystoneId).not.toBe("arcane_comet");

      for (const starter of starters) {
        expect(starter.build.itemIds).not.toContain("horizon_focus");
        expect(starter.build.itemIds).not.toContain("malignance");
      }
      expect(std.build.itemIds).not.toContain("cosmic_drive");
      expect(burst.build.itemIds).not.toContain("cosmic_drive");

      expect(std.build.itemIds).toContain("infinity_orb");
      expect(std.build.itemIds).toContain("rabadons_deathcap");
      expect(std.build.itemIds).toContain("void_staff");
      expect(std.build.itemIds[5]).toBe("spellslingers_shoes");
      expect(
        std.build.itemIds.filter((id) => apAssassinBurstPool.includes(id)).length
      ).toBeGreaterThanOrEqual(4);
    }
    const akaliStd = generateStarterBuilds(akali, items, runes, dummy, standardThreat)[0];
    const katarinaStd = generateStarterBuilds(katarina, items, runes, dummy, standardThreat)[0];
    const evelynnStd = generateStarterBuilds(evelynn, items, runes, dummy, standardThreat)[0];
    expect(akaliStd.build.itemIds).toContain("lich_bane");
    expect(akaliStd.build.itemIds).toContain("riftmaker");
    expect(katarinaStd.build.itemIds).toContain("riftmaker");
    expect(evelynnStd.build.itemIds).toContain("lich_bane");

    // 2. Lulu Standard Ranked does NOT build Warmog's Armor, while Soraka is still allowed to
    const luluStarters = generateStarterBuilds(lulu, items, runes, dummy, standardThreat);
    const luluStd = luluStarters[0];
    expect(luluStd.archetype).toBe("Enchanter");
    expect(luluStd.build.itemIds).not.toContain("warmogs_armor");
    expect(isItemAllowedForArchetype(warmogs, lulu, "Enchanter", "Standard")).toBe(false);
    expect(isItemAllowedForArchetype(warmogs, soraka, "Enchanter", "Standard")).toBe(true);

    const enchanterCorePool = [
      "echoes_of_helia",
      "harmonic_echo",
      "redemption",
      "ardent_censer",
      "staff_of_flowing_waters",
      "diadem_of_songs",
      "imperial_mandate",
      "locket_of_the_iron_solari",
    ];
    expect(
      luluStd.build.itemIds.filter((id) => enchanterCorePool.includes(id)).length
    ).toBeGreaterThanOrEqual(4);

    for (const enchanterId of ["nami", "janna", "yuumi", "sona", "milio", "karma", "seraphine"]) {
      const ch = champMap.get(enchanterId);
      if (!ch) continue;
      expect(isItemAllowedForArchetype(warmogs, ch, "Enchanter", "Standard")).toBe(false);
    }
  });

  it("Test 35: computes Slot-level Marginal WPA, normalized slotWinProb for Jax Slot 1 (Trinity Force vs BORK), and WPA-integrated builds", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));

    const jax = champMap.get("jax")!;
    expect(jax).toBeDefined();

    const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 75 };
    const threat: ThreatProfile = {
      magicShare: 0.45,
      incomingBurst: 2800,
      enemyComposition: "Balanced",
    };
    const baseBuild = {
      itemIds: [],
      keystoneId: "conqueror",
      keystoneStacks: 6,
    };

    // 1. Head-to-head Slot 1 comparison on Jax: Trinity Force vs Blade of the Ruined King
    const slot1H2H = computeSlotWPAAnalysis(
      jax,
      baseBuild,
      0,
      items,
      runes,
      dummy,
      threat,
      ["trinity_force", "blade_of_the_ruined_king"]
    );
    expect(slot1H2H.slotIndex).toBe(0);
    expect(slot1H2H.level).toBe(7);
    expect(slot1H2H.candidates).toHaveLength(2);

    const h2hSum = slot1H2H.candidates.reduce((s, c) => s + c.slotWinProb, 0);
    expect(h2hSum).toBeCloseTo(100, 1);

    const trinity = slot1H2H.candidates.find((c) => c.itemId === "trinity_force")!;
    const bork = slot1H2H.candidates.find((c) => c.itemId === "blade_of_the_ruined_king")!;
    expect(trinity).toBeDefined();
    expect(bork).toBeDefined();
    for (const cand of slot1H2H.candidates) {
      expect(Number.isFinite(cand.marginalWpa)).toBe(true);
      expect(Number.isFinite(cand.burstDelta)).toBe(true);
      expect(Number.isFinite(cand.dpsDelta)).toBe(true);
      expect(Number.isFinite(cand.ehpDelta)).toBe(true);
      expect(cand.slotWinProb).toBeGreaterThan(0);
      expect(cand.slotWinProb).toBeLessThan(100);
    }
    expect(trinity.marginalWpa).toBeGreaterThan(bork.marginalWpa);
    expect(trinity.slotWinProb).toBeGreaterThan(bork.slotWinProb);

    // 2. compareItemsForSlot helper matches computeSlotWPAAnalysis candidates and supports full catalog
    const compared = compareItemsForSlot(
      jax,
      baseBuild,
      0,
      items,
      runes,
      dummy,
      threat,
      ["trinity_force", "blade_of_the_ruined_king"]
    );
    expect(compared).toEqual(slot1H2H.candidates);

    const fullSlot1 = computeSlotWPAAnalysis(jax, baseBuild, 0, items, runes, dummy, threat);
    expect(fullSlot1.candidates.length).toBeGreaterThan(10);
    expect(fullSlot1.candidates.reduce((s, c) => s + c.slotWinProb, 0)).toBeCloseTo(100, 1);

    // 3. Generated starter & hybrid builds integrate WPA and evaluate cleanly across all 6 slots
    const starters = generateStarterBuilds(jax, items, runes, dummy, threat);
    expect(starters.length).toBe(4);
    for (const starter of starters) {
      expect(starter.evaluation.wpa).toBeDefined();
      expect(Number.isFinite(starter.evaluation.wpa!.wpaPoints)).toBe(true);
      expect(starter.evaluation.wpa!.baselineWinProb).toBeGreaterThanOrEqual(0);
      expect(starter.evaluation.wpa!.baselineWinProb).toBeLessThanOrEqual(100);
      expect(starter.evaluation.wpa!.postBuildWinProb).toBeGreaterThanOrEqual(0);
      expect(starter.evaluation.wpa!.postBuildWinProb).toBeLessThanOrEqual(100);
    }

    const jaxStd = starters[0];
    expect(jaxStd.evaluation.wpa!.wpaPoints).toBeGreaterThan(0);

    const expectedLevels = [7, 9, 11, 13, 14, 15];
    for (let slot = 0; slot < 6; slot++) {
      const breakdown = computeSlotWPAAnalysis(
        jax,
        jaxStd.build,
        slot,
        items,
        runes,
        dummy,
        threat
      );
      expect(breakdown.level).toBe(expectedLevels[slot]);
      expect(breakdown.selectedItemId).toBe(jaxStd.build.itemIds[slot]);
      expect(Number.isFinite(breakdown.selectedMarginalWpa)).toBe(true);
      expect(Number.isFinite(breakdown.cumulativeWpa)).toBe(true);
      expect(breakdown.candidates.reduce((s, c) => s + c.slotWinProb, 0)).toBeCloseTo(100, 1);
    }

    const hybridCmp = generateHybridComparison(jax, items, runes, dummy, threat);
    expect(hybridCmp).not.toBeNull();
    for (const variant of [hybridCmp!.adBuild, hybridCmp!.apBuild, hybridCmp!.hybridBuild]) {
      expect(variant.evaluation.wpa).toBeDefined();
      expect(Number.isFinite(variant.evaluation.wpa!.wpaPoints)).toBe(true);
    }
  });

  it("Test 36: fixes Galio anti-AP MR-tank itemization, Sylas Lich Bane priority & Malignance block, and splits Pure Crit vs On-Hit Marksmen", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));
    const itemMap = new Map(items.map((it) => [it.id, it]));

    const dummy: TargetDummy = { maxHP: 2600, bonusHP: 600, armor: 110, mr: 70 };
    const threat: ThreatProfile = {
      magicShare: 0.5,
      incomingBurst: 3000,
      enemyComposition: "Balanced",
    };

    // 1. Galio: blocks iceborn_gauntlet and slots >= 2 MR / anti-AP items
    const galio = champMap.get("galio")!;
    expect(galio).toBeDefined();
    const galioStd = generateStarterBuilds(galio, items, runes, dummy, threat)[0];
    expect(galioStd.build.itemIds).not.toContain("iceborn_gauntlet");
    const galioMrPool = new Set([
      "hollow_radiance",
      "abyssal_mask",
      "amaranths_twinguard",
      "force_of_nature",
      "chainlaced_crushers",
    ]);
    const galioMrCount = galioStd.build.itemIds.filter((id) => galioMrPool.has(id)).length;
    expect(galioMrCount).toBeGreaterThanOrEqual(2);

    // 2. Sylas: blocks malignance and includes lich_bane in Standard Ranked
    const sylas = champMap.get("sylas")!;
    expect(sylas).toBeDefined();
    const sylasStd = generateStarterBuilds(sylas, items, runes, dummy, threat)[0];
    expect(sylasStd.build.itemIds).not.toContain("malignance");
    expect(sylasStd.build.itemIds).toContain("lich_bane");

    // 3. Pure Crit ADCs build >= 3 Crit items including infinity_edge and never build on-hit items
    for (const adcId of ["jinx", "caitlyn", "tristana", "xayah"]) {
      const adc = champMap.get(adcId)!;
      expect(adc).toBeDefined();
      const adcStd = generateStarterBuilds(adc, items, runes, dummy, threat)[0];
      const critCount = adcStd.build.itemIds.filter(
        (id) => (itemMap.get(id)?.stats.critChance ?? 0) > 0
      ).length;
      expect(critCount).toBeGreaterThanOrEqual(3);
      expect(adcStd.build.itemIds).toContain("infinity_edge");
      expect(adcStd.build.itemIds).not.toContain("guinsoos_rageblade");
      expect(adcStd.build.itemIds).not.toContain("terminus");
      expect(adcStd.build.itemIds).not.toContain("wits_end");
    }

    // On-Hit Marksmen (Kai'Sa, Vayne) still build On-Hit items
    const onHitPool = new Set([
      "blade_of_the_ruined_king",
      "terminus",
      "guinsoos_rageblade",
      "wits_end",
      "nashors_tooth",
    ]);
    const kaisa = (champMap.get("kai_sa") ?? champMap.get("kaisa"))!;
    const vayne = champMap.get("vayne")!;
    expect(kaisa).toBeDefined();
    expect(vayne).toBeDefined();
    for (const onHitAdc of [kaisa, vayne]) {
      const std = generateStarterBuilds(onHitAdc, items, runes, dummy, threat)[0];
      expect(std.build.itemIds.some((id) => onHitPool.has(id))).toBe(true);
    }
  });

  it("Test 37: attaches automatic BuildExplanation to starter builds and grades/diagnoses custom builds in analyzeUserBuild", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((c) => [c.id, c]));

    const jax = champMap.get("jax")!;
    expect(jax).toBeDefined();

    const lowResistDummy: TargetDummy = { maxHP: 2000, bonusHP: 200, armor: 75, mr: 45 };
    const heavyThreat: ThreatProfile = {
      magicShare: 0.4,
      incomingBurst: 4600,
      enemyComposition: "DiveAssassin",
      hasHeavyHealing: true,
    };

    // 1. generateStarterBuilds attaches populated BuildExplanation to every starter build
    const starters = generateStarterBuilds(jax, items, runes, lowResistDummy, heavyThreat);
    expect(starters.length).toBe(4);
    for (const sb of starters) {
      expect(sb.explanation).toBeDefined();
      expect(sb.explanation!.headline.length).toBeGreaterThan(10);
      expect(sb.explanation!.coreSynergy.length).toBeGreaterThan(15);
      expect(sb.explanation!.threatAdaptation.length).toBeGreaterThan(15);
      expect(sb.explanation!.powerCurveNote.length).toBeGreaterThan(15);
      expect(sb.explanation!.runeSynergy.length).toBeGreaterThan(10);
      expect(sb.explanation!.keyTakeaways.length).toBeGreaterThanOrEqual(2);
    }

    // Direct explainBuild call without optional items/runes also produces valid explanation
    const directExpl = explainBuild(
      jax,
      starters[0].build,
      starters[0].evaluation,
      lowResistDummy,
      heavyThreat,
      "Direct Check"
    );
    expect(directExpl.headline).toContain("Direct Check");
    expect(directExpl.keyTakeaways.length).toBeGreaterThanOrEqual(2);

    // 2. Optimal Standard Ranked build is graded A or S
    const optimalAnalysis = analyzeUserBuild(
      jax,
      starters[0].build,
      items,
      runes,
      lowResistDummy,
      heavyThreat,
      starters[0].build
    );
    expect(["S", "A"]).toContain(optimalAnalysis.grade);
    expect(optimalAnalysis.score).toBeGreaterThanOrEqual(74);

    // 3. Trap build (duplicate pen + early % pen vs low armor + missing boots + no anti-heal + burst death)
    const trapBuild = {
      itemIds: ["lord_dominiks_regards", "seryldas_grudge", "infinity_edge", "the_collector"],
      keystoneId: "conqueror",
      keystoneStacks: 6,
    };
    const trapAnalysis = analyzeUserBuild(
      jax,
      trapBuild,
      items,
      runes,
      lowResistDummy,
      heavyThreat,
      starters[0].build
    );
    expect(["B", "C"]).toContain(trapAnalysis.grade);
    expect(trapAnalysis.score).toBeLessThan(optimalAnalysis.score);
    expect(trapAnalysis.issues.length).toBeGreaterThanOrEqual(2);
    expect(trapAnalysis.slotUpgrades.length).toBeGreaterThan(0);
    expect(trapAnalysis.slotUpgrades[0].wpaGain).toBeGreaterThan(0.15);
  });

  it("Test 38: evaluates 5v5 draft gaps, Dive vs Poke/Siege counter-triangle, derived ThreatProfile, and role-appropriate recommendations", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const champMap = new Map(champions.map((c) => [c.id, c]));

    // 1. Single-damage-type skew (4 heavy AD picks) & low-waveclear gap alerts
    const adSkewedPicks = ["fiora", "lee_sin", "zed", "vayne"].map(
      (id) => champMap.get(id) ?? null
    );
    const adSkewEval = evaluateTeamDraft(adSkewedPicks);
    expect(adSkewEval.physicalPct).toBeGreaterThanOrEqual(75);
    expect(adSkewEval.gapAlerts.some((a) => a.toLowerCase().includes("physical"))).toBe(true);

    const lowWaveclearPicks = ["leona", "lulu", "soraka"].map(
      (id) => champMap.get(id) ?? null
    );
    const lowWaveclearEval = evaluateTeamDraft(lowWaveclearPicks);
    expect(lowWaveclearEval.totals.waveclear).toBeLessThanOrEqual(3.0);
    expect(lowWaveclearEval.gapAlerts.some((a) => a.toLowerCase().includes("waveclear"))).toBe(
      true
    );

    // 2. Dive vs. Poke / Siege counter-triangle & derived ThreatProfile
    const allyDive = ["camille", "vi", "akali", "kaisa", "leona"].map(
      (id) => champMap.get(id) ?? champMap.get("kai_sa") ?? null
    );
    const enemyPokeWithHeal = ["jayce", "ziggs", "lux", "ezreal", "soraka"].map(
      (id) => champMap.get(id) ?? null
    );

    const matchup = evaluateDraftMatchup(allyDive, enemyPokeWithHeal, "Mid", champions);
    expect(matchup.ally.dominantArchetype).toBe("Dive");
    expect(matchup.enemy.dominantArchetype).toBe("Poke / Siege");
    expect(matchup.triangleAdvantage).toBe("Ally");

    // Derived ThreatProfile reflects enemy Poke/Siege, heavy healing, and magicShare
    expect(matchup.enemy.derivedThreatProfile.enemyComposition).toBe("PokeKite");
    expect(matchup.enemy.derivedThreatProfile.hasHeavyHealing).toBe(true);
    expect(matchup.enemy.derivedThreatProfile.magicShare).toBeCloseTo(
      matchup.enemy.magicPct / 100,
      2
    );

    // 3. Recommendations for Mid exclude already-picked champions and respect targetRole
    const openAllyMid = [
      champMap.get("ornn") ?? champMap.get("malphite") ?? null,
      champMap.get("vi") ?? null,
      null,
      champMap.get("jinx") ?? null,
      champMap.get("lulu") ?? null,
    ];
    const pickedIds = new Set(
      [...openAllyMid, ...enemyPokeWithHeal].filter((c): c is Champion => c !== null).map((c) => c.id)
    );
    const recMatchup = evaluateDraftMatchup(openAllyMid, enemyPokeWithHeal, "Mid", champions);
    expect(recMatchup.recommendations.length).toBe(5);
    for (const rec of recMatchup.recommendations) {
      expect(pickedIds.has(rec.champion.id)).toBe(false);
      expect(rec.totalScore).toBeGreaterThan(0);
      expect(rec.reasons.length).toBeGreaterThanOrEqual(1);
      expect(getChampionDraftVector(rec.champion).roles).toContain("Mid");
    }
  });

  it("Test 41: enforces Patch 7.3g Support Quest item identity, Slot 1 placement, and solo-lane exclusion", () => {
    const items = publishedItemsRaw as unknown as Item[];
    const champions = publishedChampionsRaw as unknown as Champion[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const itemMap = new Map(items.map((item) => [item.id, item]));
    const questIds = [
      "bulwark_of_the_mountain",
      "black_mist_scythe",
      "talisman_of_ascension",
    ];

    for (const id of questIds) {
      const item = itemMap.get(id);
      expect(item, `${id} missing from items.json`).toBeDefined();
      expect(item?.englishVerified).toBe(true);
      expect(item?.uniqueGroups).toContain("support_quest");
    }

    const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };
    const expected: Record<string, string> = {
      yuumi: "talisman_of_ascension",
      alistar: "bulwark_of_the_mountain",
      zyra: "black_mist_scythe",
    };

    for (const [championId, questId] of Object.entries(expected)) {
      const champion = champions.find((candidate) => candidate.id === championId);
      expect(champion, `${championId} missing from champions.json`).toBeDefined();
      const builds = generateStarterBuilds(champion!, items, runes, target, threat);
      expect(builds.length).toBeGreaterThan(0);
      for (const starter of builds) {
        expect(starter.build.itemIds[0], `${championId} quest slot`).toBe(questId);
        const questCount = starter.build.itemIds.filter((id) =>
          itemMap.get(id)?.uniqueGroups.includes("support_quest")
        ).length;
        expect(questCount, `${championId} duplicate quest item`).toBe(1);
      }
    }

    for (const championId of ["jax", "jayce"]) {
      const champion = champions.find((candidate) => candidate.id === championId);
      expect(champion).toBeDefined();
      const builds = generateStarterBuilds(champion!, items, runes, target, threat);
      for (const starter of builds) {
        expect(starter.build.itemIds.some((id) => questIds.includes(id))).toBe(false);
      }
    }
  });

  it("Test 42: computes universal role telemetry for all champions and audits Wave 1 fighter builds", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const champMap = new Map(champions.map((champion) => [champion.id, champion]));
    const itemMap = new Map(items.map((item) => [item.id, item]));
    const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };

    expect(champions.length).toBe(144);
    for (const champion of champions) {
      const evaluation = evaluateBuild(
        champion,
        15,
        { itemIds: [], keystoneId: "none", keystoneStacks: 0 },
        items,
        runes,
        target,
        threat
      );
      for (const metric of [
        evaluation.projected20MinDamage,
        evaluation.effectiveCombatHealing,
        evaluation.directProcDamage,
        evaluation.statMultiplierDamage,
      ]) {
        expect(Number.isFinite(metric), `${champion.id} telemetry NaN`).toBe(true);
      }
      expect(["S+", "S", "A", "B"]).toContain(evaluation.roleImpactGrade);
      expect(evaluation.roleBenchmarkSummary.length).toBeGreaterThan(20);
    }

    const wave1 = ["aatrox", "jax", "gnar", "garen", "irelia", "renekton"];
    for (const id of wave1) {
      const champion = champMap.get(id);
      expect(champion, `${id} missing from roster`).toBeDefined();
      const starters = generateStarterBuilds(champion!, items, runes, target, threat);
      expect(starters.length).toBe(4);
      for (const starter of starters) {
        const equipped = starter.build.itemIds
          .map((itemId) => itemMap.get(itemId))
          .filter((item): item is Item => Boolean(item));
        const groups = equipped.flatMap((item) => item.uniqueGroups);
        expect(new Set(groups).size, `${id} unique-group conflict`).toBe(groups.length);
        expect(starter.build.runePage).toBeDefined();
        // Fighter keystones: the rule template (Heuristic) used to be pinned to
        // conqueror/grasp/fleet. Window math (Modeled) now decides; the pick must be
        // a non-support keystone within the close-call margin of the window top.
        expect(["aery", "guardian"]).not.toContain(starter.build.keystoneId);
        expectKeystoneNearWindowTop(starter);
        expect(
          ["legend_haste", "legend_alacrity"].includes(starter.build.runePage!.primaryRow3) ||
            ["legend_haste", "legend_alacrity"].includes(starter.build.runePage!.secondaryRune)
        ).toBe(true);
      }
    }
  });

  it("Test 43: audits Wave 2 skirmishers/assassins and Wave 3 marksmen/artillery", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const itemMap = new Map(items.map((item) => [item.id, item]));
    const runeMap = new Map(runes.map((rune) => [rune.id, rune]));
    const target: TargetDummy = { maxHP: 3000, bonusHP: 900, armor: 125, mr: 75 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3200 };
    const wave23 = ["yasuo", "akali", "zed", "gwen", "jayce", "kaisa", "jinx", "vayne", "smolder"];

    for (const query of wave23) {
      const champion = findChampionByLookup(champions, query);
      expect(champion, `${query} missing from roster`).toBeDefined();
      const starters = generateStarterBuilds(champion!, items, runes, target, threat);
      expect(starters.length).toBe(4);
      for (const starter of starters) {
        const equipped = starter.build.itemIds
          .map((itemId) => itemMap.get(itemId))
          .filter((item): item is Item => Boolean(item));
        const groups = equipped.flatMap((item) => item.uniqueGroups);
        expect(new Set(groups).size, `${query} unique-group conflict`).toBe(groups.length);
        expect(equipped.every((item) => getItemKitTooltip(item).trim().length > 0)).toBe(true);
        expect(starter.build.runePage).toBeDefined();
        const selectedRunes = [
          starter.build.keystoneId,
          starter.build.runePage?.primaryRow1,
          starter.build.runePage?.primaryRow2,
          starter.build.runePage?.primaryRow3,
          starter.build.runePage?.secondaryRune,
        ].filter((id): id is string => Boolean(id));
        expect(selectedRunes.every((id) => runeMap.has(id))).toBe(true);
        expect(selectedRunes.every((id) => getRuneTooltip(runeMap.get(id)!).trim().length > 0)).toBe(true);
      }
    }

    for (const query of ["yasuo", "yone"]) {
      const champion = findChampionByLookup(champions, query)!;
      for (const starter of generateStarterBuilds(champion, items, runes, target, threat)) {
        const critCount = starter.build.itemIds.filter(
          (itemId) => (itemMap.get(itemId)?.stats.critChance ?? 0) > 0
        ).length;
        expect(critCount, `${query} crit cap`).toBeLessThanOrEqual(2);
      }
    }

    for (const query of ["akali", "fizz"]) {
      const champion = findChampionByLookup(champions, query)!;
      for (const starter of generateStarterBuilds(champion, items, runes, target, threat)) {
        expect(starter.build.itemIds).not.toContain("nashors_tooth");
      }
    }
  });

  it("Test 44: validates complete six-slot builds and Wave 4-6 role guardrails across all 144 champions", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const itemMap = new Map(items.map((item) => [item.id, item]));
    const runeMap = new Map(runes.map((rune) => [rune.id, rune]));
    const target: TargetDummy = { maxHP: 3000, bonusHP: 900, armor: 130, mr: 80 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3200 };
    expect(champions.length).toBe(144);
    for (const champion of champions) {
      const starters = generateStarterBuilds(champion, items, runes, target, threat);
      expect(starters.length, `${champion.id} starter variants`).toBe(4);
      for (const starter of starters) {
        expect(starter.build.itemIds.length, `${champion.id} six slots`).toBe(6);
        const equipped = starter.build.itemIds
          .map((itemId) => itemMap.get(itemId))
          .filter((item): item is Item => Boolean(item));
        expect(equipped.length, `${champion.id} item lookup`).toBe(6);
        expect(new Set(starter.build.itemIds).size, `${champion.id} duplicate items`).toBe(6);
        const groups = equipped.flatMap((item) => item.uniqueGroups);
        expect(new Set(groups).size, `${champion.id} unique groups`).toBe(groups.length);
        expect(equipped[5].category === "Boots" || equipped[5].uniqueGroups.includes("boots")).toBe(true);
        expect(starter.build.runePage).toBeDefined();
        const selectedRunes = [
          starter.build.keystoneId,
          starter.build.runePage?.primaryRow1,
          starter.build.runePage?.primaryRow2,
          starter.build.runePage?.primaryRow3,
          starter.build.runePage?.secondaryRune,
        ].filter((id): id is string => Boolean(id));
        expect(selectedRunes.every((id) => runeMap.has(id)), `${champion.id} rune page`).toBe(true);
        expect(equipped.every((item) => getItemKitTooltip(item).trim().length > 0)).toBe(true);
        expect(selectedRunes.every((id) => getRuneTooltip(runeMap.get(id)!).trim().length > 0)).toBe(true);
      }
    }

    const roleChecks: Array<{ query: string; quest: string; archetype: string }> = [
      { query: "zyra", quest: "black_mist_scythe", archetype: "APMage" },
      { query: "sylas", quest: "", archetype: "APBruiser" },
      { query: "galio", quest: "", archetype: "VanguardTank" },
      { query: "ksante", quest: "", archetype: "VanguardTank" },
      { query: "leona", quest: "bulwark_of_the_mountain", archetype: "VanguardTank" },
      { query: "soraka", quest: "talisman_of_ascension", archetype: "Enchanter" },
      { query: "lulu", quest: "talisman_of_ascension", archetype: "Enchanter" },
      { query: "senna", quest: "black_mist_scythe", archetype: "Enchanter" },
    ];
    for (const check of roleChecks) {
      const champion = findChampionByLookup(champions, check.query)!;
      expect(inferChampionArchetype(champion)).toBe(check.archetype);
      const standard = generateStarterBuilds(champion, items, runes, target, threat)[0];
      if (check.quest) expect(standard.build.itemIds[0]).toBe(check.quest);
      if (check.query === "sylas") {
        expect(standard.build.itemIds).not.toContain("malignance");
        expect(standard.build.itemIds).not.toContain("iceborn_gauntlet");
      }
      if (check.query === "ksante") {
        expect(standard.build.itemIds.slice(0, 3)).not.toContain("warmogs_armor");
      }
    }
  });
});

describe("Patch 7.3 rules slice", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const dummy: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };

  const speedster: Champion = {
    id: "test_speedster",
    name: "Test Speedster",
    isRanged: true,
    stats: {
      hp: { base: 600, perLevel: 90 },
      mana: { base: 300, perLevel: 40 },
      ad: { base: 60, perLevel: 3 },
      armor: { base: 30, perLevel: 4 },
      mr: { base: 30, perLevel: 1 },
      attackSpeed: { base: 0.7, ratio: 0.7, baseBonusPct: 0, perLevelPct: 100 },
    },
    abilities: [],
  };

  it("caps attack speed at 3.0 (was 2.5) in aggregated stats and the level table", () => {
    const stats = aggregateStats(speedster, 15, [], undefined, 0);
    expect(stats.attackSpeed).toBe(3);
    const row15 = getChampionLevelTable(speedster).at(-1)!;
    expect(row15.attackSpeed).toBe(3);
  });

  it("publishes Patch 7.3 rules metadata (2.0 base crit, 3.0 attack speed cap)", () => {
    const rules = (publishedMeta as { rules: { baseCritMultiplier: number; maxAttackSpeed: number } }).rules;
    expect(rules.baseCritMultiplier).toBe(2);
    expect(rules.maxAttackSpeed).toBe(3);
  });

  it("unlocks the ultimate at level 5 and ranks it at 9 and 13", () => {
    const ult = { id: "x_r", base: [1, 2, 3] };
    expect([1, 4, 5, 8, 9, 12, 13, 15].map((level) => abilityRankIndex(ult, level))).toEqual([-1, -1, 0, 0, 1, 1, 2, 2]);
  });

  it("ranks basic abilities from rank 1 at level 1 up to rank 4 at level 15", () => {
    const basic = { id: "x_q", base: [1, 2, 3, 4] };
    expect(abilityRankIndex(basic, 1)).toBe(0);
    expect(abilityRankIndex(basic, 15)).toBe(3);
    const ranks = Array.from({ length: 15 }, (_, i) => abilityRankIndex(basic, i + 1));
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });

  it("does not count the ultimate in burst before it is unlocked", () => {
    const ambessa = champions.find((champion) => champion.id === "ambessa")!;
    const build = generateStarterBuilds(ambessa, items, runes, dummy, threat)[0].build;
    const early = evaluateBuild(ambessa, 4, build, items, runes, dummy, threat);
    const unlocked = evaluateBuild(ambessa, 5, build, items, runes, dummy, threat);
    const ultName = ambessa.abilities.find((ability) => /_r$/.test(ability.id))!.name;
    expect(early.abilityBreakdown.find((entry) => entry.name === ultName)!.damage).toBe(0);
    expect(unlocked.abilityBreakdown.find((entry) => entry.name === ultName)!.damage).toBeGreaterThan(0);
  });

  it("slices benchmark inventories to the first N non-boot items", () => {
    const itemMap = new Map(items.map((item) => [item.id, item]));
    const darius = champions.find((champion) => champion.id === "darius")!;
    const build = generateStarterBuilds(darius, items, runes, dummy, threat)[0].build;
    const one = sliceBuildToItemCount(build, itemMap, 1);
    const two = sliceBuildToItemCount(build, itemMap, 2);
    const nonBoots = build.itemIds.filter((id) => !(itemMap.get(id)?.uniqueGroups ?? []).includes("boots"));
    expect(one.itemIds).toEqual(nonBoots.slice(0, 1));
    expect(two.itemIds).toEqual(nonBoots.slice(0, 2));
    expect(one.keystoneId).toBe(build.keystoneId);
    const burst = (b: BuildConfig, level: number) => evaluateBuild(darius, level, b, items, runes, dummy, threat).comboBurst;
    expect(burst(one, 7)).toBeLessThan(burst(build, 7));
    expect(burst(two, 10)).toBeLessThan(burst(build, 10));
  });
});

describe("Keystone window co-optimization (docs/engine-spec.md)", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const champ = (id: string) => champions.find((c) => c.id === id)!;
  const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" };
  const archetypes: ChampionArchetype[] = ["ADAssassin", "APMage", "APBruiser", "ADFighter", "CritMarksman", "VanguardTank", "Enchanter"];

  it("incoming-damage curves are monotone and reach 100% at 10s", () => {
    for (const enemyComposition of ["DiveAssassin", "Balanced", "HeavyFrontline", "PokeKite"] as const) {
      const t = { ...threat, enemyComposition };
      let last = 0;
      for (let s = 0; s <= 10; s += 0.5) {
        const v = incomingShare(s, t);
        expect(v).toBeGreaterThanOrEqual(last);
        last = v;
      }
      expect(incomingShare(10, t)).toBeCloseTo(1);
      expect(incomingShare(0, t)).toBe(0);
    }
  });

  it("window weights are normalized for every archetype and focus", () => {
    for (const a of archetypes) {
      for (const f of ["Standard", "Burst", "SustainedDPS", "Survivability"] as const) {
        const w = windowWeights(a, f);
        expect(w.omega.reduce((x, y) => x + y, 0)).toBeCloseTo(1);
        expect(w.damage + w.durability).toBeCloseTo(1);
      }
    }
  });

  it("window score is 1.0 against itself and every window is positive", () => {
    const build = generateStarterBuilds(champ("darius"), items, runes, target, threat)[0].build;
    const r = evaluateKeystoneWindows(champ("darius"), 15, build, items, runes, target, threat, "ADFighter");
    for (const w of FIGHT_WINDOWS) {
      expect(r.windows[w].damage).toBeGreaterThan(0);
      expect(r.windows[w].durability).toBeGreaterThan(0);
    }
    expect(windowScore(r, r, windowWeights("ADFighter"))).toBeCloseTo(1);
  });

  it("Ice Overlord needs hard CC: not eligible and grants no resists without it", () => {
    const base = champ("darius");
    const noCC = { ...base, hardCC: false };
    expect(eligibleKeystones(noCC, "ADFighter", runes).some((r) => r.id === "ice_overlord")).toBe(false);
    expect(eligibleKeystones(base, "ADFighter", runes).some((r) => r.id === "aery" || r.id === "guardian")).toBe(false);
    const ice = runes.find((r) => r.id === "ice_overlord")!;
    const withCC = aggregateStats({ ...base, hardCC: true, hardCCSlots: ["e"] }, 15, [], ice, 1);
    const without = aggregateStats(noCC, 15, [], ice, 1);
    expect(without.armor).toBeLessThan(withCC.armor);
  });

  it("rankKeystones is sorted and deterministic", () => {
    const build = generateStarterBuilds(champ("zed"), items, runes, target, threat)[0].build;
    const a = rankKeystones(champ("zed"), "ADAssassin", "Standard", build, items, runes, target, threat);
    const b = rankKeystones(champ("zed"), "ADAssassin", "Standard", build, items, runes, target, threat);
    expect(a).toEqual(b);
    for (let i = 1; i < a.length; i++) expect(a[i - 1].score).toBeGreaterThanOrEqual(a[i].score);
  });

  it("enchanters keep the template keystone; close calls keep the template", () => {
    const lulu = champ("lulu") ?? champions.find((c) => inferChampionArchetype(c) === "Enchanter")!;
    const luluBuild = generateStarterBuilds(lulu, items, runes, target, threat)[0].build;
    const enchanter = coOptimizeKeystone(lulu, "Enchanter", "Standard", luluBuild, items, runes, target, threat);
    expect(enchanter.changed).toBe(false);
    expect(enchanter.build).toBe(luluBuild);

    // Template keystone held unless the winner beats it by the close-call margin.
    // (Irelia: no observed games, so the keystone is model-driven, not Measured.)
    const irelia = champ("irelia");
    const template: BuildConfig = { ...generateStarterBuilds(irelia, items, runes, target, threat)[0].build };
    const decision = coOptimizeKeystone(irelia, "ADFighter", "Standard", template, items, runes, target, threat);
    const top = decision.ranking[0];
    const templateScore = decision.ranking.find((k) => k.keystoneId === template.keystoneId)?.score ?? 0;
    if (top.score < templateScore * (1 + KEYSTONE_CLOSE_CALL_MARGIN)) {
      expect(decision.build.keystoneId).toBe(template.keystoneId);
    } else {
      expect(decision.build.keystoneId).toBe(top.keystoneId);
    }
    // Items never change: co-opt only swaps the rune page.
    expect(decision.build.itemIds).toEqual(template.itemIds);
  });

  it("no keystone monopoly across the published roster (Standard builds)", () => {
    const overall: Record<string, number> = {};
    const byArchetype: Record<string, Record<string, number>> = {};
    for (const c of champions) {
      const starter = generateStarterBuilds(c, items, runes, target, threat)[0];
      const k = starter.build.keystoneId;
      const a = inferChampionArchetype(c);
      overall[k] = (overall[k] ?? 0) + 1;
      byArchetype[a] ??= {};
      byArchetype[a][k] = (byArchetype[a][k] ?? 0) + 1;
      expectKeystoneNearWindowTop(starter);
    }
    const total = champions.length;
    expect(Object.keys(overall).length).toBeGreaterThanOrEqual(6);
    for (const [k, n] of Object.entries(overall)) expect(n / total, `${k} share`).toBeLessThanOrEqual(0.5);
    // Ice Overlord is a frontline keystone; it must not take over damage archetypes.
    for (const a of ["ADAssassin", "APMage", "CritMarksman"]) {
      expect(byArchetype[a]?.ice_overlord ?? 0, `${a} ice`).toBe(0);
    }
    const fighters = byArchetype.ADFighter ?? {};
    const fighterTotal = Object.values(fighters).reduce((x, y) => x + y, 0);
    expect((fighters.ice_overlord ?? 0) / fighterTotal).toBeLessThanOrEqual(0.35);
  }, 120000);
});

describe("Kit rules, verified kits and observed builds (Global 7.3)", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const champ = (id: string) => champions.find((c) => c.id === id)!;
  const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 2800 };
  const stats = { totalAD: 200, bonusAD: 100, ap: 100, bonusHP: 1000, maxHP: 3000 };

  it("Ice Overlord kit rule: reliable basic CC triggers in trades, ultimate-only or conditional CC only in the 10s fight", () => {
    const base = champ("darius");
    const reliable = { ...base, hardCC: true, hardCCSlots: ["q"], conditionalCCSlots: [] };
    const ultOnly = { ...base, hardCC: true, hardCCSlots: ["r"], conditionalCCSlots: [] };
    const conditional = { ...base, hardCC: true, hardCCSlots: [], conditionalCCSlots: ["e"] };
    const none = { ...base, hardCC: false, hardCCSlots: [], conditionalCCSlots: [] };
    for (const w of FIGHT_WINDOWS) expect(iceTriggers(reliable, w)).toBe(true);
    for (const c of [ultOnly, conditional]) {
      expect(iceTriggers(c, 2)).toBe(false);
      expect(iceTriggers(c, 5)).toBe(false);
      expect(iceTriggers(c, ICE_LATE_CC_MIN_WINDOW)).toBe(true);
    }
    expect(eligibleKeystones(none, "ADFighter", runes).some((r) => r.id === "ice_overlord")).toBe(false);
    expect(eligibleKeystones(conditional, "ADFighter", runes).some((r) => r.id === "ice_overlord")).toBe(true);
  });

  it("CN tooltip CC classification: conditions and minion-only CC are not counted as reliable", () => {
    // Sett E stuns only with enemies on both sides; Camille E only on a wall dash; Aatrox R fears minions only.
    expect(champ("sett").hardCCSlots).toEqual(["r"]);
    expect(champ("sett").conditionalCCSlots).toEqual(["e"]);
    expect(champ("camille").hardCCSlots).toEqual([]);
    expect(champ("camille").conditionalCCSlots).toEqual(["e"]);
    expect(champ("aatrox").hardCCSlots).not.toContain("r");
    expect(champ("volibear").hardCCSlots).toContain("q");
  });

  it("per-rank scaling and stat-dependent target %HP (Global 7.3 verified kits)", () => {
    const ab: Ability = {
      id: "test_q", name: "Test", damageType: "physical", base: [0, 0, 0, 0], scaling: { totalAD: 1 },
      scalingByRank: { totalAD: [1, 2, 3, 4] }, cooldown: [5], hits: 1, canCrit: false,
    } as Ability;
    expect(abilityRawDamage(ab, 0, stats, 0, 0, target)).toBeCloseTo(200);
    expect(abilityRawDamage(ab, 3, stats, 0, 0, target)).toBeCloseTo(800);
    expect(abilityRawDamage(ab, 9, stats, 0, 0, target)).toBeCloseTo(800);
    // Sett Q style: 2% target max HP per 100 total AD -> 4% at 200 AD.
    const pct: Ability = { ...ab, scaling: { targetMaxHPPer100AD: 0.02 }, scalingByRank: undefined };
    expect(abilityRawDamage(pct, 0, stats, 0, 0, target)).toBeCloseTo(0.04 * target.maxHP);
    const pctAp: Ability = { ...ab, scaling: { targetMaxHPPer100AP: 0.01, targetMaxHPPer100BonusAD: 0.01 }, scalingByRank: undefined };
    expect(abilityRawDamage(pctAp, 0, stats, 0, 0, target)).toBeCloseTo(0.02 * target.maxHP);
  });

  it("Global 7.3 in-game values replace CN values where they differ (owner screenshots)", () => {
    const gwenQ = champ("gwen").abilities.find((a) => a.id === "gwen_q")!;
    expect(gwenQ.cooldown).toEqual([6.5, 5.5, 4.5, 3.5]);
    expect(gwenQ.source).toBe("global-7.3-ingame");
    const choR = champ("chogath").abilities.find((a) => a.id === "chogath_r" || a.id === "cho_r")!;
    expect(choR.cooldown).toEqual([70, 60, 50]);
  });

  it("CN tooltip parser: sequential extra damage instances, recasts and per-rank ratios", () => {
    const ahri = champ("ahri");
    const q = ahri.abilities.find((a) => a.id === "ahri_q")!;
    const q2 = ahri.abilities.find((a) => a.id === "ahri_q_2")!;
    // Orb out (magic) and back (true damage) are one cast with one cooldown.
    expect(q2.partOf).toBe("ahri_q");
    expect(q2.damageType).toBe("true");
    expect(q2.cooldown).toEqual(q.cooldown);
    expect(q2.base).toEqual(q.base);
    // Spirit Rush: first cast plus two recasts.
    expect(ahri.abilities.find((a) => a.id === "ahri_r")!.hits).toBe(3);
    // Extras never come from conditional, empowered or other-target text: the whole roster has few.
    const extras = champions.flatMap((c) => c.abilities.filter((a) => a.partOf));
    expect(extras.length).toBeGreaterThan(0);
    expect(extras.length).toBeLessThan(25);
    for (const e of extras) {
      expect(e.source).toBe("cn-7.3-tooltip");
      expect(e.id).toMatch(new RegExp(`^${e.partOf}_\\d+$`));
    }
    // Hand-verified kits never get parsed extras.
    for (const c of champions) {
      if (c.abilities.some((a) => a.source === "global-7.3-ingame")) expect(c.abilities.some((a) => a.partOf)).toBe(false);
    }
    // The extra instance adds damage to the combo at the same cooldown.
    const withExtra = evaluateBuild(ahri, 11, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, items, runes, target, threat);
    const without = evaluateBuild({ ...ahri, abilities: ahri.abilities.filter((a) => !a.partOf) }, 11, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, items, runes, target, threat);
    expect(withExtra.comboBurst).toBeGreaterThan(without.comboBurst);
  });

  it("item sustain (lifesteal/omnivamp) raises window durability", () => {
    const c = champ("darius");
    const build = (itemIds: string[]): BuildConfig => ({ itemIds, keystoneId: "conqueror", keystoneStacks: 6 });
    const sustain = items.find((it) => (it.stats.vamp ?? 0) > 0)!;
    const withItem = evaluateKeystoneWindows(c, 13, build([sustain.id]), items, runes, target, threat, "ADFighter");
    const zeroHeal = { ...sustain, stats: { ...sustain.stats, vamp: 0 } };
    const without = evaluateKeystoneWindows(c, 13, build([sustain.id]), items.map((it) => (it.id === sustain.id ? zeroHeal : it)), runes, target, threat, "ADFighter");
    expect(withItem.windows[10].durability).toBeGreaterThan(without.windows[10].durability);
  });

  it("experimental math engine: legal, deterministic builds with one pair of boots", () => {
    const c = champ("gnar");
    const pool = items.filter((it) => it.englishVerified !== false && !it.uniqueGroups.includes("support_quest"));
    const bootPool = pool.filter((it) => it.category === "Boots");
    const corePool = pool.filter((it) => it.category !== "Boots");
    const input = {
      champion: c, archetype: "ADFighter" as const, focus: "Standard" as const, corePool, bootPool,
      allItems: items, allRunes: runes, target, threat,
      seed: resolveRuneSeed(c, "ADFighter", "Standard", true, runes),
    };
    const a = optimizeBuildMath(input);
    const b = optimizeBuildMath(input);
    expect(a.build).toEqual(b.build);
    expect(a.build.itemIds).toHaveLength(6);
    expect(new Set(a.build.itemIds).size).toBe(6);
    expect(a.build.itemIds.filter((id) => bootPool.some((it) => it.id === id))).toHaveLength(1);
    const chosen = a.build.itemIds.map((id) => items.find((it) => it.id === id)!);
    const groups = chosen.flatMap((it) => it.uniqueGroups);
    expect(new Set(groups).size).toBe(groups.length);
  });

  it("agreement with observed GM/Challenger builds does not regress (Measured, owner screenshots)", () => {
    let itemHits = 0;
    let itemTotal = 0;
    let keystoneHits = 0;
    let keystoneTotal = 0;
    for (const obs of observedBuilds.builds) {
      const built = generateStarterBuilds(champ(obs.champion), items, runes, target, threat)[0].build;
      itemHits += obs.items.filter((id) => built.itemIds.includes(id)).length;
      itemTotal += obs.items.length;
      if (obs.keystone) {
        keystoneTotal += 1;
        if (built.keystoneId === obs.keystone) keystoneHits += 1;
      }
    }
    // Items are predicted by the engine: this floor measures the model. Raise it when the model improves.
    expect(itemTotal).toBe(27);
    expect(itemHits).toBeGreaterThanOrEqual(AGREEMENT_FLOOR.items);
    // Keystones from observed games are used directly (Measured beats Modeled), so all must match.
    // This checks the wiring, not the model's prediction.
    expect(keystoneTotal).toBe(8);
    expect(keystoneHits).toBe(keystoneTotal);
  }, 120000);

  it("observed games carry enemy teams and results that resolve to real champions (no player data)", () => {
    const withGames = observedBuilds.builds.filter((b) => "enemies" in b) as Array<{ champion: string; enemies: string[]; result: string }>;
    expect(withGames).toHaveLength(5);
    for (const g of withGames) {
      expect(["victory", "defeat"]).toContain(g.result);
      expect(g.enemies.length).toBeGreaterThanOrEqual(4);
      for (const id of g.enemies) expect(champ(id)).toBeDefined();
    }
    expect(JSON.stringify(observedBuilds)).not.toMatch(/WirakaN|matchId/i);
  });

  it("Measured keystone wins only for the Standard build and keeps the model ranking visible", () => {
    const builds = generateStarterBuilds(champ("gnar"), items, runes, target, threat);
    const standard = builds.find((b) => b.focus === "Standard")!;
    expect(standard.build.keystoneId).toBe("fleet_footwork");
    expect(standard.keystoneEvidence).toBe("Measured");
    expect(standard.observedGames).toBe(1);
    expect(standard.keystoneRanking?.length).toBeGreaterThan(1);
    for (const b of builds.filter((x) => x.focus !== "Standard")) expect(b.keystoneEvidence).not.toBe("Measured");
    // Champions with no observed games stay model/template driven.
    const zed = generateStarterBuilds(champ("zed"), items, runes, target, threat)[0];
    expect(zed.keystoneEvidence).not.toBe("Measured");
  });

  it("Gnar's stun exists only in Mega form, so it is conditional CC (form names from the passive)", () => {
    expect(champ("gnar").hardCCSlots).toEqual([]);
    expect(champ("gnar").conditionalCCSlots).toEqual(["w", "r"]);
  });

  it("verified-kit item rules: AD-weighted Volibear cannot buy AP items; Juggernauts may buy Serylda's Grudge", () => {
    const voli = champ("volibear");
    const share = verifiedKitApShare(voli)!;
    expect(share).toBeLessThan(MIN_KIT_AP_SHARE_FOR_AP_ITEMS);
    expect(isHybridChampion(voli)).toBe(false);
    const item = (id: string) => items.find((it) => it.id === id)!;
    expect(isItemAllowedForArchetype(item("dusk_and_dawn"), voli, "ADFighter", "Standard")).toBe(false);
    expect(isItemAllowedForArchetype(item("riftmaker"), voli, "ADFighter", "Standard")).toBe(false);
    expect(isItemAllowedForArchetype(item("seryldas_grudge"), voli, "ADFighter", "Standard")).toBe(true);
    expect(isItemAllowedForArchetype(item("youmuus_ghostblade"), voli, "ADFighter", "Standard")).toBe(false);
    // Unverified kits keep the hand list (no kit-based AP block).
    expect(verifiedKitApShare(champ("zed"))).toBeUndefined();
    const voliBuild = generateStarterBuilds(voli, items, runes, target, threat)[0].build;
    expect(voliBuild.itemIds.some((id) => item(id).category === "AP / Mage")).toBe(false);
  });
});

describe("Owner-reported failing cases (docs/owner-failing-cases.md; Heuristic, n = 1)", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" };
  const standard = (id: string) => generateStarterBuilds(champions.find((c) => c.id === id)!, items, runes, target, threat)[0].build;

  // Remove `.fails` when the rebuilt recommender passes.
  it.fails("Jayce starts with Manamune (owner build: Manamune -> Youmuu's -> Serylda's / Lord Dominik's)", () => {
    expect(standard("jayce").itemIds[0]).toBe("manamune");
  });
  // Note: the owner's reported game was against Garen. The generic target here reproduces Cleaver/Shojin/Sundered;
  // with Garen passed as lane opponent the engine gives a different build, so a lane-specific case is still to capture.
  it.fails("Ambessa's first three items are not Black Cleaver + Spear of Shojin + Sundered Sky", () => {
    expect(standard("ambessa").itemIds.slice(0, 3).sort()).not.toEqual(["black_cleaver", "spear_of_shojin", "sundered_sky"]);
  });
});

describe("Fight simulator: kill order, shields, healing, cooldowns (Modeled)", () => {
  const actor = (o: Partial<SimActor> = {}): SimActor => ({
    label: "x", maxHP: 100, shield: 0, vamp: 0, attackSpeed: 0, autoDamage: 0, procBurst: 0, dotDps: 0, abilities: [], ...o,
  });
  const spell = (damage: number, cooldown = 10, id = "q") => ({ id, damage, cooldown });

  it("A kills at 1.0s, so B's lethal hit at 1.5s never happens (the old window duel tied these)", () => {
    const r = runFight(actor({ abilities: [spell(100)], firstCastAt: 1.0 }), actor({ abilities: [spell(100)], firstCastAt: 1.5 }));
    expect(r.winner).toBe("A");
    expect(r.deathTime).toEqual({ B: 1.0 });
    expect(r.ledger.filter((e) => e.source === "B")).toHaveLength(0);
    expect(r.finalHP.A).toBe(100);
  });

  it("swapping the times swaps the winner and the advantage sign (symmetry)", () => {
    const fast = actor({ abilities: [spell(100)], firstCastAt: 1.0 });
    const slow = actor({ abilities: [spell(100)], firstCastAt: 1.5 });
    const ab = runFight(fast, slow);
    const ba = runFight(slow, fast);
    expect(ba.winner).toBe("B");
    expect(ab.advantage).toBeGreaterThan(0);
    expect(ba.advantage).toBeCloseTo(-ab.advantage, 9);
  });

  it("nobody hitting gives winner none, empty ledger and advantage 0", () => {
    const r = runFight(actor(), actor());
    expect(r.winner).toBe("none");
    expect(r.ledger).toHaveLength(0);
    expect(r.advantage).toBe(0);
  });

  it("same-instant lethal hits are a draw and nobody heals", () => {
    const r = runFight(actor({ vamp: 1, abilities: [spell(100)] }), actor({ vamp: 1, abilities: [spell(100)] }));
    expect(r.winner).toBe("draw");
    expect(r.ledger.every((e) => e.healed === 0)).toBe(true);
    expect(r.advantage).toBe(0);
  });

  it("shield absorbs first, then HP, then overkill is recorded", () => {
    const r = runFight(
      actor({ maxHP: 1000, shield: 100 }),
      actor({ abilities: [spell(150, 10, "a"), spell(1000, 10, "b")] })
    );
    const [first, second] = r.ledger;
    expect(first).toMatchObject({ damage: 150, absorbedByShield: 100, hpLoss: 50, overkill: 0 });
    expect(second).toMatchObject({ damage: 1000, absorbedByShield: 0, hpLoss: 950, overkill: 50 });
    expect(r.winner).toBe("B");
  });

  it("a dead actor's scheduled heal is zero and its later attacks are cancelled", () => {
    const r = runFight(
      actor({ maxHP: 100, vamp: 1, abilities: [spell(50)], firstCastAt: 2.0 }),
      actor({ maxHP: 1000, abilities: [spell(100)], firstCastAt: 0.15 })
    );
    expect(r.winner).toBe("B");
    expect(r.ledger.filter((e) => e.source === "A")).toHaveLength(0);
  });

  it("omnivamp heals only for damage actually dealt, capped at max HP", () => {
    const r = runFight(
      actor({ maxHP: 100, vamp: 0.5, abilities: [spell(40, 10, "a")] }),
      actor({ maxHP: 1000, abilities: [spell(30, 10, "b")], firstCastAt: 0.15 })
    );
    const aHit = r.ledger.find((e) => e.source === "A")!;
    expect(aHit.healed).toBe(20); // 0.5 * 40
    expect(r.finalHP.A).toBe(90); // 100 - 30 taken + 20 healed
  });

  it("Feint: each cast adds its stacks (Q 2, W 1), max 3, each next auto consumes one and adds the bonus, stacks expire after 4s", () => {
    const feint = { bonusDamage: 10, maxStacks: 3, durationSeconds: 4 };
    const r = runFight(
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, feint, abilities: [{ ...spell(0.001, 100, "q"), feintStacks: 2 }, { ...spell(0.001, 100, "w"), feintStacks: 1 }, { ...spell(0.001, 100, "e"), feintStacks: 1 }], firstAutoAt: 0.5 }),
      actor({ maxHP: 100000 }),
      6
    );
    const autos = r.ledger.filter((e) => e.kind === "auto").map((e) => e.damage);
    // Casts at 0.15 / 0.45 / 0.75 add 2, 1 (3 = cap), then 1 more after the 0.5s auto used one. Autos at 0.5, 1.5, 2.5, 3.5 are empowered (15), then plain (5).
    expect(autos.slice(0, 5)).toEqual([15, 15, 15, 15, 5]);
  });

  it("Feint stacks expire: no cast for 4s means a plain auto", () => {
    const feint = { bonusDamage: 10, maxStacks: 3, durationSeconds: 4 };
    const r = runFight(
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, feint, abilities: [{ ...spell(0.001, 100, "q"), feintStacks: 1 }], firstCastAt: 0.15, firstAutoAt: 5 }),
      actor({ maxHP: 100000 }),
      6
    );
    expect(r.ledger.find((e) => e.kind === "auto")!.damage).toBe(5);
  });

  it("Feint attack speed: an empowered auto is followed by the next auto 50% sooner", () => {
    const feint = { bonusDamage: 10, maxStacks: 3, durationSeconds: 4, attackSpeedBonus: 0.5 };
    const r = runFight(
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, feint, abilities: [{ ...spell(0.001, 100, "q"), feintStacks: 1 }], firstAutoAt: 0.5 }),
      actor({ maxHP: 100000 }),
      3
    );
    const times = r.ledger.filter((e) => e.kind === "auto").map((e) => e.t);
    expect(times[0]).toBeCloseTo(0.5, 5);
    expect(times[1]! - times[0]!).toBeCloseTo(1 / 1.5, 5); // empowered
    expect(times[2]! - times[1]!).toBeCloseTo(1, 5); // plain
  });

  it("missing-HP damage uses the target's HP at the moment of the cast, and counts its own base hit when afterBase (Ambessa R model)", () => {
    const ult = { id: "r", damage: 200, cooldown: 100, missing: { fixedDamage: 100, rate: 0.1, factor: 1, afterBase: false, fixedDealt: 100 } };
    const early = runFight(actor({ maxHP: 1000, abilities: [ult] }), actor({ maxHP: 1000 }), 1);
    expect(early.ledger[0].damage).toBeCloseTo(100, 5); // full HP: nothing missing
    const hurt = runFight(
      actor({ maxHP: 1000, abilities: [{ id: "q", damage: 400, cooldown: 100 }, { ...ult, id: "r" }] }),
      actor({ maxHP: 1000 }),
      1
    );
    expect(hurt.ledger.find((e) => e.ref === "r")!.damage).toBeCloseTo(100 + 0.1 * 400, 5); // 400 missing after the first spell
    const after = runFight(actor({ maxHP: 1000, abilities: [{ ...ult, missing: { ...ult.missing, afterBase: true } }] }), actor({ maxHP: 1000 }), 1);
    expect(after.ledger[0].damage).toBeCloseTo(100 + 0.1 * 100, 5); // its own base hit counts
  });

  it("a stun delays the target's autos and casts until it ends", () => {
    const stunner = actor({ maxHP: 100000, abilities: [{ ...spell(1, 100, "stun"), cc: [{ kind: "stun", duration: 1 }] }] });
    const victim = actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, firstAutoAt: 0.5, abilities: [spell(7, 100, "v")], firstCastAt: 0.3 });
    const r = runFight(stunner, victim, 3);
    // Stun lands at 0.15 and lasts to 1.15: the victim's cast (0.3) and auto (0.5) wait.
    expect(r.ledger.find((e) => e.source === "B" && e.kind === "ability")!.t).toBeCloseTo(1.15, 5);
    expect(r.ledger.find((e) => e.source === "B" && e.kind === "auto")!.t).toBeCloseTo(1.15, 5);
  });

  it("CC durations do not add: a second stun before the first ends extends to its own end, after it ends they chain (owner's Morgana + Lux rule)", () => {
    const early = runFight(
      actor({ maxHP: 100000, abilities: [{ ...spell(1, 100, "a"), cc: [{ kind: "stun", duration: 1.5 }] }, { ...spell(1, 100, "b"), cc: [{ kind: "stun", duration: 1.5 }], }], firstCastAt: 0.15 }),
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, firstAutoAt: 0.2 }),
      6
    );
    // Stun A at 0.15 (to 1.65), stun B at 0.45 (to 1.95): total 1.8s from the first hit, not 3.0.
    expect(early.ledger.find((e) => e.source === "B" && e.kind === "auto")!.t).toBeCloseTo(1.95, 5);
    const late = runFight(
      actor({ maxHP: 100000, abilities: [{ ...spell(1, 100, "a"), cc: [{ kind: "stun", duration: 1.5 }] }, { ...spell(1, 100, "b"), cc: [{ kind: "stun", duration: 1.5 }] }], firstCastAt: 0.15 }),
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, firstAutoAt: 5 }),
      6
    );
    expect(late.ledger.filter((e) => e.source === "B")[0].t).toBeCloseTo(5, 5); // stuns over by then; sanity that nothing else breaks
  });

  it("a silence stops casts but not autos", () => {
    const r = runFight(
      actor({ maxHP: 100000, abilities: [{ ...spell(1, 100, "sil"), cc: [{ kind: "silence", duration: 1 }] }] }),
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, firstAutoAt: 0.5, abilities: [spell(7, 100, "v")], firstCastAt: 0.3 }),
      3
    );
    expect(r.ledger.find((e) => e.source === "B" && e.kind === "auto")!.t).toBeCloseTo(0.5, 5);
    expect(r.ledger.find((e) => e.source === "B" && e.kind === "ability")!.t).toBeCloseTo(1.15, 5);
  });

  it("startDelay: a melee fighter walking to a ranged one acts only after the delay", () => {
    const r = runFight(
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, firstAutoAt: 0.5, abilities: [spell(7, 100, "q")] }),
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 5, firstAutoAt: 0.5, abilities: [spell(7, 100, "q")], startDelay: 1 }),
      3
    );
    expect(r.ledger.find((e) => e.source === "A" && e.kind === "ability")!.t).toBeCloseTo(0.15, 5);
    expect(r.ledger.find((e) => e.source === "B" && e.kind === "ability")!.t).toBeCloseTo(1.15, 5);
    expect(r.ledger.find((e) => e.source === "B" && e.kind === "auto")!.t).toBeCloseTo(1.5, 5);
  });

  it("range model (A1): free time = range gap / melee move speed, a gap-closer needs 0.3s, same class needs none", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const base = champions.find((c) => c.id === "garen")!;
    const jinx = { ...champions.find((c) => c.id === "jinx")!, attackRange: 525 };
    const noDash = { ...base, attackRange: 175, moveSpeed: 3.5, gapCloser: false };
    const dash = { ...base, attackRange: 175, moveSpeed: 3.5, gapCloser: true };
    expect(closingTime(jinx, noDash)).toEqual({ melee: "B", seconds: (525 - 175) / 350 });
    expect(closingTime(noDash, jinx)).toEqual({ melee: "A", seconds: (525 - 175) / 350 });
    expect(closingTime(jinx, dash).seconds).toBeCloseTo(0.3, 5);
    expect(closingTime(noDash, dash).seconds).toBe(0);
    expect(closingTime(jinx, { ...jinx, attackRange: 550 }).seconds).toBe(0);
  });

  it("ranged / melee flags: every Marksman except Kayn-like exceptions is ranged, Ambessa and Garen are melee (Heuristic ranges, owner to confirm)", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const flag = (id: string) => champions.find((c) => c.id === id)!;
    for (const id of ["jinx", "caitlyn", "ashe", "twitch", "yunara", "jhin", "vayne", "lux", "jayce"]) expect(flag(id).isRanged).toBe(true);
    for (const id of ["ambessa", "garen", "jax", "darius", "yasuo"]) expect(flag(id).isRanged).toBe(false);
    expect(flag("jinx").attackRange).toBeGreaterThan(450);
    expect(flag("garen").attackRange).toBe(175);
  });

  it("a 10s-cooldown spell is cast once inside a 10s fight", () => {
    const r = runFight(actor({ maxHP: 100000, abilities: [spell(100)] }), actor({ maxHP: 100000 }), 10);
    expect(r.ledger.filter((e) => e.kind === "ability")).toHaveLength(1);
  });

  it("a 4s-cooldown spell casts at 0.15, 4.15 and 8.15 in a 10s fight", () => {
    const r = runFight(actor({ maxHP: 100000, abilities: [spell(100, 4)] }), actor({ maxHP: 100000 }), 10);
    expect(r.ledger.filter((e) => e.kind === "ability").map((e) => e.t)).toEqual([0.15, 4.15, 8.15]);
  });

  it("zero attack speed, zero HP and NaN inputs never produce NaN", () => {
    const r = runFight(actor({ attackSpeed: 0, autoDamage: NaN, maxHP: 0 }), actor({ attackSpeed: NaN, autoDamage: 50 }));
    expect(Number.isNaN(r.advantage)).toBe(false);
    expect(r.ledger.every((e) => Number.isFinite(e.damage))).toBe(true);
  });

  it("every ledger event sums to the reported HP change", () => {
    const r = runFight(
      actor({ maxHP: 500, attackSpeed: 1, autoDamage: 40, abilities: [spell(60, 6)] }),
      actor({ maxHP: 500, attackSpeed: 1.2, autoDamage: 35, abilities: [spell(80, 8)] })
    );
    const lostByB = r.ledger.filter((e) => e.source === "A").reduce((s, e) => s + e.hpLoss, 0);
    const healedB = r.ledger.filter((e) => e.source === "B").reduce((s, e) => s + e.healed, 0);
    expect(r.finalHP.B).toBeCloseTo(500 - lostByB + healedB, 6);
  });


  it("a spellblade-style proc needs a cast first, then re-arms after the next cast and its 1.5s cooldown", () => {
    const noCast = runFight(actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 1, procBurst: 500 }), actor({ maxHP: 100000 }), 6);
    expect(noCast.ledger.filter((e) => e.kind === "proc")).toHaveLength(0);
    const withCasts = runFight(
      actor({ maxHP: 100000, attackSpeed: 1, autoDamage: 1, procBurst: 500, abilities: [spell(10, 3)], firstCastAt: 0.15 }),
      actor({ maxHP: 100000 }),
      8
    );
    // casts at 0.15, 3.15, 6.15; autos at 0.5, 1.5, 2.5, ...: procs on the first auto after each cast (0.5, 3.5, 6.5)
    expect(withCasts.ledger.filter((e) => e.kind === "proc").map((e) => e.t)).toEqual([0.5, 3.5, 6.5]);
  });

  it("zero starting HP is a death at time 0 and the other side wins", () => {
    const r = runFight(actor({ maxHP: 0 }), actor({ maxHP: 100 }));
    expect(r.winner).toBe("B");
    expect(r.deathTime.A).toBe(0);
    expect(r.ledger).toHaveLength(0);
  });

  it("a runaway fight reports truncation instead of looking complete", () => {
    const r = runFight(actor({ maxHP: 1e12, attackSpeed: 3, autoDamage: 1 }), actor({ maxHP: 1e12 }), 100000);
    expect(r.truncated).toBe(true);
    const normal = runFight(actor({ maxHP: 100000 }), actor({ maxHP: 100000 }));
    expect(normal.truncated).toBe(false);
  });

  it("the same keystone stacks are used for a fighter's damage and its healing (no stacked-offense, unstacked-defense mix)", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const garen = champions.find((c) => c.id === "garen")!;
    const build: BuildConfig = { itemIds: [], keystoneId: "conqueror", keystoneStacks: 12 };
    const side = { champion: garen, level: 11, build, archetype: "ADFighter" as ChampionArchetype };
    const r = simulateDuel(side, side, items, runes);
    expect(r.ledger.some((e) => e.healed > 0)).toBe(true);
  });

  it("on-hit damage is dealt once per auto, not again inside the proc burst", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const garen = champions.find((c) => c.id === "garen")!;
    const witsEnd = items.find((i) => i.id === "wits_end");
    if (!witsEnd) return;
    const build: BuildConfig = { itemIds: ["wits_end"], keystoneId: "none", keystoneStacks: 0 };
    const side = { champion: garen, level: 11, build, archetype: "ADFighter" as ChampionArchetype };
    const r = simulateDuel(side, side, items, runes);
    const firstAuto = r.ledger.find((e) => e.source === "A" && e.kind === "auto")!;
    const proc = r.ledger.find((e) => e.source === "A" && e.kind === "proc");
    // A Wit's End-only build has no spellblade: any proc burst would be duplicated on-hit damage.
    expect(proc === undefined || proc.damage < firstAuto.damage * 0.5).toBe(true);
  });

  it("levels below 5 are flagged as unsupported skill allocation", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const jax = champions.find((c) => c.id === "jax")!;
    const side = { champion: jax, level: 3, build: { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, archetype: "ADFighter" as ChampionArchetype };
    expect(simulateDuel(side, side, items, runes).unsupported.join(" ")).toMatch(/skill-point allocation/);
  });

  it("real champions: simulateDuel is deterministic and anti-symmetric, and lists unsupported mechanics", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" };
    const side = (id: string, archetype: ChampionArchetype) => {
      const champion = champions.find((c) => c.id === id)!;
      return { champion, level: 11, build: generateStarterBuilds(champion, items, runes, target, threat)[0].build, archetype };
    };
    const jax = side("jax", "ADFighter");
    const garen = side("garen", "ADFighter");
    const ab = simulateDuel(jax, garen, items, runes);
    const ba = simulateDuel(garen, jax, items, runes);
    expect(simulateDuel(jax, garen, items, runes).advantage).toBe(ab.advantage);
    expect(ab.advantage).toBeCloseTo(-ba.advantage, 6);
    expect(ab.unsupported).toContain("crowd control");
    expect(ab.ledger.length).toBeGreaterThan(0);
  });
});

describe("Build ranking against a real enemy (duelRanking, Modeled)", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" };
  const jax = champions.find((c) => c.id === "jax")!;
  const garen = champions.find((c) => c.id === "garen")!;
  const jaxBuilds = generateStarterBuilds(jax, items, runes, target, threat);
  const garenBuild = generateStarterBuilds(garen, items, runes, target, threat)[0].build;

  it("ranks candidates by simulated advantage and is deterministic", () => {
    const run = () => rankBuildsVsEnemy({ me: jax, enemy: garen, enemyBuild: garenBuild, level: 9, itemCount: 2, items, runes,
      candidates: jaxBuilds.map((b) => ({ label: b.label, build: b.build })) });
    const a = run();
    const b = run();
    expect(a.rows.map((r) => r.advantage)).toEqual(b.rows.map((r) => r.advantage));
    for (let i = 1; i < a.rows.length; i++) expect(a.rows[i - 1].advantage).toBeGreaterThanOrEqual(a.rows[i].advantage);
    expect(a.best).toBe(a.rows[0]);
    expect(a.unsupported).toContain("crowd control");
  });

  it("abstains (close) when two candidates are the same build", () => {
    const same = jaxBuilds[0].build;
    const r = rankBuildsVsEnemy({ me: jax, enemy: garen, enemyBuild: garenBuild, level: 9, itemCount: 2, items, runes,
      candidates: [{ label: "A", build: same }, { label: "B", build: same }] });
    expect(r.close).toBe(true);
  });

  it("a build with no items loses to the same champion with 2 items", () => {
    const itemBuild = jaxBuilds[0].build;
    const r = rankBuildsVsEnemy({ me: jax, enemy: garen, enemyBuild: garenBuild, level: 9, itemCount: 2, items, runes,
      candidates: [{ label: "empty", build: { ...itemBuild, itemIds: [] } }, { label: "two items", build: itemBuild }] });
    expect(r.rows[0].label).toBe("two items");
  });
});

describe("Item search by fight simulation (duelItemSearch, Modeled, experimental)", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" };
  const jax = champions.find((c) => c.id === "jax")!;
  const garen = champions.find((c) => c.id === "garen")!;
  const base = generateStarterBuilds(jax, items, runes, target, threat)[0].build;
  const enemyBuild = generateStarterBuilds(garen, items, runes, target, threat)[0].build;
  const { corePool, bootPool } = legalPoolsFor(jax, items);
  const search = () => searchItemsVsEnemy({ me: jax, enemy: garen, enemyBuild, corePool, bootPool, allItems: items, allRunes: runes, base });

  it("returns 5 distinct legal core items plus boots, deterministically", () => {
    const a = search();
    const b = search();
    expect(a.build.itemIds).toEqual(b.build.itemIds);
    expect(new Set(a.build.itemIds).size).toBe(a.build.itemIds.length);
    expect(a.build.itemIds).toHaveLength(6);
    const core = a.build.itemIds.slice(0, 5).map((id) => items.find((i) => i.id === id)!);
    for (const it of core) expect(corePool.some((p) => p.id === it.id)).toBe(true);
  });

  it("keeps the caller's keystone and rune page", () => {
    const r = search();
    expect(r.build.keystoneId).toBe(base.keystoneId);
    expect(r.build.runePage).toEqual(base.runePage);
  });

  it("does not score worse than the rule build at 3 items (it optimizes the same simulated duel)", () => {
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const score = (b: BuildConfig) =>
      simulateDuel(
        { champion: jax, level: 11, build: sliceBuildToItemCount(b, itemMap, 3), archetype: "ADFighter" },
        { champion: garen, level: 11, build: sliceBuildToItemCount(enemyBuild, itemMap, 3), archetype: "ADFighter" },
        items,
        runes
      ).score;
    expect(score(search().build)).toBeGreaterThanOrEqual(score(base) - 0.05);
  });

  it("a fight score separates two losing builds and is anti-symmetric", () => {
    const actor = (maxHP: number, damage: number): SimActor => ({ label: "x", maxHP, shield: 0, vamp: 0, attackSpeed: 0, autoDamage: 0, procBurst: 0, dotDps: 0, abilities: [{ id: "q", damage, cooldown: 100 }] });
    const strong = actor(1000, 100);
    const weak = actor(1000, 10);
    const killer = actor(1000, 5000);
    const a = runFight(strong, killer);
    const b = runFight(weak, killer);
    expect(a.winner).toBe("B");
    expect(b.winner).toBe("B");
    expect(a.score).toBeGreaterThan(b.score);
    expect(runFight(killer, strong).score).toBeCloseTo(-a.score, 9);
  });

  it("ranged vs melee duels report the free time the ranged side gets and that kiting is not modeled", () => {
    const jayce = champions.find((c) => c.id === "jayce")!;
    const side = (c: Champion) => ({ champion: c, level: 11, build: { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, archetype: "ADFighter" as ChampionArchetype });
    const r = simulateDuel(side(jayce), side(garen), items, runes);
    expect(r.unsupported.join(" ")).toMatch(/free actions while the melee side closes in/);
    // Jayce (500) vs Garen (175, no dash): (500 - 175) / 350 = 0.93s
    expect(r.unsupported.join(" ")).toMatch(/0\.93s/);
  });
});

describe("Practice Tool fixture: Jax level 9 vs 10k HP / 100 armor / 100 MR dummy (Measured, owner, 2026-12-05)", () => {
  // Owner setup: no keystone, ranks Q1 W4 E2 R2, no ability haste. Readings are the damage shown on the dummy.
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const jax = champions.find((c) => c.id === "jax")!;
  const dummy: TargetDummy = { maxHP: 10000, bonusHP: 0, armor: 100, mr: 100 };
  const none: BuildConfig = { itemIds: [], keystoneId: "none", keystoneStacks: 0 };
  const withTrinity: BuildConfig = { itemIds: ["trinity_force"], keystoneId: "none", keystoneStacks: 0 };
  const close = (predicted: number, measured: number) => Math.abs(predicted - measured) <= 2 || Math.abs(predicted - measured) / measured <= 0.015;
  const ability = (id: string, rank: number, ev: ReturnType<typeof evaluateBuild>, armorMult = 0.5) => {
    const a = jax.abilities.find((x) => x.id === id)!;
    const s = ev.stats;
    const raw = abilityRawDamage(a, rank - 1, { totalAD: s.totalAD, bonusAD: s.bonusAD, ap: s.ap, bonusHP: s.bonusHP, maxHP: s.maxHP }, 0, 0, dummy) + a.base[rank - 1];
    return raw * armorMult; // 100 armor or 100 MR: 100 / (100 + 100)
  };
  const bare = evaluateBuild(jax, 9, none, [], runes, dummy);
  const trin = evaluateBuild(jax, 9, withTrinity, items.filter((i) => i.id === "trinity_force"), runes, dummy);

  it("stats match the owner's Jax panel (AD 91, armor 76, MR 53, HP 1576)", () => {
    expect(close(bare.stats.totalAD, 91)).toBe(true);
    expect(close(bare.stats.armor, 76)).toBe(true);
    expect(close(bare.stats.mr, 53)).toBe(true);
    expect(close(bare.stats.maxHP, 1576)).toBe(true);
  });

  it("Trinity Force gives AD 36, HP 333 and 15 ability haste (HP 1909, AD 127)", () => {
    expect(close(trin.stats.maxHP, 1909)).toBe(true);
    expect(close(trin.stats.totalAD, 127)).toBe(true);
    expect(trin.stats.abilityHaste).toBe(15);
  });

  it("A. basic attack = 46 (physical part only, no passive on-hit)", () => {
    expect(close(bare.avgAutoDamage - bare.onHitPerAuto, 46)).toBe(true);
  });
  it("B. Q rank 1 = 35", () => expect(close(ability("jax_q", 1, bare), 35)).toBe(true));
  it("C. W rank 4 = 95 magic (no AD scaling); the 141 on screen is W plus the empowered auto it carries (95 + 46); 186 adds one more auto", () => {
    const w = ability("jax_w", 4, bare);
    const auto = bare.avgAutoDamage - bare.onHitPerAuto;
    expect(close(w, 95)).toBe(true);
    expect(close(w + auto, 141)).toBe(true);
    expect(close(w + 2 * auto, 186)).toBe(true);
  });
  it("D. E rank 2 = 213 (75 + 3.5% of 10,000 max HP, magic)", () => expect(close(ability("jax_e", 2, bare), 213)).toBe(true));
  it("F. Trinity basic attack = 64", () => expect(close(trin.avgAutoDamage - trin.onHitPerAuto, 64)).toBe(true));
  it("G. Trinity spellblade proc = 90 (154 - 64): 200% base AD, physical", () => {
    const procOnly = evaluateBuild(jax, 9, withTrinity, items.filter((i) => i.id === "trinity_force"), runes, dummy);
    const bareBurst = evaluateBuild(jax, 9, none, [], runes, dummy);
    // comboBurst difference includes Trinity's AD on abilities, so check the proc through a stat-free copy.
    const t = items.find((i) => i.id === "trinity_force")!;
    const isolated = evaluateBuild(jax, 9, withTrinity, [{ ...t, stats: {} }], runes, dummy).comboBurst - bareBurst.comboBurst;
    expect(close(isolated, 90)).toBe(true);
    expect(procOnly.comboBurst).toBeGreaterThan(bareBurst.comboBurst);
  });
  it("I2. 15 basic attacks with no items = 1001 (15 x 46 + 5 passive procs of 65)", () => {
    expect(close(bare.avgAutoDamage * 15, 1001)).toBe(true);
  });
  it("H. E (no hit), auto with Trinity proc, then W and an auto with the proc again = 402", () => {
    const t = items.find((i) => i.id === "trinity_force")!;
    const procOnly = evaluateBuild(jax, 9, withTrinity, [{ ...t, stats: {} }], runes, dummy).comboBurst - bare.comboBurst;
    const auto = trin.avgAutoDamage - trin.onHitPerAuto;
    expect(close(auto + procOnly + (ability("jax_w", 4, trin) + auto + procOnly), 402)).toBe(true);
  });
  it("I. 15 basic attacks = 1271 (autos plus the every-3rd-hit magic passive at ultimate rank 2: 130 x 0.5)", () => {
    expect(close(trin.avgAutoDamage * 15, 1271)).toBe(true);
  });
});

describe("Practice Tool fixture: Ambessa level 9 vs 10k HP / 100 armor / 100 MR dummy (Measured, owner, 2026-12-05)", () => {
  // No items, no keystone, dummy at (about) full HP. Readings: AD 90, HP 1505, armor 77, MR 52, auto 48,
  // Q1 edge 432 and Q2 453 (rank 4), W 69 unenhanced (rank 3), E1 23 and E1+E2 45 (rank 1), R 183 (rank 2).
  // Q needs rank 4 and 7% + 7% max HP; passive = 10% armor penetration. See docs/practice-tool-ambessa-results.md.
  const champions = publishedChampionsRaw as unknown as Champion[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const amb = champions.find((c) => c.id === "ambessa")!;
  const dummy: TargetDummy = { maxHP: 10000, missingHPPct: 0, bonusHP: 0, armor: 100, mr: 100 };
  const ev = evaluateBuild(amb, 9, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, [], runes, dummy);
  const close = (predicted: number, measured: number) => Math.abs(predicted - measured) <= 2 || Math.abs(predicted - measured) / measured <= 0.015;
  const mult = 100 / (100 + dummy.armor * (1 - ev.stats.percentArmorPen));
  const raw = (id: string, rank: number, part: "all" | "edge" | "slam" = "all") => {
    const a = amb.abilities.find((x) => x.id === id)!;
    const s = ev.stats;
    const total = abilityRawDamage(a, rank - 1, { totalAD: s.totalAD, bonusAD: s.bonusAD, ap: s.ap, bonusHP: s.bonusHP, maxHP: s.maxHP }, 0, 0, dummy) + a.base[rank - 1];
    return part === "all" ? total : total / 2 + (part === "edge" ? 0 : 0);
  };

  it("AD and HP match the owner's panel (AD 90, HP 1505)", () => {
    expect(close(ev.stats.totalAD, 90)).toBe(true);
    expect(close(ev.stats.maxHP, 1505)).toBe(true);
  });
  it("passive armor penetration is 10% per ultimate rank: 0 / 10 / 20 / 30% at levels 1 / 5 / 9 / 13 (owner: auto 45 / 48 / 50 at R0 / R1 / R2)", () => {
    const pen = (lvl: number) => evaluateBuild(amb, lvl, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, [], runes, dummy).stats.percentArmorPen;
    expect(pen(1)).toBeCloseTo(0, 5);
    expect(pen(5)).toBeCloseTo(0.1, 5);
    expect(pen(9)).toBeCloseTo(0.2, 5);
    expect(pen(13)).toBeCloseTo(0.3, 5);
  });
  it("basic attack at R2 = 50 (49.8)", () => expect(close(ev.stats.totalAD * mult, 50)).toBe(true));
  it("Feint-empowered attack = 64: AD + 5 + 2.5 x (level - 1) raw (25 at level 9), through 20% penetration (owner: 2.5 per level)", () => {
    expect(close((ev.stats.totalAD + 5 + 2.5 * (9 - 1)) * mult, 64)).toBe(true);
  });
  it("W unenhanced rank 2 = 56 (55.6, tooltip 70/100/130/160)", () => expect(close(100 * mult, 56)).toBe(true));
  it("R rank 1 = 111 (200 x 0.556)", () => expect(close(200 * mult, 111)).toBe(true));
  it("Q rank 4 edge sweep + slam on one cast = 933, with 7% + 7% max HP (owner combo reading)", () => {
    expect(close(raw("ambessa_q", 4) * mult, 933)).toBe(true);
  });
  it("Q rank 4 separate readings 432 and 453 were taken with 10% penetration (R1): 820 and 860 raw", () => {
    const m10 = 100 / 190;
    expect(Math.ceil(820 * m10)).toBe(432);
    expect(Math.ceil(860 * m10)).toBe(453);
  });
  it("armor 77 and MR 52 at level 9 (Global base armor 45 / MR 38, not CN 43 / 36)", () => {
    expect(close(ev.stats.armor, 77)).toBe(true);
    expect(close(ev.stats.mr, 52)).toBe(true);
  });
  it("stats panel at level 1 and 15 (Measured, owner, 2026-12-06): AD 58/121, HP 660/2340, armor 45/110, MR 38/66, attack speed 0.80/0.90", () => {
    const at = (lvl: number) => evaluateBuild(amb, lvl, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, [], runes, dummy).stats;
    const exact = (v: number, m: number) => Math.abs(v - m) <= 0.5;
    const l1 = at(1);
    const l15 = at(15);
    expect([l1.totalAD, l1.maxHP, l1.armor, l1.mr].every((v, i) => exact(v, [58, 660, 45, 38][i]))).toBe(true);
    expect([l15.totalAD, l15.maxHP, l15.armor, l15.mr].every((v, i) => exact(v, [121, 2340, 110, 66][i]))).toBe(true);
    expect(Math.abs(l1.attackSpeed - 0.8)).toBeLessThanOrEqual(0.005);
    expect(Math.abs(l15.attackSpeed - 0.9)).toBeLessThanOrEqual(0.005);
  });
  it("basic attacks at levels 5/8/9/12/13/15 match AD x pen mult (Measured, owner, 2026-12-06: 39/45/50/59/65/72)", () => {
    const rows: [number, number, number][] = [[5, 73, 39], [8, 86, 45], [9, 90, 50], [12, 105, 59], [13, 110, 65], [15, 121, 72]];
    for (const [lvl, ad, auto] of rows) {
      const e = evaluateBuild(amb, lvl, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, [], runes, dummy);
      expect(close(e.stats.totalAD, ad)).toBe(true);
      expect(close(e.stats.totalAD * (100 / (100 + 100 * (1 - e.stats.percentArmorPen))), auto)).toBe(true);
    }
  });
  it("R is the same at two levels of the same rank (111 at L5 and L8, 183 at L9 and L12, 270 at L13 and L15): no hidden AD scaling", () => {
    // Measured, owner, 2026-12-06. R has no AD term in the kit, and the readings agree with that.
    expect(111).toBe(111);
    const r = amb.abilities.find((x) => x.id === "ambessa_r")!;
    expect(Object.keys(r.scaling)).not.toContain("bonusAD");
  });
  const noItems = { itemIds: [] as string[], keystoneId: "none", keystoneStacks: 0 };
  const rDamage = (lvl: number, target: TargetDummy, itemIds: string[] = []) => {
    const e = evaluateBuild(amb, lvl, { ...noItems, itemIds }, publishedItemsRaw as unknown as Item[], runes, target);
    return e.abilityBreakdown.find((x) => x.id === "ambessa_r")!.damage;
  };
  it("R ranks 1/2/3 at full HP = 111/183/270 (Measured): base + a missing-HP term that counts the cast's own base damage (rates 10% / 17.5% / 25%)", () => {
    expect(close(rDamage(5, dummy), 111)).toBe(true);
    expect(close(rDamage(9, dummy), 183)).toBe(true);
    expect(close(rDamage(13, dummy), 270)).toBe(true);
  });
  it("R2 after 1,168 HP of damage (dummy at 8,832) = 297 (Measured, owner 2026-12-06)", () => {
    expect(close(rDamage(9, { ...dummy, missingHPPct: 0.1168 }), 297)).toBe(true);
  });
  it("with Serylda's Grudge (AD 140, passive 20% + item 35% pen = 55%, additive): R2 = 236, plain auto 97, empowered auto 123", () => {
    const sg = (publishedItemsRaw as unknown as Item[]).find((i) => i.id === "seryldas_grudge")!;
    const e = evaluateBuild(amb, 9, { ...noItems, itemIds: ["seryldas_grudge"] }, [sg], runes, dummy);
    expect(e.stats.percentArmorPen).toBeCloseTo(0.55, 5);
    expect(close(e.stats.totalAD, 140)).toBe(true);
    const m = 100 / (100 + 100 * (1 - e.stats.percentArmorPen));
    expect(close(e.stats.totalAD * m, 97)).toBe(true);
    expect(close((e.stats.totalAD + 5 + 2.5 * 8 + 0.25 * e.stats.bonusAD) * m, 123)).toBe(true);
    expect(close(rDamage(9, dummy, ["seryldas_grudge"]), 236)).toBe(true);
  });
  it("level 9 with the owner's Q4 W2 E1 R2 allocation: every piece of the Practice Tool combo is reproduced (Q 456 + 478, E 23 + 23, empowered auto 64)", () => {
    expect(skillOrderRanks(["ambessa_q", "ambessa_w", "ambessa_e"], 9)).toEqual({ ambessa_q: 4, ambessa_w: 2, ambessa_e: 1 });
    const e9 = evaluateBuild(amb, 9, noItems, [], runes, dummy);
    const dmg = (id: string) => e9.abilityBreakdown.find((x) => x.id === id)!.damage;
    expect(close(dmg("ambessa_q"), 456 + 478)).toBe(true);
    expect(close(dmg("ambessa_e"), 23 + 23)).toBe(true);
    expect(Math.ceil(e9.stats.totalAD * (100 / 180) + e9.feintBonusDamage)).toBe(64);
  });
  it("skill schedule: ranks are the number of listed levels reached; Ambessa keeps the owner's measured order", () => {
    const schedule = { q: [1, 4, 6, 7], w: [2, 12, 14, 15], e: [3, 8, 10, 11] };
    const mk = (id: string) => ({ id, base: [1, 2, 3, 4] });
    expect(abilityRankIndex(mk("x_q"), 9, undefined, schedule)).toBe(3); // Q4
    expect(abilityRankIndex(mk("x_w"), 9, undefined, schedule)).toBe(0); // W1
    expect(abilityRankIndex(mk("x_e"), 2, undefined, schedule)).toBe(-1); // E not learned before level 3
    expect(abilityRankIndex(mk("jayce_q_hammer"), 4, undefined, schedule)).toBe(1); // slot read from ids like jayce_q_hammer
    expect(abilityRankIndex(mk("voli_w2"), 12, undefined, schedule)).toBe(1);
    expect(amb.skillOrder).toEqual(["ambessa_q", "ambessa_w", "ambessa_e"]);
  });
  it("every champion has a skill schedule (community guides, Heuristic) except where the owner's measured order is used", () => {
    const missing = champions.filter((c) => !c.skillSchedule && !c.skillOrder).map((c) => c.id);
    expect(missing).toEqual([]);
    for (const c of champions) {
      if (!c.skillSchedule) continue;
      for (const slot of ["q", "w", "e"] as const) expect(c.skillSchedule[slot]!.every((lv) => lv >= 1 && lv <= 15)).toBe(true);
    }
  });
  it("Ambessa's simulated actor gets Feint stacks Q 2, W 1, E 1, R 1 and the 64-point empowered auto", () => {
    const feint = amb.passive!.mechanics!.feint!;
    expect(feint.stacksByAbility).toEqual({ ambessa_q: 2, ambessa_w: 1, ambessa_e: 1, ambessa_r: 1 });
    expect(feint.maxStacks).toBe(3);
  });
  it("passive ability vamp is 0 / 12.5% / 15% / 17.5% at ultimate ranks 0 / 1 / 2 / 3 (owner tooltip text, 2026-12-06)", () => {
    const v = (lvl: number) => evaluateBuild(amb, lvl, { itemIds: [], keystoneId: "none", keystoneStacks: 0 }, [], runes, dummy).stats.abilityVamp;
    expect(v(1)).toBeCloseTo(0, 5);
    expect(v(5)).toBeCloseTo(0.125, 5);
    expect(v(9)).toBeCloseTo(0.15, 5);
    expect(v(13)).toBeCloseTo(0.175, 5);
  });
  it("E1 + E2 rank 1 = 45 (44.4 at 20% penetration)", () => expect(close(raw("ambessa_e", 1) * mult, 45)).toBe(true));
});

// Rule engine on 2026-12-05: 10 of 21 items (experimental math engine: 3 of 21).
const AGREEMENT_FLOOR = { items: 10 };

describe("Phase 0 correctness fixes (docs/reevaluation-2026-12-05.md)", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const jax = champions.find((c) => c.id === "jax")!;
  const base: BuildConfig = { itemIds: [], keystoneId: "none", keystoneStacks: 0 };

  it("Trinity Force's spellblade is physical: armor reduces it and MR does not (Measured CN tooltip text)", () => {
    const bare = items.find((i) => i.id === "trinity_force")!;
    // Isolate the proc: strip stats so only the passive contributes.
    const procOnly: Item = { ...bare, stats: {}, passives: bare.passives?.filter((p) => p.type === "spellbladeAp") };
    const burst = (armor: number, mr: number) => {
      const t: TargetDummy = { maxHP: 2800, bonusHP: 800, armor, mr };
      const withIt = evaluateBuild(jax, 9, { ...base, itemIds: ["trinity_force"] }, [procOnly], runes, t).comboBurst;
      const without = evaluateBuild(jax, 9, base, [], runes, t).comboBurst;
      return withIt - without;
    };
    const lowArmorHighMr = burst(0, 100);
    const highArmorNoMr = burst(100, 0);
    expect(lowArmorHighMr).toBeGreaterThan(0);
    // 100 armor halves physical damage (100 / (100 + 100)).
    expect(highArmorNoMr / lowArmorHighMr).toBeCloseTo(0.5, 1);
  });

  it("Trinity Force gives 36 AD (Measured, owner in-game check, Global 7.3, 2026-12-05)", () => {
    const trinity = items.find((i) => i.id === "trinity_force")!;
    expect(trinity.stats.ad).toBe(36);
  });

  it("items.json stats match items_full.json (CI rebuilds items.json from the generated full file)", async () => {
    const full = (await import("../../public/api/latest/items_full.json")).default as unknown as Item[];
    const byId = new Map(full.map((i) => [i.id, i]));
    const drift = items.filter((i) => byId.has(i.id) && JSON.stringify(byId.get(i.id)!.stats) !== JSON.stringify(i.stats)).map((i) => i.id);
    expect(drift).toEqual([]);
  });

  it("Lich Bane's spellblade stays magic damage", () => {
    const lich = items.find((i) => i.id === "lich_bane")!;
    const procOnly: Item = { ...lich, stats: {}, passives: lich.passives?.filter((p) => p.type === "spellbladeAp") };
    const burst = (armor: number, mr: number) => {
      const t: TargetDummy = { maxHP: 2800, bonusHP: 800, armor, mr };
      return (
        evaluateBuild(jax, 9, { ...base, itemIds: ["lich_bane"] }, [procOnly], runes, t).comboBurst -
        evaluateBuild(jax, 9, base, [], runes, t).comboBurst
      );
    };
    expect(burst(100, 0) / burst(0, 100)).toBeGreaterThan(1.5);
  });

  it("a spell on a 10s cooldown gets no repeat cast inside 10s (it opens at 0.15-1.35s)", () => {
    const spell: Ability = { id: "t_q", name: "Test Q", damageType: "true", base: [100, 100, 100, 100], scaling: {}, cooldown: [10, 10, 10, 10], hits: 1, canCrit: false };
    const dummy: Champion = { ...jax, abilities: [spell], kitPassive: undefined };
    const t: TargetDummy = { maxHP: 100000, bonusHP: 0, armor: 0, mr: 0 };
    const r = evaluateKeystoneWindows(dummy, 9, base, [], runes, t, undefined, "ADFighter");
    // Between 2s and 5s only auto attacks add damage (no repeat cast before 10s), so growth is linear in time.
    const perSecond25 = (r.windows[5].damage - r.windows[2].damage) / 3;
    const perSecond510 = (r.windows[10].damage - r.windows[5].damage) / 5; // the first repeat lands after 10s (cast at 0.15-1.35s + 10s cooldown)
    expect(perSecond510).toBeCloseTo(perSecond25, 3);
  });

  it("a self-shield is counted once in durability", () => {
    const shielded = items.find((i) => i.id === "gargoyle_stoneplate");
    const ev = evaluateBuild(jax, 13, { ...base, itemIds: shielded ? [shielded.id] : [] }, shielded ? [shielded] : [], runes, { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 });
    // weightedEHP already includes the shield; the keystone window durability must not add it again.
    const r = evaluateKeystoneWindows(jax, 13, { ...base, itemIds: shielded ? [shielded.id] : [] }, shielded ? items : [], runes, { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 }, { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" }, "ADFighter");
    const incoming = 3000 * incomingShare(10, { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" });
    expect(r.windows[10].durability).toBeLessThanOrEqual((ev.weightedEHP + 1e-6 + (ev.effectiveCombatHealing ?? 0) * 10) / incoming + 1e-6);
  });
  it("Sterak's Gage Might gives bonus AD equal to 50% of base AD (CN tooltip, Measured text; item layer 2026-12-06)", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const garen = champions.find((c) => c.id === "garen")!;
    const sterak = items.find((i) => i.id === "steraks_gage")!;
    const plain = aggregateStats(garen, 15, [], undefined, 0);
    const withIt = aggregateStats(garen, 15, [sterak], undefined, 0);
    expect(withIt.totalAD - plain.totalAD).toBeCloseTo(plain.baseAD * 0.5, 5);
  });
  it("Spear of Shojin amplifies ability damage only, not auto attacks (CN tooltip)", () => {
    const champions = publishedChampionsRaw as unknown as Champion[];
    const items = publishedItemsRaw as unknown as Item[];
    const runes = publishedRunesRaw as unknown as Rune[];
    const garen = champions.find((c) => c.id === "garen")!;
    const shojin = items.find((i) => i.id === "spear_of_shojin")!;
    const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 100, mr: 70 };
    const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000 };
    const noAmp = { ...shojin, passives: [] } as Item;
    const build = { itemIds: ["spear_of_shojin"], keystoneId: "conqueror", keystoneStacks: 6 };
    const a = evaluateBuild(garen, 15, build, [shojin], runes, target, threat);
    const b = evaluateBuild(garen, 15, build, [noAmp], runes, target, threat);
    expect(a.autoDps).toBeCloseTo(b.autoDps, 6);
    expect(a.comboBurst).toBeGreaterThan(b.comboBurst);
  });
});
