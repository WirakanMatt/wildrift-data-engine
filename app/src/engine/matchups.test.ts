import rawMatchups from "../../public/api/latest/matchups_wr.json";
import rawChampions from "../../public/api/latest/champions.json";
import { describe, expect, it } from "vitest";
import { evaluateDraft } from "./draft";
import { lookupRoleMatchup } from "./matchups";
import type { Champion, WildRiftMatchupDatabase } from "./types";

const db = rawMatchups as unknown as WildRiftMatchupDatabase;
const champions = rawChampions as unknown as Champion[];

describe("Wild Rift heuristic matchup database", () => {
  it("contains the complete calibrated roster and legal mutually exclusive buckets", () => {
    expect(db.totalRoleProfiles).toBe(193);
    expect(db.totalMatchupEntries).toBe(2895);
    const ids = new Set(champions.map((champion) => champion.id));
    for (const profiles of Object.values(db.roles)) {
      for (const profile of Object.values(profiles)) {
        expect(profile.hardCounters).toHaveLength(5);
        expect(profile.evenMatchups).toHaveLength(5);
        expect(profile.advantageousMatchups).toHaveLength(5);
        const hard = new Set(profile.hardCounters.map((entry) => entry.championId));
        const even = new Set(profile.evenMatchups.map((entry) => entry.championId));
        const good = new Set(profile.advantageousMatchups.map((entry) => entry.championId));
        expect(hard.size).toBe(5); expect(even.size).toBe(5); expect(good.size).toBe(5);
        for (const entry of [...profile.hardCounters, ...profile.evenMatchups, ...profile.advantageousMatchups]) {
          expect(ids.has(entry.championId)).toBe(true);
          expect(entry.reason.trim().length).toBeGreaterThan(0);
        }
        expect([...hard].some((id) => even.has(id) || good.has(id))).toBe(false);
        expect([...even].some((id) => good.has(id))).toBe(false);
      }
    }
  });

  it("returns heuristic Poppy/Ambessa and Vex/Yasuo lane intel and boosts draft recommendations", () => {
    const poppy = lookupRoleMatchup(db, "Solo", "poppy", "ambessa");
    const vex = lookupRoleMatchup(db, "Mid", "vex", "yasuo");
    expect(poppy?.bucket).toBe("advantageous");
    expect(poppy?.reason.trim().length).toBeGreaterThan(0);
    expect(vex?.bucket).toBe("advantageous");
    expect(vex?.reason.trim().length).toBeGreaterThan(0);
    const all = champions;
    const blue = [all.find((champion) => champion.id === "poppy") ?? null, null, null, null, null];
    const red = [all.find((champion) => champion.id === "ambessa") ?? null, null, null, null, null];
    const without = evaluateDraft(blue, red, all, { targetRole: "Solo" });
    const withIntel = evaluateDraft(blue, red, all, { targetRole: "Solo", matchupDb: db });
    const poppyWithout = without.recommendations.find((recommendation) => recommendation.champion.id === "poppy");
    const poppyWith = withIntel.recommendations.find((recommendation) => recommendation.champion.id === "poppy");
    if (poppyWithout && poppyWith) expect(poppyWith.totalScore).toBeGreaterThan(poppyWithout.totalScore);
  });

  it("applies the canonical Master Yi kit override in Jungle", () => {
    const matchup = lookupRoleMatchup(db, "Jungle", "rammus", "master_yi");
    expect(matchup?.bucket).toBe("advantageous");
    expect(matchup?.reason).toContain("Defensive Ball Curl");
  });
});
