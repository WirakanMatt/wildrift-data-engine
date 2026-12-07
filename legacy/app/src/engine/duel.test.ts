import publishedChampionsRaw from "../../public/api/latest/champions.json";
import publishedItemsRaw from "../../public/api/latest/items.json";
import publishedRunesRaw from "../../public/api/latest/runes.json";
import ranksRaw from "../../public/api/latest/meta_ranks.json";
import { describe, expect, it } from "vitest";
import { inferChampionArchetype } from "./calc/archetype";
import { duel, type DuelSide } from "./calc/duel";
import { getSubclassMatchup } from "./taxonomy";
import { generateStarterBuilds } from "./optimize/generateStarterBuilds";
import type { Champion, Item, Rune, TargetDummy } from "./types";

const champions = publishedChampionsRaw as unknown as Champion[];
const items = publishedItemsRaw as unknown as Item[];
const runes = publishedRunesRaw as unknown as Rune[];
const target: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 130, mr: 85 };
const champ = (id: string) => champions.find((c) => c.id === id)!;
const side = (c: Champion, level = 15, itemCount = 6): DuelSide => {
  const build = generateStarterBuilds(c, items, runes, target, { magicShare: 0.5, incomingBurst: 2800 })[0].build;
  return { champion: c, level, build: { ...build, itemIds: build.itemIds.slice(0, itemCount) }, archetype: inferChampionArchetype(c) };
};

describe("Duel model and counter audit (docs/counter-audit.md)", () => {
  it("is antisymmetric and deterministic", () => {
    const a = side(champ("darius"));
    const b = side(champ("ahri"));
    const ab = duel(a, b, items, runes);
    const ba = duel(b, a, items, runes);
    expect(ab.advantage).toBeCloseTo(-ba.advantage, 9);
    expect(duel(a, b, items, runes)).toEqual(ab);
    for (const w of [2, 5, 10] as const) {
      expect(ab.fractionA[w]).toBeGreaterThanOrEqual(0);
      expect(ab.fractionA[w]).toBeLessThanOrEqual(1);
    }
  });

  it("a champion with more finished items beats the same champion with fewer", () => {
    const full = side(champ("jax"), 15, 6);
    const partial = side(champ("jax"), 15, 2);
    expect(duel(full, partial, items, runes).advantage).toBeGreaterThan(0);
  });

  it("a higher level beats the same build at a lower level", () => {
    expect(duel(side(champ("garen"), 15), side(champ("garen"), 9), items, runes).advantage).toBeGreaterThan(0);
  });

  it("Solo lane: modeled duels vs the hand-written subclass counter rules (Heuristic baseline, not truth)", () => {
    const utility = new Set(["Enchanter", "Catcher", "Warden", "Vanguard"]);
    const ids = (ranksRaw as { rows: Array<{ championId: string; lane: string; rankTier: string }> }).rows
      .filter((r) => r.lane === "Solo" && r.rankTier === "diamond_plus")
      .map((r) => r.championId);
    const sides = ids.map((id) => champions.find((c) => c.id === id)).filter((c): c is Champion => Boolean(c)).map((c) => side(c, 15, 6));
    let agree = 0;
    let total = 0;
    for (let i = 0; i < sides.length; i++) {
      for (let j = i + 1; j < sides.length; j++) {
        const a = sides[i].champion;
        const b = sides[j].champion;
        if (utility.has(a.subclass ?? "") || utility.has(b.subclass ?? "")) continue;
        const rule = getSubclassMatchup(a, b).weight;
        if (Math.abs(rule) < 0.5) continue;
        total += 1;
        if ((rule > 0) === (duel(sides[i], sides[j], items, runes).advantage > 0)) agree += 1;
      }
    }
    expect(total).toBeGreaterThan(100);
    // Baseline 2026-12-05: Solo 49.9% of damage-vs-damage pairs; all lanes 58% (a coin flip is 50%).
    // This floor only catches regressions; it does not say the model or the rules are right.
    // No observed matchup data exists yet (docs/counter-audit.md).
    expect(agree / total).toBeGreaterThanOrEqual(0.45);
  }, 120000);
});
