# How to get mathematically correct builds without modeling every ability (2026-12-06)

Problem: exact fight simulation needs every ability of every champion right (70 unmodeled damaging abilities, forms, per-champion passives, kiting). Owner decision: that cannot be the path. Below: what is exact in League, what is not, and four ways to build on the exact part.

## What is already exact (and champion-independent)
- Damage multipliers from armor, MR, penetration, lethality; healing and shield reduction; crit and attack speed formulas.
- Item stats and gold efficiency (Measured from CN tooltips, spot-checked in the Practice Tool).
- Effective HP against a stated damage mix.
- For a 1v1 or a team fight, the outcome is governed by two numbers per side: damage output over time (DPS) and effective HP. Lanchester's square law: the side with the larger DPS x EHP wins, and the margin tracks the product. So for equal gold, "best build" = best DPS x EHP trade, constrained by what the champion's role needs (range, CC, burst). No per-ability timeline is needed to compare two builds of the same champion; only the champion's scaling mix is needed.

## What is NOT exact, and should be labeled instead of simulated
- Positioning, kiting, target selection, ability hit rate, CC chains, waves. These are handled as named scenarios with stated assumptions (duel, protected carry, skirmish), never as hidden precision.

## Four options

**Option 1. Stat weights per champion (derivative model). Recommended base.**
For each champion, compute from the parsed kit how much damage over a window changes per +1 AD, +1 AP, +1 attack speed, +1 crit, +1 haste, +1 bonus HP, +1% penetration, and how EHP changes per HP, armor, MR. Each item's value for that champion is the sum of stat weights plus its passive (items are about 100 objects, modeled once, not 144 x 5 abilities). Missing abilities only shift the weights a little; the weights are sensitivity-tested and a build pair that flips under a +/-20% weight change is reported as a close call (the abstain rule already exists).
Owner effort: tooltip text for ITEMS (about 100, mostly already parsed), no per-champion kit work.

**Option 2. Archetype templates, not kits.**
Six to eight fight templates (duel, protected carry, skirmish, poke, teamfight frontline, assassin dive) with a few parameters each: auto-attack uptime, burst share, time alive, protected seconds. Each champion maps to a template plus two or three numbers read from data already parsed (auto share, range, CC, mobility). Templates are tested once against known truths instead of per champion.
Owner effort: agree the templates and the 2-3 numbers; correct only the champions you play.

**Option 3. Calibrate and validate against what players actually build (all 144 champions, no owner work).**
Use the owner-authorized sites (WildRiftFire, WR-Meta, Wild Rift Core, Wild Legends) as labels: core items, boots, keystone per champion and role. The model must agree with them on most picks; every disagreement is listed and either explained by math (the sites are heuristic, not truth) or fixed. Global parameters (window length, protected seconds, the DPS x EHP exponent) are tuned on part of the roster and tested on the rest, so the model cannot just memorize. Reports agreement per champion and per class.
Caveat: community builds are opinion, so they check the model, they never replace it. Where the math and the sites disagree, the owner's Practice Tool or game experience decides.

**Option 4. Local search around a prior.**
Start from the community or CN consensus build and let the math only swap items for the actual enemy (more armor penetration against 200 armor, magic resist against a 70% magic team, anti-heal against healers). Only differences are modeled, and those depend on universal formulas, so the model is robust where the kit is incomplete.

## Recommendation
Build Options 1 + 3 + 4 together, keep the fight simulator as an optional "detail check" for the champions that have a verified kit (16 now), and use Option 2 only to say which scenario (duel or protected carry) a champion is scored in.

Order of work: (1) item layer: every item's value in stats plus a modeled passive, with tests against Practice Tool readings the owner already gave; (2) the DPS x EHP score with stat weights per champion; (3) the agreement report against the four sites; (4) enemy-context swaps (armor, MR, heal, CC); (5) owner validation on the champions they play; (6) wire into Quick Pick as the recommendation with a "close call" label.

## What the owner needs to provide
- Nothing per champion up front. Later: item tooltip text for items whose passives are not yet modeled (Claude lists them), and a yes or no on the build report for the champions the owner plays.
- A decision on A8 (how backline carries are scored): under this plan it becomes a template choice (protected carry for marksmen, mages and enchanters), not a kit simulation.
