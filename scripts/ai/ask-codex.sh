#!/usr/bin/env bash
# Orchestrator hook: ask Codex (GPT) for a read-only "brains" spec or "review" of the current diff.
# Claude stays the single writer; Codex never touches the repo.
#
# Usage:
#   scripts/ai/ask-codex.sh review [base-ref]     # review `git diff <base-ref>` (default origin/main) + working tree
#   scripts/ai/ask-codex.sh brains "<question>"   # get a written spec (formula, source, evidence label, tests)
#
# Privacy: Codex sees only a snapshot of TRACKED files (git archive), never ignored
# files such as pipeline/match_screenshots/ or match_log.json (docs/ai-team-plan.md section 4).
# Output: docs/ai-reports/<UTC timestamp>-<mode>.md
set -euo pipefail

mode="${1:-}"; arg="${2:-}"
root="$(git rev-parse --show-toplevel)"; cd "$root"
command -v codex >/dev/null || { echo "codex CLI not found" >&2; exit 1; }

snap="$(mktemp -d)"; trap 'rm -rf "$snap"' EXIT
git archive HEAD | tar -x -C "$snap"

out_dir="$root/docs/ai-reports"; mkdir -p "$out_dir"
out="$out_dir/$(date -u +%Y%m%dT%H%M%SZ)-$mode.md"

rules="Follow CLAUDE.md in the repo root (Evidence Ladder, no APK/client data, tests decide disputes). You are read-only: report, do not edit. Mark unverified claims 'unverified'. Never invent Wild Rift numbers."

case "$mode" in
  review)
    base="${arg:-origin/main}"
    git diff "$base" > "$snap/REVIEW.diff"   # committed-since-base + uncommitted tracked changes
    [ -s "$snap/REVIEW.diff" ] || { echo "No diff against $base" >&2; exit 1; }
    prompt="You are the independent Proofreader (docs/ai-review-brief.md). Review REVIEW.diff against the code in this snapshot. $rules Output the findings table (ID, severity, file:line, what is wrong, evidence, fix) then a short verdict."
    ;;
  brains)
    [ -n "$arg" ] || { echo "brains needs a question" >&2; exit 1; }
    prompt="You are the Brains role. Question: $arg
Deliver a spec: formula, source, Evidence Ladder label, edge cases, and Vitest cases to add (exact inputs and expected outputs). $rules"
    ;;
  *) echo "usage: $0 review [base-ref] | brains \"<question>\"" >&2; exit 2 ;;
esac

CODEX_MODEL="${CODEX_MODEL:-gpt-6.2-astra}"; CODEX_EFFORT="${CODEX_EFFORT:-high}"
codex exec -m "$CODEX_MODEL" -c "model_reasoning_effort=\"$CODEX_EFFORT\"" --sandbox read-only --ephemeral -C "$snap" --skip-git-repo-check \
  -o "$out" "$prompt" >/dev/null
echo "$out"
