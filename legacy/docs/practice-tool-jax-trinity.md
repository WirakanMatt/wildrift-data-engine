# Practice Tool test: Jax and Trinity Force (blind prediction)

Goal: find out whether the engine's damage numbers match the game, using one champion, one dummy and one item. Evidence label for the results: **Measured** (owner Practice Tool, Global 7.3, date of the session). Screenshots stay private; only the numbers below go into the repo.

## Step 1: send Claude the setup (before any damage readings)
Write these down and send them. Claude will compute and commit its predictions BEFORE you send step 3.
1. Jax level (use **9**), skill points: Q / W / E / R ranks.
2. Practice Tool dummy: max HP, armor, magic resist (open the dummy's stat panel).
3. Jax's own stats panel at that level with NO items: AD, attack speed, armor, MR, HP.
4. Runes: use **no keystone**, or write exactly which ones (prefer none, to keep it clean).

## Step 2: Claude's predictions (committed to `docs/practice-tool-predictions.md` with the date)
Claude computes, from the engine, for your exact setup: one auto, Q, W, E damage on the dummy, and with Trinity Force, the spellblade proc damage.

## Step 3: record these readings (damage numbers shown on the dummy; repeat each 3 times, write all 3)
No items:
- A. One basic attack (turn crit off if you can; if not, write the ones that did not crit and mark crits).
- B. Q (one cast, note if the stance or rank matters).
- C. W cast, then the next basic attack (Jax W empowers it): write the empowered hit.
- D. E (one cast).
With Trinity Force only (buy it, do not buy anything else):
- E. Jax stats panel again (AD, attack speed, HP, ability haste).
- F. One basic attack with no spell cast first (no proc).
- G. Cast any ability, then one basic attack within 10 s (proc). Write the damage of that attack.
- H. Immediately do G again (the proc has a 1.5 s cooldown): write the damage.
- I. Hit the dummy for 10 seconds with auto attacks only and write how many hits landed.

## What the numbers tell us
- A vs prediction: base AD, armor reduction and crit handling are right.
- B, C, D: ability ranks and ratios are right.
- F vs G minus F: the proc is physical, how big it is (Trinity says 200 percent of base AD, physical) and that it needs a cast first.
- H: whether the proc cooldown is 1.5 s as modeled.
- E: settles Trinity's HP (250 or 333) and haste (25 or 15), the two values that are still unconfirmed.
- I vs the engine's attack speed: settles the 0.658 base attack speed guess for Jax.

## Pass / fail (set before looking at readings)
Pass: every damage reading within 2 damage points or 1.5 percent of the prediction (the same rule the app's verifier uses). Any miss is a finding: write the reading, the prediction and the setup, and fix the engine before building on it.
