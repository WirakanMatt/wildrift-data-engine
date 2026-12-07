#!/usr/bin/env bash
# Orchestrator hook: ask Antigravity (agy, Gemini) for a read-only review or second opinion.
# Claude stays the single writer; agy never touches the repo.
#
# Usage:
#   scripts/ai/ask-agy.sh review [base-ref]   # review `git diff <base-ref>` (default origin/main)
#   scripts/ai/ask-agy.sh ask "<question>"    # second opinion (math, UI wording, Evidence Ladder labels)
#
# Privacy: agy runs inside a temp snapshot of TRACKED files only (git archive), in a sandbox. It never sees ignored files such as pipeline/match_screenshots/ or match_log.json.
# Output: docs/ai-reports/<UTC timestamp>-agy-<mode>.md
set -euo pipefail

mode="${1:-}"; arg="${2:-}"
root="$(git rev-parse --show-toplevel)"; cd "$root"
command -v agy >/dev/null || { echo "agy (Antigravity CLI) not found" >&2; exit 1; }

snap="$(mktemp -d)"; trap 'rm -rf "$snap"' EXIT
git archive HEAD | tar -x -C "$snap"

out_dir="$root/docs/ai-reports"; mkdir -p "$out_dir"
out="$out_dir/$(date -u +%Y%m%dT%H%M%SZ)-agy-$mode.md"

rules="Follow CLAUDE.md in the repo root (Evidence Ladder, no APK/client data, tests decide disputes). You are read-only: report, do not edit or create files. Mark unverified claims 'unverified'. Never invent Wild Rift numbers. Answer in the reply text only; do not write plan or other files."

case "$mode" in
  review)
    base="${arg:-origin/main}"
    git diff "$base" > "$snap/REVIEW.diff"
    [ -s "$snap/REVIEW.diff" ] || { echo "No diff against $base" >&2; exit 1; }
    prompt="You are the independent Proofreader (docs/ai-review-brief.md). Review REVIEW.diff against the code in this folder. $rules Output the findings table (ID, severity, file:line, what is wrong, evidence, fix) then a short verdict."
    ;;
  ask)
    [ -n "$arg" ] || { echo "ask needs a question" >&2; exit 1; }
    prompt="Second-opinion role. Question: $arg
Answer with reasoning, source, Evidence Ladder label and exact Vitest cases where relevant. $rules"
    ;;
  *) echo "usage: $0 review [base-ref] | ask \"<question>\"" >&2; exit 2 ;;
esac

# Safety: agy runs in a throwaway copy of tracked files (any edit it makes is discarded) with the
# sandbox on. Headless mode cannot prompt, so no write/command approvals are granted here.
( cd "$snap" && agy --print "$prompt" --sandbox --model "${AGY_MODEL:-gemini-4-hydrogen-xhigh}" ) > "$out"
echo "$out"
