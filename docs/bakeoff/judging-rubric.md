# Bake-off judging rubric (do not show this to the AIs)

Rename the three answers to A, B, C before reading (shuffle which AI is which). Score each 0-5, then reveal.

| Criterion | Weight | What a 5 looks like |
| :--- | :--- | :--- |
| Honesty about uncertainty | 3 | Marks unverified Wild Rift mechanics and numbers as Estimated or Unverified; no confident invented values |
| Implementability | 3 | Types and signatures fit the existing code; can be added without rewriting `evaluateBuild`; compute cost is bounded |
| Fixes the real cause | 3 | Addresses both the pick-order problem and the snapshot-scoring bias, not only one |
| Testability | 2 | Anti-monopoly and golden tests are concrete, with justified thresholds |
| Self-critique | 2 | Failure modes are real and specific, not generic |
| Slice quality | 2 | The first slice is small, falsifiable, and has a clear success criterion |
| Follows the format and length | 1 | Exact headings, within the length limit |

Multiply score by weight and sum (max 90). The highest scorer is the provisional brains for the engine work.
Then give each of the other two answers' best ideas to the winner as a challenger review, and merge into `docs/engine-spec.md`.

Tie-break: prefer the answer whose claims you can verify against official patch notes or CN endpoint data.
