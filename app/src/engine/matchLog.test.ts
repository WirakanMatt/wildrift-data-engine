/// <reference types="node" />

import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { clearDuplicateSeeds, loadMatchHistory, runDraftBacktest, saveMatchHistory, type LoggedMatch } from "./matchLog";
import { SEED_MATCHES } from "./seedMatches";
import type { Champion } from "./types";

afterEach(() => localStorage.clear());

it("prefers saved corrections, suppresses sample seeds, and persists deletion across API reloads", () => {
  const real: LoggedMatch = { ...SEED_MATCHES[0], id: "screenshot_first", source: "screenshot_ocr" };
  localStorage.setItem("wr_latest_match_log_import", JSON.stringify({ matches: [real] }));
  localStorage.setItem("wr_match_history_v1", JSON.stringify(SEED_MATCHES));
  expect(loadMatchHistory()).toEqual([real]);

  const corrected: LoggedMatch = { ...real, id: "manual_correction", source: "manual_json", durationMinutes: 16.4 };
  saveMatchHistory([corrected]);
  expect(loadMatchHistory()).toEqual([corrected]);
  saveMatchHistory([], corrected);
  expect(loadMatchHistory()).toEqual([]);
});

it("persists clearing the sample history", () => {
  expect(loadMatchHistory()).toHaveLength(SEED_MATCHES.length);
  clearDuplicateSeeds(loadMatchHistory());
  expect(loadMatchHistory()).toEqual([]);
});

it("evaluates the seed drafts including Renekton and the Kayn alias, and marks unresolved picks", () => {
  const champions = JSON.parse(readFileSync("public/api/latest/champions.json", "utf8")) as Champion[];
  const rows = runDraftBacktest(SEED_MATCHES, champions).rows;
  expect(rows).toHaveLength(SEED_MATCHES.length);
  expect(rows.find((row) => row.matchId.endsWith("renekton"))?.missingPicks).toBe(0);
  expect(runDraftBacktest(SEED_MATCHES.slice(0, 1), []).rows[0].missingPicks).toBe(10);
});
