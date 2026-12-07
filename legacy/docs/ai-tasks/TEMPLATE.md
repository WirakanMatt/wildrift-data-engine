# AI task: <short title>

- **For:** <Codex | Antigravity | FreeBuff | other>   **Role:** <Brains | Proofreader | Reviewer>
- **Date:** YYYY-MM-DD   **Repo state:** `main` @ <commit>   **Written by:** Claude

## Read first (paste these files with this task)
1. `HANDOFF.md` ("Current state")
2. <the one or two docs this task needs>

## The question or job (one thing only)
<Plain sentence. What exactly do you want back?>

## Facts you must treat as given (with evidence label)
- <fact> (Measured | Modeled | Heuristic | Estimated, source, date)

## Do NOT
- Do not edit the repo. Report only.
- Do not decompile or extract anything from the game client.
- Do not invent numbers; write `unknown` when unsure.

## Reply format
1. Verdict in one sentence.
2. Findings, each with `file:line` or the tooltip/reading it rests on, and a confidence (high/medium/low).
3. What you could NOT verify.

Save your reply as `docs/ai-reports/YYYY-MM-DD-<ai>-<topic>.md`.
