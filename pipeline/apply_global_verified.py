"""Apply Global 7.3 in-game verified ability values (Measured) on top of the CN/hand kits.

Reads pipeline/global_verified_kits.json and patches the same targets as parse_cn_abilities.py.
Global in-game values win over both hand kits and CN 7.3 tooltips, because the owner
confirmed that CN 7.3 and Global 7.3 differ in places (e.g. Gwen Q cooldown).

Usage: python pipeline/apply_global_verified.py [--check]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
KITS = ROOT / "pipeline" / "global_verified_kits.json"
TARGETS = [
    ROOT / "pipeline" / "generated" / "champions_full.json",
    ROOT / "app" / "public" / "api" / "latest" / "champions.json",
    ROOT / "app" / "public" / "api" / "latest" / "champions_full.json",
]
FIELDS = ("name", "damageType", "base", "scaling", "scalingByRank", "cooldown", "hits", "canCrit", "triggersOnHit", "missingHPAfterBase")


def patch(champions: list[dict[str, Any]], kits: dict[str, Any]) -> list[str]:
    source = kits["source"]
    by_id = {c["id"]: c for c in champions}
    log: list[str] = []
    for champ_id, entry in kits["champions"].items():
        champ = by_id.get(champ_id)
        if champ is None:
            log.append(f"missing champion {champ_id}")
            continue
        if "skillOrder" in entry:
            champ["skillOrder"] = entry["skillOrder"]
        for stat, spec in entry.get("stats", {}).items():
            champ.setdefault("stats", {}).setdefault(stat, {}).update(spec)
            log.append(f"{champ_id}.stats.{stat}: {spec}")
        abilities = champ.setdefault("abilities", [])
        existing = {a["id"]: a for a in abilities}
        if entry.get("verifyAll"):
            for a in abilities:
                a["source"] = source
                a["parseNotes"] = entry.get("notes", [])
        for ab_id, spec in entry["abilities"].items():
            ab = existing.get(ab_id)
            if ab is None:
                if "damageType" not in spec or "base" not in spec:
                    log.append(f"{champ_id}.{ab_id}: not in kit and no damage spec, skipped")
                    continue
                ab = {"id": ab_id, "hits": 1, "canCrit": False, "scaling": {}}
                abilities.append(ab)
                log.append(f"{champ_id}.{ab_id}: added")
            for field in FIELDS:
                if field in spec:
                    ab[field] = spec[field]
            if "scalingByRank" not in spec:
                ab.pop("scalingByRank", None)
            ab["source"] = source
            ab["parseNotes"] = [f"Pages {entry.get('pages', '?')}"] + spec.get("notes", [])
    return log


SKILL_ORDERS = ROOT / "pipeline" / "skill_orders.json"


def _norm(text: str) -> str:
    return "".join(ch for ch in text.lower() if ch.isalnum())


def patch_skill_schedules(champions: list[dict[str, Any]]) -> list[str]:
    """Attach community-guide skill schedules (Heuristic) unless a Measured skill order already exists."""
    if not SKILL_ORDERS.exists():
        return []
    data = json.loads(SKILL_ORDERS.read_text(encoding="utf-8"))
    by_name = data["champions"]
    log: list[str] = []
    for champ in champions:
        entry = by_name.get(_norm(champ.get("name", ""))) or by_name.get(_norm(champ["id"])) or by_name.get(_norm(champ["id"].split("_")[0]))
        if entry is None:
            first = _norm(champ["id"].split("_")[0])
            entry = next((v for k, v in by_name.items() if k.startswith(first)), None)
        if entry is None:
            log.append(f"no skill schedule for {champ['id']}")
            continue
        if champ.get("skillOrder"):
            continue  # owner-measured order wins
        champ["skillSchedule"] = {k: v for k, v in entry["levels"].items() if k in ("q", "w", "e")}
        champ["skillScheduleSource"] = f"{data['source']} ({data['evidence']}, fetched {data['fetched']})"
    return log


RANGES = ROOT / "pipeline" / "champion_ranges.json"


def patch_ranges(champions: list[dict[str, Any]]) -> list[str]:
    """Attach attack range, the ranged flag and a gap-closer flag (Heuristic, owner to confirm)."""
    if not RANGES.exists():
        return []
    data = json.loads(RANGES.read_text(encoding="utf-8"))
    log: list[str] = []
    for champ in champions:
        entry = data["champions"].get(champ["id"])
        if entry is None:
            log.append(f"no range entry for {champ['id']}")
            continue
        champ["isRanged"] = entry["ranged"]
        champ["rangeType"] = "ranged" if entry["ranged"] else "melee"
        champ["attackRange"] = entry["attackRange"]
        champ["gapCloser"] = entry["gapCloser"]
        champ["rangeSource"] = f"{data['evidence']}: {data['source']}"
    return log


def apply(targets: list[Path] = TARGETS, check: bool = False) -> None:
    kits = json.loads(KITS.read_text(encoding="utf-8"))
    for target in targets:
        if not target.exists():
            continue
        data = json.loads(target.read_text(encoding="utf-8"))
        champions = data if isinstance(data, list) else data.get("champions", [])
        before = json.dumps(champions, sort_keys=True)
        log = patch(champions, kits) + patch_skill_schedules(champions) + patch_ranges(champions)
        changed = json.dumps(champions, sort_keys=True) != before
        print(f"{target.relative_to(ROOT)}: {'changed' if changed else 'unchanged'}", *log, sep="\n  ")
        if check and changed:
            sys.exit(f"{target} is out of date; run apply_global_verified.py")
        if not check and changed:
            target.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main() -> None:
    apply(TARGETS, check="--check" in sys.argv)


if __name__ == "__main__":
    main()
