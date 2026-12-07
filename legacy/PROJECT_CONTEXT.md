# Wild Rift Data Engine — Complete Project Context

**Repository:** `https://github.com/WirakanMatt/wildrift-data-engine`  
**Live App (GitHub Pages):** `https://WirakanMatt.github.io/wildrift-data-engine/`  
**Local Path:** `/Users/matheusproenca/wildrift-data-engine`  
**Verified Baseline:** `main` @ `e637799` (60/60 Vitest tests passing · 0 `oxlint` warnings · Vite build green, 476 kB main chunk)

> **Newer state (2026-12-05):** this file is the project background and venture plan, written at baseline `e637799`. For the current code state, open flaws and rules, read `HANDOFF.md` first, then `docs/AI-UPDATE-2026-12-05.md`.

> **Corrections (added during Step 1 review, see `HANDOFF.md`):**
> - Base crit: the engine already uses `BASE_CRIT_MULTIPLIER = 2.0` (`calculator.ts:97`). `overrides.json:5` (`1.75`) is only copied into `meta.json` and nothing reads it, so it is a stale label, not a math bug.
> - Git history still contains the removed `match_log.json` and 12 screenshots (`b1208dc`, `c9e2b84`); a history rewrite is pending owner approval.

---

## 1. Mission & Venture Strategy (Launching New Ventures Class)
This project is pivoting from a personal Wild Rift theorycrafting tool into an ethical, ad-free, transparent community product for a **Launching New Ventures** class.

### Core Product Principle: "Honest by Construction" (The Evidence Ladder)
Competitors (WildRiftFire, WR-META, WildRiftCore) rely on ad-heavy pages, static tier lists, or opaque numbers. Because public CN stats are scrapable by anyone, **radical transparency and future personal calibration** are the defensible moat. Every number in the app carries one of three explicit badges:
1. **Measured:** Observed data with explicit source and date (e.g., `CN Diamond+ · statDate`).
2. **Modeled:** Deterministic combat math computed from game stats with the formula 1 tap away (`Verified Kit` vs. `Estimated Kit` marked with `~`).
3. **Heuristic:** Strategic rules labeled qualitatively (`Clear / Slight / Even` draft edge; `Strong / Even / Risky` matchup) — never disguised as fake-precise `% WR` or `% WPA`.

### 9-Box Lean Canvas Summary
- **Problem:** Static/stale guides ignore enemy comps and game state; competitors gate features behind ads/paywalls; mobile players have ~20 seconds in champ select and Wild Rift has no public Match-V5 API.
- **Customer Segments:** Early adopters = ranked Wild Rift grinders (Emerald–Sovereign) on mobile. Expansion = YouTube/TikTok creators (free acquisition via embeddable cards) and amateur coaches (Phase 2).
- **Unique Value Proposition:** One defensible pick, first-back buy, boots call, 2-item core, and legal full rune page in **15 seconds** — mobile-first, offline-ready, zero ads, 100% transparent.
- **Revenue Model (Ethical & Riot-Policy Aligned):**
  - **Free Forever:** Quick Pick, Draft Advisor, core build/rune math.
  - **Creator Kits (Free Acquisition):** Shareable/embeddable build & patch cards.
  - **Grinder Pro ($3–5/mo):** Cloud match history, server-side OCR import, personal calibration.
  - **Coach Seat ($15–25/mo, Phase 2):** Student rosters & shareable review links.
- **Beta Validation Strategy (Zero Backend First):** Use a 15–25 tester beta with a **Fake-Door "Pro" tab**, a **$3 refundable pre-order / founding waitlist**, and **Concierge Calibration** (testers send 3–5 post-game screenshots; founder runs `pipeline/import_match_screenshots.py` locally and returns a personal report) before building Auth/Postgres/Cloud OCR.
- **Beta Success Thresholds:** Median time-to-answer `<= 15s`; `>= 10/15` use Quick Pick 3+ times in 14 days; `>= 40%` click Pro fake-door; `>= 40%` "very disappointed" if removed; `>= 3/15` pre-commit.

---

## 2. Technical Architecture & Data Rules

### `/pipeline` (Python 3.12 · `pipeline/.venv` · `httpx`)
- **Data Sources:** Public Tencent CN endpoints (`hero_list.js`, `hero/{id}.js`, `equip.js`, `rune.js`, CN Diamond+ rank stats) merged with `pipeline/overrides.json` and `pipeline/cn_en_dictionary.py`. *(Honest note: Tencent's terms are separate from Riot's; never scrape third-party Western guide sites—all scrapers were deleted in Sprint 1.)*
- **CN Fixed-Point Scaling Rules:** Core champion/item flat stats are fixed-point integers divided by `10,000`; `cd` is unscaled; `attackspeed` and `attackspeedperlevel` divide by `100`.
- **Key Scripts:**
  - `fetch_cn.py`: Explicit execution order (`build_static_api()` -> `build_presets` -> `build_matchups_json`), zero `atexit` hooks, records `cnFetchOk` and `cnStatDate` in `meta.json`.
  - `build_presets.py`: Emits 289 `"Engine baseline"` presets across 144 champions.
  - `build_matchups_json.py`: Exports 193 champion-role profiles × 15 matchups = 2,895 matchups (`lee_sin`, `dr_mundo`, `master_yi` canonical IDs asserted).
  - `import_match_screenshots.py`: Local RapidOCR + OpenCV CLI. **Parked as an internal/concierge R&D tool** (not public SaaS-ready).
- **Legal Hard Boundary:** Never decompile, extract, or import Wild Rift APK/IPA binaries, client code, or game memory.

### `/app` (Vite + React + TypeScript + Vitest + `oxlint`)
- **Pure Math Engine (`app/src/engine/`):** No React imports allowed.
  - `calculator.ts` (~3,039 lines): Stat aggregation, Wild Rift resistance order (`Flat Reduction -> % Reduction -> % Pen -> Flat Pen`), combat evaluation, `synthesizeArchetypeAbilities` (used by 126/144 champions).
  - `optimizer.ts` (~5,061 lines): Stage-scaled slot optimizer (Lv 7 / 10 / 12 / 15), item legality & unique-group locks (`last_whisper`, `void_pen`, `spellblade`, `immolate`, `support_quest`, `rangedOnly`), and full legal RunePage generator (validated 0 illegal pages across all 576 champion × strategy combinations).
  - `draft.ts`, `draftEvaluator.ts`, `taxonomy.ts`, `matchups.ts`: 5v5 Draft Advisor, early archetype inference, 4-factor pick scoring, Combat/Comp Triangles.
- **UI (`app/src/components/` & `app/src/App.tsx`):**
  - `QuickPick.tsx`: Default mobile-first home screen (44px touch targets, remembered role, enemy laner icon grid, top 3 picks, First Back + Boots + 2 Core Items + Full Legal Rune Page, Ahead/Even/Behind toggle, tap-to-expand "Why this works", 1-tap "Used it / Ignored it" saved to `wr_quickpick_feedback_v1`).
  - `App.tsx`: Switches between **Quick Pick (Default)** and **Advanced Lab** (lazy-loading 6 heavy panels via `React.lazy`). Renders Riot Games non-endorsement footer.
  - `public/manifest.webmanifest` & `public/sw.js`: Offline-capable PWA caching `./api/latest/*` via stale-while-revalidate.

---

## 3. Completed Milestones (Live on `main`)
1. **P0 Stop-Ship Cleanup (`407d2cc`):** Removed personal `match_log.json` and screenshots from working tree/`dist`, fixed `fetch_cn.py` execution order, added Riot non-endorsement footer, updated `<title>`.
2. **Sprint 1 — Data Hygiene, Truth-in-Labeling & Legal Runes (`1681cae`):** Deleted third-party scrapers and `seedMatches.ts`; pruned `presets.json` to `"Engine baseline"` only; fixed canonical matchup IDs; added `EvidenceBadge.tsx`; fixed all 53/576 illegal rune pages (including Shadow Kayn).
3. **Sprint 2 — 15-Second Mobile Quick Pick + PWA (`e637799`):** Built `QuickPick.tsx` as default home, lazy-loaded Advanced Lab, fixed Draft -> Optimizer role handoff, fixed search-on-keystroke re-renders, added PWA manifest + service worker.

---

## 4. Confirmed Technical Flaws & 5-Step Roadmap

### Confirmed Flaws in Code
- **Oversized Files:** `optimizer.ts` (5,061 lines), `calculator.ts` (3,039 lines), `calculator.test.ts` (4,318 lines) — must be modularized before the engine rewrite to prevent multi-AI edit collisions.
- **Patch 7.3 Rules Drift:** Attack speed cap is still `2.5` (`calculator.ts:1830`, `:3022`) instead of Patch 7.3's `3.0`; `overrides.json:5` still has `1.75` base crit instead of `2.0`.
- **Benchmark Arena Bug:** "1-Item Burst" and "2-Item Burst" columns pass the full 6-item `preset.build` (`BenchmarkArenaPanel.tsx:92-93`) instead of slicing the inventory.
- **Flaw 1 — Conqueror / Ice Overlord Monopoly:** `defaultRuneTemplate()` (`optimizer.ts:3097`, `:4024`) locks the keystone *before* optimizing items. Additionally, `calculator.ts` evaluates Conqueror near full stacks in a single snapshot and adds Ice Overlord's 2.5s burst resists permanently to `weightedEHP`.
- **Flaw 2 — Static Enemy Burst:** `incomingBurst` is hardcoded at `2800` (`draftEvaluator.ts:626`) and blended into a single physical/magic ratio without separating lane-phase vs. 5v5 threat, burst vs. sustained DPS, or true damage / % HP shred.
- **Flaw 3 — Ability Kits:** 126/144 champions have empty ability arrays; for the 18 verified kits, all spells fire at Level 1 and cap at rank index 3.

### Agreed 5-Step Execution Order
1. **Step 1 (`docs/multi-ai-setup`):** Add `CLAUDE.md`, `README.md`, `HANDOFF.md`, and `PROJECT_CONTEXT.md`; inspect Git history for old `match_log`/screenshot commits and grep `baseCritMultiplier`.
2. **Step 2 (Modularization):** Split `optimizer.ts` and `calculator.ts` into clean, focused modules while keeping all 60+ Vitest tests green.
3. **Step 3 (Patch 7.3 Rules Slice):** Fix crit (`2.0`), AS cap (`3.0`), Benchmark Arena 1-Item/2-Item inventory slicing, and Level-1 ability unlocks.
4. **Step 4 (Engine Rewrite — Flaw 1 & Flaw 2):** Run a 3-AI spec bake-off (Claude + Gemini + ChatGPT) for **Keystone + 3-Item Co-Optimization across 2s/5s/10s combat windows + reactive minor runes**, then implement Flaw 1 and the Lane vs. 5v5 Threat Split (Flaw 2).
5. **Step 5 (Sprint 3 Beta Launch):** Add Fake-Door "Pro" tab, Concierge Calibration CTA, and JSON payload diet (minified JSON, drop duplicate `*_full.json`, split `matchups_wr.json` by lane).

---

## 5. Multi-AI Workflow & Guardrails
- **One writer per branch** (never edit the same branch from two AIs simultaneously).
- **Tests decide disputes** (`cd app && npm test && npm run lint && npm run build`).
- **Role Split:** Claude Code (primary coder + spec drafter), Gemini (proofreader, diff reviewer, multimodal/math challenger), ChatGPT/Codex (challenger + business/class pitch work).