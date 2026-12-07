# Wild Rift app (fresh start)

The first version is archived in `legacy/` (nothing deleted; git history intact). Reuse from it on purpose:

- `legacy/docs/measured-facts.md` and `legacy/docs/practice-tool-*.md`: owner-measured game facts (keep these).
- `legacy/pipeline/`: fetchers for public Tencent CN data (champions, items, runes) and `community_builds.json` (Wild Rift Core labels).
- `legacy/app/public/api/latest/`: the generated JSON data.
- `legacy/app/src/engine/`: the old math, for reference only. The logic and approach are being redone.
- `legacy/docs/build-math-options.md` and `legacy/HANDOFF.md`: what was tried and why it was hard.

Rules that still hold: no APK or client extraction, no scraping wrchina.gg (its licence forbids it), never commit private data, never push without the owner's word.
