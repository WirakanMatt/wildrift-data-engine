# Multi-AI Workflow: Antigravity IDE + Claude Code + Codex

**Effective:** 2026-12-06  
**Applies to:** Claude Code (`claude`), Antigravity IDE (Gemini), and Codex (`codex`)  
**Workspace:** `/Users/matheusproenca/wildrift-data-engine`

This document defines how we coordinate all AIs inside **Antigravity IDE** using our shared local filesystem—without MCP AI-to-AI bridges or manual copy-pasting. All standing guardrails in `CLAUDE.md`, `GEMINI.md`, and `HANDOFF.md` remain in full effect.

---

## 1. Workspace Setup (No MCP AI-to-AI Bridges)
- **Single workspace:** The owner runs **Antigravity IDE** opened to `/Users/matheusproenca/wildrift-data-engine`.
- **Where each AI lives:**
  - **Claude Code:** Runs in **Integrated Terminal Tab 1** (`claude`) at the repo root.
  - **Antigravity (Gemini):** Runs in the **Antigravity IDE Agent Panel** (with editor diff view and browser preview).
  - **Codex:** Runs in **Integrated Terminal Tab 2** (`codex`) when needed for narrow reviews.
- **No automated agent-to-agent calls:** Do **not** configure or use MCP servers to chain Claude, Antigravity, and Codex together. Keep orchestration manual and file-based (`CLAUDE.md` rule 8 & 9).
- **Point, don't paste:** Because every AI reads the same local repo, handoffs happen by pointing to file paths on disk (e.g., `HANDOFF.md`, `docs/ai-tasks/...`, `docs/ai-reports/...`) rather than pasting long prompts or code into chat.

---

## 2. Claude's Role: Primary Brains + Engine Writer
Claude is the **lead architect ("Brains") and primary code writer** for core engine math and specs.

**Claude owns:**
1. **Architecture & Specs:** Designing slices and writing concise specs in `docs/` before major changes.
2. **Core Engine (`app/src/engine/`):** Implementing pure combat math, `fightSim.ts`, optimizer logic, and Vitest tests (`app/src/engine/calculator.test.ts` and golden tests).
3. **Task File Authoring:** Whenever input or review is needed from Antigravity/Gemini or Codex, Claude writes a focused task file at `docs/ai-tasks/YYYY-MM-DD-<ai>-<topic>.md` (using `docs/ai-tasks/TEMPLATE.md`) and tells the owner the exact path.
4. **Verification & Integration:** Verifying every finding from Gemini or Codex against the actual code and tests before applying changes, then updating `HANDOFF.md` at the end of every slice.

---

## 3. Division of Labor Across the Team

| AI | Role | Primary Responsibilities |
| :--- | :--- | :--- |
| **Claude Code** | **Brains + Engine Writer** | Specs, `app/src/engine/` math & simulator, Vitest tests, writing `docs/ai-tasks/` files, updating `HANDOFF.md`. |
| **Antigravity (Gemini)** | **Challenger + Proofreader + Bulk Builder** | Attacking Claude's specs before coding, reviewing `git diff` against `HANDOFF.md` & the Evidence Ladder, `/pipeline` Python scripts (e.g., `hero_rank_list_v2`), bulk `overrides.json` audits, and `QuickPick.tsx` UI/browser checks. |
| **Codex** | **Targeted Reviewer (Tie-Breaker)** | Narrow, single-file or diff-only math/logic audits (never open-ended multi-hour specs). |
| **ChatGPT** | **Venture & Business** | Launching New Ventures class deliverables (Lean Canvas, waitlist copy, beta outreach). |

---

## 4. Standard Slice Loop
1. **Plan (Claude):** Read `HANDOFF.md`. Propose the slice in plain English. For major engine changes, write a short spec or task file for Gemini to challenge before coding.
2. **Implement (One Writer Only):**
   - Engine/math slice → **Claude** edits and runs `cd app && npm test && npm run lint && npm run build`.
   - Pipeline/UI/bulk-audit slice → **Claude** writes a task file in `docs/ai-tasks/` and hands off to **Antigravity (Gemini)** as the sole writer for that slice.
3. **Independent Review (Different Model):**
   - Whatever model wrote the diff, a **different model** reviews `git diff` against the spec, Evidence Ladder (`Measured` / `Modeled` / `Heuristic`), and tests.
   - Review output is saved to `docs/ai-reports/`.
4. **Resolve & Wrap Up (Claude):**
   - Verify reviewer findings against the code (tests decide disputes).
   - Apply valid fixes, re-run the quality gate, update `HANDOFF.md`, and provide a plain-English end-of-work summary.
   - Commit locally if appropriate, but **never `git push`** without the owner's explicit approval.

---

## 5. Non-Negotiable Guardrails (Reminder)
- **One writer per branch** (`main` unless otherwise instructed).
- **Quality gate:** `cd app && npm test && npm run lint && npm run build` must be green before wrapping up.
- **Evidence Ladder:** Every Wild Rift number is labeled `Measured`, `Modeled`, or `Heuristic`. Never invent or fit numbers without a tooltip or Practice Tool reading.
- **No APK / client / memory extraction** and **no private data** committed (`match_log.json`, screenshots, `.env`).
- **Owner approval required** for `git push`, git history rewrites, or deleting non-regenerable data.

---

## 6. Immediate Action for Claude
When you receive this file:
1. Confirm you understand your role as **Primary Brains + Engine Writer** in the Antigravity IDE workflow.
2. Check if `CLAUDE.md` and `GEMINI.md` need a short reference to `docs/ai-workflow-antigravity-ide.md` (keep both files in sync).
3. Wait for the owner to pick the next priority from `HANDOFF.md` (`hero_rank_list_v2`, real enemy damage split, or CC/range in `fightSim.ts`).