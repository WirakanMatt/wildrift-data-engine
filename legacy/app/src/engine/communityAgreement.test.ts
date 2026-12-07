import { describe, expect, it } from "vitest";
import publishedChampionsRaw from "../../public/api/latest/champions.json";
import publishedItemsRaw from "../../public/api/latest/items.json";
import publishedRunesRaw from "../../public/api/latest/runes.json";
import community from "./data/community_builds.json";
import { generateStarterBuilds } from "./optimizer";
import type { Champion, Item, Rune, TargetDummy, ThreatProfile } from "./types";

/**
 * Option 3 of docs/build-math-options.md: community builds (WildRiftFire, owner-authorized, Heuristic opinion) are LABELS
 * that check the math, never the truth. The floors below are today's numbers; raise them when the model improves.
 * Report with the per-class split and the most over- and under-picked items: docs/build-agreement.md.
 */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const BOOT = /boots|treads|greaves|steelcaps|shoes|swiftness|advance|crushers/;

describe("Agreement with community builds (Heuristic labels)", () => {
  const champions = publishedChampionsRaw as unknown as Champion[];
  const items = publishedItemsRaw as unknown as Item[];
  const runes = publishedRunesRaw as unknown as Rune[];
  const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
  const threat: ThreatProfile = { magicShare: 0.5, incomingBurst: 3000, enemyComposition: "Balanced" };
  const byName = new Map(items.map((i) => [norm(i.name), i.id]));
  const toId = (n: string) => byName.get(norm(n)) ?? [...byName.entries()].find(([k]) => k.startsWith(norm(n)) || norm(n).startsWith(k))?.[1];
  const labels = (community as unknown as { champions: Record<string, { slug: string; final: string[]; core: string[] }> }).champions;

  const agreement = (engine: "rules" | "math") => {
    let hit = 0;
    let total = 0;
    let covered = 0;
    for (const c of champions) {
      const entry = labels[norm(c.name)] ?? labels[norm(c.id)] ?? Object.values(labels).find((v) => norm(v.slug).startsWith(norm(c.id.split("_")[0])));
      if (!entry) continue;
      covered++;
      const wanted = entry.final.map(toId).filter((x): x is string => !!x && !BOOT.test(x));
      const mine = generateStarterBuilds(c, items, runes, target, threat, undefined, undefined, { engine })[0].build.itemIds.filter((x) => !BOOT.test(x));
      hit += mine.filter((x) => wanted.includes(x)).length;
      total += Math.min(5, wanted.length);
    }
    return { covered, rate: hit / total };
  };

  it("all 144 champions have a community build to compare with", () => {
    expect(agreement("rules").covered).toBe(144);
  });
  it("rule engine overlap with community final builds (non-boot items) stays at or above 38% (Wild Rift Core labels 2026-12-06: 281/720 = 39.0%)", () => {
    expect(agreement("rules").rate).toBeGreaterThanOrEqual(0.38);
  }, 120_000);
  it("pure-math engine overlap stays at or above 17% (Wild Rift Core labels 2026-12-06: 130/720 = 18.1%)", () => {
    expect(agreement("math").rate).toBeGreaterThanOrEqual(0.17);
  }, 120_000);
});
