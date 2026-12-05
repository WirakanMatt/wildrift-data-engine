# Project re-evaluation (2026-12-05)

Inputs: independent reports from Codex (`gpt-6.2-astra`, high) and Antigravity (`gemini-4-hydrogen-xhigh`), both in `docs/ai-reports/20261205T184941Z-*.md`, given the same brief. Claude verified the items marked VERIFIED against the code and data. Everything else is the reviewer's claim only.

## Verdict
The wrong numbers come from the combat model and the data feeding it, not from tuning. More screenshots or weight changes would not fix them. Both reviewers agree on this.

## Verified problems (checked by Claude in code or data)
| # | Problem | Evidence |
|---|---|---|
| 1 | Trinity Force's proc is sent to the **magic** damage pool although its tooltip says physical, so armor and MR give the wrong answer. | `calc/evaluateBuild.ts:100-105` (`spellbladeAp` adds to `bonusMagicProcRaw`); item has `baseAdMult 2.0, apRatio 0` |
| 2 | Placeholder base attack speed 0.658 on 141 of 144 champions. | `app/public/api/latest/champions.json` count; fallback in `pipeline/parse_cn_champions.py` |
| 3 | 32 of 124 items use stats that differ from live Tencent values (Trinity: 30 vs 36 AD, 250 vs 333 HP, 25 vs 15 haste). The engine reads the stale ones. | `items.json` `stats` vs `cnLiveStats`. Which one is right for Global is unverified |
| 4 | Self-shield counted twice in durability. | `evaluateBuild.ts:~502` puts shield in `effectiveHPBase`; `keystoneWindows.ts:214` adds `selfShield` again |
| 5 | Cooldown abilities are credited as fractional extra casts. 100-damage spell, 10s cooldown: Codex measured 105 at 2s and 135 at 5s. | `keystoneWindows.ts:108-113` (`damage / cooldown` per second after the opening combo) |
| 6 | The duel has no kill ordering (already known). | `calc/duel.ts` |

## Claimed but not yet verified by Claude
- Level-1 champions get damage from three basic abilities (rank rule). Codex.
- 68 completed items have no modeled passives (Sterak's, Maw, Death's Dance and others). Antigravity.
- Abilities with cooldown <= 2s explode sustained damage (Sylas passive, Teemo R). Antigravity.
- DoT counted in both the opening combo and the per-second term. Both reviewers.
- 20 "hard counter" entries have non-negative scores; 19 "advantageous" have non-positive. Codex.
- Practice Tool verifier passes predicted 0 vs observed 100. Codex.
- Deploy job refreshes rank data without re-running the mechanics parsers. Codex.
- Observed-keystone agreement is 8/8 only because observed picks override the model; the model alone matched 1/8. Codex.

## Where they agree on the redesign
1. Keep: data adapters and IDs, stat arithmetic, mitigation primitives, Quick Pick UI shell, owner-observed games as development data.
2. Replace: the 2s/5s/10s window formula and duel with a deterministic event-driven fight simulator (jump from event to event: cast, hit, proc expiry, shield expiry, death). Every displayed number must be a sum over its event log.
3. Retire as quantitative claims: simulated WPA, forced counter buckets, hand-score bonuses, observed-keystone override as a "prediction".
4. Per-field provenance (value, unit, region, patch, source, date, evidence). Unknown stays unknown, never silently zero.
5. Prove it small first: one champion (Jax), one target, one fixed script, Trinity Force, recorded in the Practice Tool, then predict a second session blind. If the old window model matches, do not rewrite.

## Product direction (Codex; competitor facts unverified)
Narrow promise: "Given my gold, my opponent and the trade I can actually execute, which purchase helps, by how much, and why." Free: single comparisons with evidence labels. Paid: saved scenarios, multi-option runs, patch reruns, coach exports. Drop the fake-door Pro tab for a labeled pilot with a stated price. Confirm Riot/Tencent commercial permission before taking payment (unverified).

## Disagreements and gaps
- Antigravity ranks the rule/score machine and data pipeline highest; Codex ranks the engine's phantom actions highest. Both are real; the data fixes (2, 3) are cheap and the engine rebuild is expensive, so do data first.
- Neither reviewer could run the tests (no `node_modules` in the snapshot).
- Neither saw the owner's failing cases. They are needed as the first fixtures.

## Proposed order (needs owner approval)
0. Cheap correctness fixes, each with a Vitest test: Trinity damage type, double shield, fractional recasts, verifier zero case, base attack speed audit, item stats vs live values.
1. Owner records the Jax + Trinity Practice Tool fixture and the failing cases.
2. Build the event simulator behind the old API, run both against the fixtures.
3. Only if it wins, migrate Quick Pick and retire the old scoring.
