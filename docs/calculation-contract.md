# Calculation contract (2026-12-05)

The rules every number in the app must follow so builds for a specific matchup and team comp can be trusted. Built from `docs/reevaluation-2026-12-05.md` and the owner's 8 requirements. Status column is honest about what exists today.

| # | Requirement | Contract | Status |
|---|---|---|---|
| 1 | Shared fight ledger | Every displayed fight number is a sum over `FightResult.ledger` (`calc/fightSim.ts`). A dead side's future actions are cancelled, shields absorb before HP, healing only while alive, deterministic. | **Built (phase A).** `runFight`, `simulateDuel`. Old window math (`keystoneWindows.ts`, `duel.ts`) still drives builds and keystones until migrated |
| 2 | Real enemy | Item and rune choices are scored against the actual opponent's HP, armor, MR, healing, shield and kit, at the same level and item count. No fixed 2,800 HP dummy. | `simulateDuel` does it for a duel. The optimizer, Quick Pick and `App.tsx` presets still use the dummy. **Phase B** |
| 3 | Team threat as sources | Each enemy contributes a record: damage type split, burst vs sustained timing, CC, anti-heal, shield or heal. The fight runs the user against each source. `incomingBurst` stays only as a legacy fallback. | Not built. **Phase B** |
| 4 | Gold and timing | Builds are compared at equal gold at the same recall. Unfinished components count as stats they give now, not as the finished item. | Not built. **Phase C** |
| 5 | Early game | Levels 1-3 trade scenario with the starting item and first back, run through the same simulator. | Not built. **Phase C** |
| 6 | Labels, no silent zeros | Every number carries source, patch and date, and one of Measured / Modeled / Estimated. A missing field is `unknown`, never 0. Known unknowns today: base attack speed (0.658 on 141 champions), 32 item stats vs live CN, Jax passive cadence, simulator timing constants. | Partly. `FightResult.evidence` and the `unsupported` list exist. **Phase D** |
| 7 | Validation that can fail | Held-out Practice Tool recordings and owner games, error published per champion. The golden snapshot only detects code changes, it proves nothing about the game. | Not built. **Phase E**. First fixtures: Jax + Trinity (36 AD confirmed), owner cases |
| 8 | Abstain when unsure | If the winner changes when an Estimated input moves by a plausible amount, show both builds and say so. | Not built. **Phase D** (needs the simulator in the optimizer) |

## Simulator rules (v1, `calc/fightSim.ts`)
- Damage per cast and per auto comes from `evaluateBuild` against the opponent's real stats (Modeled). `procBurst` = `comboBurst` minus ability and DoT shares (spellblade and keystone bursts), delivered on the first auto after the first cast.
- Estimated timing: first ability at 0.15s, then every 0.3s; auto attacks start at 0.5 / attack speed; shield absorbs for 3s from the opener; DoT ticks every 0.5s. Repeat casts follow the cooldown from the previous cast. All of these must be replaced by Practice Tool measurements.
- Same-instant lethal hits are a draw. Heal for a hit is the source's omnivamp times damage actually dealt (overkill excluded), applied only if the source survives the instant.
- Not modeled, always listed in `unsupported`: crowd control, range and kiting, mobility, ally peel and shields, passives outside the ability list, wave state.
- `advantage` is anti-symmetric: a kill scores 1 to 2 (1 plus the winner's HP fraction left); no kill scores the HP-fraction-lost difference.

- Feint (2026-12-06): casts grant empowered-attack stacks; autos consume them (`SimActor.feint`). Skill ranks follow `Champion.skillOrder` when known. See `docs/measured-facts.md` for every measured rule and the owner's list of mechanics left out on purpose.

## Phases and pass/fail
- **A (done):** simulator + 12 tests incl. A kills at 1.0s vs B 1.5s, shield then lethal, no heal after death, 10s spell casts once, symmetry. Pass: tests green, reviewers' verified findings fixed.
- **B:** replace the dummy and `incomingBurst`. Pass: Quick Pick for Ambessa into Garen reads the real Garen at the same level and items, and a threat-source test changes a build.
- **C:** equal-gold comparison, starting-item and levels 1-3 scenario. Pass: an Ambessa-into-Garen level 1-3 trade test, and a build with 2,000 gold of loose components scores lower than the same gold in finished items.
- **D:** evidence labels on every field, `unknown` instead of defaults, abstain when the winner flips under input uncertainty. Pass: no field with a missing source renders as a plain number.
- **E:** recordings harness with per-champion error. Pass: Jax + Trinity prediction within recording resolution before the owner reveals the readings.
