# Wild Rift Data Engine — Agent Rules & Project Map

## Architecture
- `/pipeline`: Python 3.12 (`pipeline/.venv`, `httpx`) fetching Tencent CN endpoints (`hero_list.js`, `hero/{id}.js`, `equip.js`, `rune.js`) and merging with `pipeline/overrides.json` + `pipeline/cn_en_dictionary.py`.
  - Core CN champion/item flat stats are fixed-point integers scaled by `10,000` (`cd` is unscaled; `attackspeed`/`attackspeedperlevel` divide by `100`).
  - Run order: `parse_cn_champions.py --cache` -> `parse_cn_items.py` -> `parse_cn_runes.py` -> `fetch_cn.py`.
- `/app`: Vite + React + TypeScript + Vitest (`app/src/engine/` for pure math, `app/src/components/` for UI, `app/public/api/latest/` for static JSON API).
  - Verification command: `cd app && npm test && npm run lint && npm run build`.

## Guardrails
- Never overwrite hand-calibrated abilities or `kitPassive` in `pipeline/overrides.json`.
- Keep pure combat math strictly inside `app/src/engine/` (no React imports).
- Every math or shop-rule change must add a Vitest test in `app/src/engine/calculator.test.ts`.
- Do not start `npm run dev` unless explicitly asked.
