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


def apply(targets: list[Path] = TARGETS, check: bool = False) -> None:
    kits = json.loads(KITS.read_text(encoding="utf-8"))
    for target in targets:
        if not target.exists():
            continue
        data = json.loads(target.read_text(encoding="utf-8"))
        champions = data if isinstance(data, list) else data.get("champions", [])
        before = json.dumps(champions, sort_keys=True)
        log = patch(champions, kits)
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
