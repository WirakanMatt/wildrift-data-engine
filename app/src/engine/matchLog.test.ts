/// <reference types="node" />

import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { loadMatchHistory, runDraftBacktest, saveMatchHistory, type LoggedMatch, type MatchRole, type PlayerMatchRow } from "./matchLog";
import type { Champion } from "./types";

const roles: MatchRole[] = ["Solo", "Jungle", "Mid", "Duo", "Support"];
const fixture: LoggedMatch = {
  id: "test_match", playedAt: "2026-01-01", patch: "7.3g", queue: "Ranked",
  durationMinutes: 16, result: "WIN", blueScore: 20, redScore: 15,
  myTeam: "blue", myRole: "Solo", myChampionId: "renekton", source: "screenshot_ocr",
  players: ["renekton", "kayn", "ahri", "jinx", "lulu", "garen", "vi", "lux", "ezreal", "braum"].map<PlayerMatchRow>((championId, index) => ({
    team: index < 5 ? "blue" : "red", role: roles[index % 5],
    summonerName: `TestPlayer${index + 1}`, championId, isMe: index === 0,
    kills: 0, deaths: 0, assists: 0, gold: 0, damageDealt: 0,
    damageTaken: 0, healingAndShielding: 0, itemIds: [],
  })),
};

afterEach(() => localStorage.clear());

it("prefers saved corrections and persists deletion across import reloads", () => {
  localStorage.setItem("wr_latest_match_log_import", JSON.stringify({ matches: [fixture] }));
  expect(loadMatchHistory()).toEqual([fixture]);

  const corrected: LoggedMatch = { ...fixture, id: "manual_correction", source: "manual_json" };
  saveMatchHistory([corrected]);
  expect(loadMatchHistory()).toEqual([corrected]);
  saveMatchHistory([], corrected);
  expect(loadMatchHistory()).toEqual([]);
});

it("excludes legacy sample history", () => {
  localStorage.setItem("wr_match_history_v1", JSON.stringify([{ ...fixture, id: "seed_legacy", source: "seed" }]));
  expect(loadMatchHistory()).toEqual([]);
});

it("resolves the Kayn alias and marks unresolved picks", () => {
  const champions = JSON.parse(readFileSync("public/api/latest/champions.json", "utf8")) as Champion[];
  expect(runDraftBacktest([fixture], champions).rows[0].missingPicks).toBe(0);
  expect(runDraftBacktest([fixture], []).rows[0].missingPicks).toBe(10);
});
