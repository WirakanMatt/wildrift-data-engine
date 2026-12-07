import championsRaw from "../../public/api/latest/champions.json";
import itemsRaw from "../../public/api/latest/items.json";
import runesRaw from "../../public/api/latest/runes.json";
import { expect, it } from "vitest";
import {
  analyzeChampionKit,
  computeCounterTriangleContext,
  computeSlotWPAAnalysis,
  evaluateBuild,
  generateLanePurchasePlan,
  getChampionLevelTable,
  inferChampionArchetype,
} from "./calculator";
import {
  analyzeUserBuild,
  compareItemsForSlot,
  explainBuild,
  generateHybridComparison,
  generateStarterBuilds,
} from "./optimizer";
import type { Champion, Item, Rune, TargetDummy, ThreatProfile } from "./types";

// Golden snapshot of engine behavior. The refactor that splits calculator.ts and
// optimizer.ts must leave this file's snapshot byte-identical. Intentional
// engine changes must update the snapshot in the same commit, with a reason.

const champions = championsRaw as unknown as Champion[];
const items = itemsRaw as unknown as Item[];
const runes = runesRaw as unknown as Rune[];
const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
const threats: Record<string, ThreatProfile> = {
  balanced: { magicShare: 0.5, incomingBurst: 3000 },
  dive: { magicShare: 0.3, incomingBurst: 4600, enemyComposition: "DiveAssassin", hasCritCarries: true },
};

const r = (n: number): number => Math.round(n * 100) / 100;

it("matches the golden engine snapshot across the published roster", async () => {
  const out: Record<string, unknown> = {};
  for (const champion of champions) {
    const entry: Record<string, unknown> = {
      archetype: inferChampionArchetype(champion),
      kit: analyzeChampionKit(champion),
      level15: getChampionLevelTable(champion).slice(-1),
    };
    for (const [threatName, threat] of Object.entries(threats)) {
      const builds = generateStarterBuilds(champion, items, runes, target, threat);
      entry[threatName] = builds.map((b) => ({
        id: b.id,
        focus: b.focus,
        build: b.build,
        flex: b.flexPivots.map((p) => `${p.slotIndex}:${p.itemId}:${r(p.wpaDeltaPct)}`),
        eval: {
          comboBurst: r(b.evaluation.comboBurst),
          autoDps: r(b.evaluation.autoDps),
          weightedEHP: r(b.evaluation.weightedEHP),
          proj20: r(b.evaluation.projected20MinDamage),
          wpa: b.evaluation.wpa ? r(b.evaluation.wpa.wpaPoints) : null,
        },
      }));
      const first = builds[0];
      if (threatName === "balanced" && first) {
        const reeval = evaluateBuild(champion, 15, first.build, items, runes, target, threat);
        entry.reeval = {
          comboBurst: r(reeval.comboBurst),
          weightedEHP: r(reeval.weightedEHP),
          roleImpactGrade: reeval.roleImpactGrade,
          peelScore: r(reeval.peelScore),
          teamImpactScore: r(reeval.teamImpactScore),
        };
        entry.slot2 = compareItemsForSlot(champion, first.build, 1, items, runes, target, threat)
          .slice(0, 5)
          .map((c) => JSON.stringify(c).slice(0, 160));
        entry.slotWpa = JSON.stringify(
          computeSlotWPAAnalysis(champion, first.build, 2, items, runes, target, threat)
        ).slice(0, 400);
        entry.explain = explainBuild(champion, first.build, first.evaluation, target, threat, first.label);
        entry.analysis = JSON.stringify(
          analyzeUserBuild(champion, first.build, items, runes, target, threat)
        ).slice(0, 600);
      }
    }
    const hybrid = generateHybridComparison(champion, items, runes, target, threats.balanced);
    if (hybrid) {
      entry.hybrid = [hybrid.adBuild, hybrid.apBuild, hybrid.hybridBuild].map((b) => b.build);
    }
    out[champion.id] = entry;
  }

  const plans: Record<string, unknown> = {};
  for (const id of ["ahri", "darius", "jinx", "yuumi", "lee_sin"]) {
    const champion = champions.find((c) => c.id === id);
    const enemy = champions.find((c) => c.id === "garen") ?? null;
    if (!champion) continue;
    plans[id] = {
      triangle: computeCounterTriangleContext(champion, target, { ...threats.balanced, enemyLanerId: enemy?.id }),
      purchase: generateLanePurchasePlan(champion, enemy, generateStarterBuilds(champion, items, runes, target, threats.balanced)[0].build, items, { ...threats.balanced, liveGameState: "EvenOrAhead" }),
    };
  }
  out.__plans = plans;

  await expect(JSON.stringify(out, null, 1)).toMatchFileSnapshot("./__golden__/engine.golden.json");
}, 600_000);
