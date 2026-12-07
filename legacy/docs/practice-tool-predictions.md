# Jax Practice Tool results (2026-12-05)

Measured by the owner in the Practice Tool, Global 7.3. Setup: Jax level 9, no keystone (runes that add no damage), skill points Q1 W4 E2 R2, no items except Trinity Force where stated; dummy 10,000 HP, 100 armor, 100 MR. Important: the owner sent setup and readings in one message, so this was **not a blind prediction**. The engine was compared to the readings after the fact, and the data was then fixed where it disagreed. Treat these as fitted fixtures, and run a new blind session (different level and items) to test them.

| Reading | Owner (game) | Engine before | Engine after | Cause of the miss |
|---|---|---|---|---|
| Jax stats, no items (AD / armor / MR / HP) | 91 / 76 / 53 / 1576 | 90 / 75.7 / 52.1 / 1575 | same | none, formulas fine |
| A. Basic attack | 46 | 79.4 | 45 (+21.7 average passive per hit, shown separately) | engine invented a "75 + 7.8/level every 2nd hit" on-hit |
| B. Q rank 1 | 35 | 35 | 35 | none |
| C. W rank 4 | 141 on screen (W + the empowered auto it carries) | 95 for W, 46 for the auto = 141 | same | none. An earlier version of this note wrongly said W has AD scaling; the owner corrected that. W is 190 magic with no AD scaling, and 186 is one more auto |
| D. E rank 2 | 213 | 212.5 | 212.5 | none (75 + 3.5% max HP of 10,000) |
| Trinity: AD / HP / haste | +36 / +333 / 15 | +36 / +250 / 25 | +36 / +333 / 15 | stale override values |
| F. Trinity basic attack | 64 | (79 + 18) | 63 | same on-hit error |
| G. Spellblade proc | 90 (154 - 64) | physical, 90 | 90 | already fixed in Phase 0 (it was routed to magic) |
| I. 15 basic attacks, Trinity | 1271 | about 1,460 | 1,277 | passive was wrong: it is the ultimate's passive, magic 75/130/185 + 70% AP on every 3rd hit, by ultimate rank (rank 2: 130, halved by 100 MR = 65; 5 procs) |

Also matched (not fitted):
- **15 basic attacks, no items = 1001**: engine 1,008 (15 x 46 + 5 passive procs of 65).
- **H = 402** (E on nothing, auto with Trinity proc, then W and an auto with the proc again): engine 404 (154 + 95 + 63.5 + 90).

Not yet explained:
- **Attack speed**: owner 0.87 at level 9 with no stacks, 1.06 with Trinity. Engine includes the passive's +30% stacked speed (1.096 and 1.294), which is right for a sustained fight but not for the first hit; check it with a timed test (15 autos: seconds elapsed).
- **E bonus from blocked autos** (20% per auto, up to 100%) is not modeled.
