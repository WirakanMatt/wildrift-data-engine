# Wild Rift Data Engine

A transparent, ad-free Wild Rift build and draft helper. Live app: https://WirakanMatt.github.io/wildrift-data-engine/

## What it is
- **Quick Pick (default, mobile-first PWA):** choose your role and enemy laner, get top picks, first back, boots, a 2-item core, and a legal full rune page in about 15 seconds. Works offline after first load.
- **Advanced Lab (optional toggle, lazy-loaded):** Draft Advisor, Benchmark Arena, Combat/Comp Triangles, meta stats, match log, and champion scaling.

## Honest by construction
Every number is tagged on an Evidence Ladder:
- **Measured:** observed data with source and date.
- **Modeled:** deterministic combat math from game stats. `Verified Kit` vs `Estimated Kit (~)`.
- **Heuristic:** strategic rules, shown qualitatively (never as fake-precise win rates).

Known limits are tracked in [`HANDOFF.md`](HANDOFF.md). New AI joining? Start with [`docs/AI-UPDATE-2026-12-05.md`](docs/AI-UPDATE-2026-12-05.md). Requests to other AIs live in `docs/ai-tasks/`; Practice Tool results in `docs/practice-tool-*.md`.

## Repo layout
- `app/`: Vite + React + TypeScript frontend. `src/engine/` is pure math, `src/components/` is UI, `public/api/latest/` is the static JSON API.
- `pipeline/`: Python 3.12 data pipeline that fetches public Tencent CN endpoints and merges hand-verified `overrides.json`.

## Commands
Frontend (from `app/`):
```bash
npm ci
npm test        # Vitest
npm run lint    # oxlint
npm run build   # tsc -b && vite build
npm run dev     # local dev server
```
Pipeline (from `pipeline/`, Python 3.12):
```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python fetch_cn.py
```
Quality gate before merging: `cd app && npm test && npm run lint && npm run build`.

## Data sources and legal notes
- Stats come from **public Tencent CN endpoints** (CN Diamond+ ranked data), official Riot patch notes, and manual Practice Tool checks. The CN data is publicly reachable but is a third party's service; its terms are not Riot's, so treat it as best-effort and attribute it.
- The project never decompiles, extracts, or reads Wild Rift client code, APK contents, or memory.
- This project is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and Wild Rift are trademarks or registered trademarks of Riot Games, Inc.

## Working with AI assistants
See [`CLAUDE.md`](CLAUDE.md) (also mirrored in `AGENTS.md` / `GEMINI.md`) for guardrails and multi-AI handoff rules.
