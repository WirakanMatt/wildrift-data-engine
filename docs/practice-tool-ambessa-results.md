# Ambessa Practice Tool results (2026-12-05)

Measured by the owner, Global 7.3, level 9, no items, ranks Q3 W3 E1 R2, dummy 10,000 HP (full), 100 armor, 100 MR. Predictions were committed first (`docs/practice-tool-ambessa.md`, commit 331fee2). The owner sent a list of numbers; the mapping below is Claude's reading of the order and is **unconfirmed** where marked.

| Reading | Owner | Prediction | Difference | Mapping |
|---|---|---|---|---|
| AD / HP / armor / MR | 90 / 1505 / 77 / 52 | 89.7 / 1505 / 74.7 / 50.1 | AD, HP match; armor +3%, MR +4% | clear |
| Basic attack | 48 | 44.8 | +7% | clear |
| Q (two numbers) | 432, 453 | 615 for the whole cast | if these are sweep + slam: 885, +44% | **unconfirmed** |
| W | 69, 84 | unenhanced 65, enhanced 97.5 | unenhanced +6%, enhanced -14% | **unconfirmed** which is which |
| E | 23, 45 | 40 for cast + recast together | if cast + recast: 68, +70% | **unconfirmed** |
| R (full-HP dummy) | 183 | 150 | +22% | clear |
| 15 basic attacks | 702 (about 46.8 each) | about 672 | +4% | **unconfirmed** |
| second 15-auto-sized number | 748 | | 6.5% above 702 | **unconfirmed** (after casting R?) |

## What the readings say, without changing any data yet
1. **The passive's armor penetration is real and acts on plain basic attacks.** The auto (48 vs 44.8) and the unenhanced W (69 vs 65) are both about 6-7% above a no-penetration prediction. Solving for it gives an effective armor penetration of about 12% (auto 12.5%, W 11.6%). The kit note says the passive is 10/20/30% armor penetration by ultimate rank; at rank 2 that would be 20% (auto about 50), so the numbers fit closer to the rank-1 value or to a different rule. **Not modeled** in the engine today.
2. **Q is far bigger than the engine says**, or the two numbers mean something else. The engine's Q is mostly a percentage of max HP (6% + 4% at rank 3 on a 10,000 HP dummy), and the dummy makes that term huge, so it is the most sensitive formula to check. Needs the sweep, the slam and any third hit confirmed separately.
3. **E is larger than the engine's** 80 raw at rank 1 (cast 23 raw about 46 + recast 45 raw about 90 = about 136 raw vs 80).
4. **R is 22% above** even after counting the penetration (about 158 expected with 10% pen), so something else adds to R, or R's missing-HP term counts from the dummy's real HP.
5. **Enhanced W is 14% below** the prediction (opposite direction to the others), so its base values are probably listed against the wrong rank or one number is for something else.
6. **Armor and MR are 3-4% above** the engine's growth formula. Small, but it shows up in every duel: the stat growth for Ambessa is not exact.

## What I need to turn this into fixes
- Confirm the order of the readings above (marked unconfirmed).
- For Q: the tooltip numbers shown in game at rank 3 (sweep and slam text), and whether the dummy shows one hit or two.
- For E: the tooltip numbers at rank 1.
- For R: whether the dummy was at full HP exactly and the tooltip text for missing HP.
- If the Practice Tool lets you change the dummy's armor, repeat the auto and W at 0 armor: the ratio shows the penetration directly without any guessing.
