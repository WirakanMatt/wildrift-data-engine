"""Fetch the level-by-level skill order for every champion from WildRiftFire's public guide pages.

Owner authorization (2026-12-06): WildRiftFire, WR-Meta, Wild Rift Core and Wild Legends may be used for skill orders.
robots.txt of wildriftfire.com allows /guide/ pages (checked 2026-12-06). Only the facts (which level takes which
ability) are stored, one request per champion with a pause, no images or text copied.
Evidence: Heuristic (a community guide, not game data). The owner's Ambessa level 9 reading (Q4 W2 E1 R2) agrees.

Usage: python -I pipeline/fetch_skill_orders.py        (writes pipeline/skill_orders.json)
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pipeline" / "skill_orders.json"
BASE = "https://www.wildriftfire.com"
UA = "Mozilla/5.0 (research; wild-rift data engine; respects robots.txt)"
SLOTS = {"1": "q", "2": "w", "3": "e", "4": "r"}


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def parse_guide(html: str) -> dict[str, list[int]] | None:
    result: dict[str, list[int]] = {}
    for m in re.finditer(r'<ul data-row="(\d)">(.*?)</ul>', html, flags=re.S):
        slot = SLOTS.get(m.group(1))
        if not slot or slot in result:
            continue
        levels = [int(lv) for lv, cls in re.findall(r'<li level="(\d+)"\s*(class="lit")?', m.group(2)) if cls]
        result[slot] = levels
    return result if len(result) == 4 else None


def main() -> None:
    with httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True) as client:
        index = client.get(f"{BASE}/champions").text
        slugs = sorted(set(re.findall(r'href=["\']/guide/([a-z0-9\-]+)["\']', index)))
        out: dict[str, dict] = {}
        failed: list[str] = []
        for slug in slugs:
            try:
                r = client.get(f"{BASE}/guide/{slug}")
                parsed = parse_guide(r.text) if r.status_code == 200 else None
            except httpx.HTTPError:
                parsed = None
            if parsed:
                out[norm(slug)] = {"slug": slug, "levels": parsed}
            else:
                failed.append(slug)
            time.sleep(1.2)
    payload = {"source": "wildriftfire.com guide pages", "evidence": "Heuristic", "fetched": time.strftime("%Y-%m-%d"), "champions": out, "failed": failed}
    OUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(out)} champions, {len(failed)} failed: {failed}")


if __name__ == "__main__":
    sys.exit(main())
