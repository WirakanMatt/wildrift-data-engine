# Bake-off prompt: Flaw 1 spec (paste everything below the line into Claude, Gemini, and ChatGPT)

How to run: use a fresh chat in each AI, paste the prompt unchanged, save each answer as `docs/bakeoff/answer-<model>.md`. Judge them blind using the rubric at the bottom of this file (do not paste the rubric to the AIs).

---

You are the lead designer of a combat-math engine for **Wild Rift Data Engine**, a free, ad-free build helper for the mobile game League of Legends: Wild Rift (target: Patch 7.3g). Your job is to **write a design spec, not code**. Another engineer will implement your spec in TypeScript, and a third reviewer will try to break it. Be concrete and decisive. If you must choose between options, choose one and say why.

## Product principle: the Evidence Ladder
Every number in the app carries one label:
- **Measured:** observed data with a named source and date.
- **Modeled:** deterministic math from game stats; the formula can be shown.
- **Heuristic:** a strategic rule or opinion; shown qualitatively, never as fake-precise win rates.
Do **not invent game numbers and present them as facts.** Where a number is needed, give a placeholder value, mark it `Estimated`, and state how it could be verified using only (a) official Riot patch notes, (b) public Tencent CN endpoint data, or (c) Practice Tool measurement. You may not suggest decompiling, extracting, or reading the Wild Rift client, APK, or game memory.

## The problem (Flaw 1: keystone monopoly)
Today the engine chooses a keystone rune **before** it optimizes items, using a rule table, then scores items around that fixed rune. Result: almost every fighter/mage gets Conqueror and almost every tank gets Ice Overlord, because the scorer is also biased toward them:
- `evaluateBuild` takes a single snapshot of keystone stacks (`build.keystoneStacks`). Conqueror is therefore evaluated at essentially full stacks in every fight.
- Ice Overlord adds `+35 flat resist and +75% of bonus resists` to armor and MR whenever stacks > 0, permanently, inside the stat aggregation step. It is never modeled as a short window on a long cooldown (about 2.5s active, about 20s cooldown, Estimated).
- Lethal Tempo, First Strike, Grasp, Fleet Footwork and similar keystones get no true time-dependent model, so they can't win a fair comparison.

## Existing code you must design against (TypeScript)
```ts
type DamageType = "physical" | "magic" | "true";

interface Rune {
  id: string; name: string; slot: "keystone" | "minor";
  tree?: string; row?: 1 | 2 | 3; maxStacks: number;
  perStackAdaptiveAD?: { min: number; max: number };
  perStackAdaptiveAP?: { min: number; max: number };
  atMaxStacksDamageAmp?: { melee: number; ranged: number };
  atMaxStacksOmnivamp?: { melee: number; ranged: number };
  perStackAttackSpeedPct?: { melee: number; ranged: number };
  energizedAttackSpeedPct?: number;
  procDamage?: { min: number; max: number; perStack?: number; bonusAD?: number; ap?: number; bonusHP?: number; damageType?: DamageType };
  bonusAbilityHaste?: number;
  graspMaxHpPct?: number;
  bonusResistFlat?: number;
}

interface BuildConfig {
  itemIds: string[];          // up to 6, includes boots
  keystoneId: string;
  keystoneStacks: number;     // single snapshot today
  minorRuneIds?: string[];
  runePage?: { primaryTree: string; primaryRow1: string; primaryRow2: string; primaryRow3: string; secondaryTree: string; secondaryRune: string };
}

interface ThreatProfile {
  physicalShare?: number; magicShare: number;
  incomingBurst: number;      // single hardcoded number today (about 2500 to 5000)
  enemyArmorPenPct?: number; enemyMagicPenPct?: number;
  enemyComposition?: "Balanced" | "HeavyFrontline" | "DiveAssassin" | "PokeKite";
  hasHeavyHealing?: boolean; hasHeavyShields?: boolean; hasCritCarries?: boolean; hasPercentHpShred?: boolean;
  enemyLanerId?: string;
  laneState?: "Advantaged" | "Even" | "Countered";
  liveGameState?: "EvenOrAhead" | "Behind" | "Ahead" | "Even";
}

// Current signature; returns one number set for one snapshot:
function evaluateBuild(champion, level, build: BuildConfig, allItems, allRunes, target, threat?: ThreatProfile): EvaluationResult;
// EvaluationResult includes: comboBurst, autoDps, dotDps, weightedEHP, effectivePhysicalHP, effectiveMagicHP,
// selfShield, hpAfterEnemyBurst, survivesBurst, burstPer1kGold, ehpPer1kGold, projected20MinDamage, ...

// Optimizer entry (item slots are filled stage by stage at levels 7 / 10 / 12 / 15):
function generateStarterBuilds(...): GeneratedStarterBuild[];  // runes come from defaultRuneTemplate(archetype, focus, ...) first
```
Facts: 144 champions, each with an archetype (fighter, mage, tank, marksman, assassin, enchanter and so on). Item legality is enforced elsewhere (unique groups, boots, support quest). Rune pages are validated separately (a full legal page is already guaranteed). Wild Rift resistance order is flat reduction, then percent reduction, then percent penetration, then flat penetration. The optimizer is about 5,000 lines and runs in the browser; keep added cost reasonable.

## What I want from you
Design a system that **co-optimizes the keystone and the 3-item core** and scores every candidate over **three combat windows: 2s (short trade), 5s (skirmish), 10s (extended fight)**. Your spec must include:

1. **Keystone time model.** For each of: Conqueror, Lethal Tempo, Ice Overlord, First Strike, Grasp of the Undying, Fleet Footwork, Electrocute-type burst keystones (name the Wild Rift equivalents you believe exist; mark anything you are unsure of as `Unverified`). Define a function of time within a fight (ramp, uptime, cooldown, proc timing, gold value, lane sustain) as formulas or small tables. State what is `Estimated` and how to measure it.
2. **Window scoring.** How damage, durability, healing and utility from the three windows combine into one score, per champion archetype (weights as a table). Explain how burst-only (assassin), sustained (marksman) and frontline (tank) archetypes are weighted differently.
3. **Co-optimization algorithm.** Candidate keystone selection (3 to 4 per archetype), how item search is run per keystone, how results are compared fairly, tie-breaking, and a bound on extra compute (state the expected multiplier on current optimizer cost and a caching idea).
4. **Reactive minor runes.** How minor runes react to the enemy threat and the chosen items, without breaking rune-page legality.
5. **Interface changes.** Exact TypeScript type and function signature changes (types only, no bodies) for `BuildConfig`, `Rune` (or a new data table), and `evaluateBuild` or a wrapper around it. Prefer a design that can be added **without rewriting `evaluateBuild`** first.
6. **Anti-monopoly checks.** Three concrete tests that would fail if one keystone still dominates (for example "no keystone is chosen for more than X% of fighters" with a justified X), plus golden-output tests to detect unintended changes.
7. **Failure modes.** The five most likely ways your own design is wrong or gameable, each with a mitigation.
8. **Evidence table.** Every numeric assumption with its label (Measured, Modeled, Heuristic, Estimated) and how to verify it.
9. **Smallest first slice.** A vertical slice that proves the idea in under about 300 lines of changes for two keystones (Conqueror and Ice Overlord) and about 10 champions, plus the success criterion.

## Output format
Use exactly these top-level headings, in order: `Summary`, `Keystone time model`, `Window scoring`, `Co-optimization algorithm`, `Reactive minor runes`, `Interface changes`, `Anti-monopoly checks`, `Failure modes`, `Evidence table`, `First slice`, `Open questions`. Keep the whole answer under about 2,500 words. State assumptions explicitly. If you are unsure about a Wild Rift mechanic, say so; do not guess silently.
