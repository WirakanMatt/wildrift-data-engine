"""Fetch each champion's 5 core items + boots from Wild Rift Core champion pages (labels only, Heuristic).

robots.txt of wildriftcore.com allows /en/champions/. One request per champion, 1.5s apart. Stores item NAMES (facts) only.
wrchina.gg is NOT used: its LICENSE.txt forbids scraping. Output keeps the same shape the agreement test reads
(`final` = the 5 core items). Usage: python -I pipeline/fetch_core_builds.py
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pipeline" / "community_builds.json"
BASE = "https://wildriftcore.com"
UA = "Mozilla/5.0 (research; wild-rift data engine; respects robots.txt)"


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def parse(page: str) -> dict | None:
    cells = re.findall(r'<span class="bt-cell__cat">([^<]+)</span>.*?<span class="bt-cell__n">([^<]+)</span>', page, flags=re.S)
    final = [html.unescape(n).strip() for c, n in cells if c.strip().lower().startswith("core")]
    boots = [html.unescape(n).strip() for c, n in cells if c.strip().lower().startswith("boot")]
    kw = re.search(r'"keywords":"([^"]*)"', page)
    kws = [k.strip() for k in kw.group(1).split(",")] if kw else []
    dm = re.search(r'"description":"([^"]*)"', page)
    lm = re.search(r"\b(Baron|Mid|Dragon|Jungle|Support)(?: Lane)?[,)]?(?: Patch|\.| WR|\s*\()", dm.group(1)) if dm else None
    lanes = [lm.group(1).lower()] if lm else []
    return {"lanes": lanes, "core": final, "final": final, "boots": boots, "keystone": None, "runes": [], "starting": [], "situational": {}} if final else None


def main() -> None:
    with httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True) as c:
        sm = c.get(f"{BASE}/sitemap.xml").text
        slugs = sorted(set(re.findall(r"/en/champions/([a-z0-9-]+)/", sm)))
        out, failed = {}, []
        for slug in slugs:
            try:
                r = c.get(f"{BASE}/en/champions/{slug}/")
                p = parse(r.text) if r.status_code == 200 else None
            except httpx.HTTPError:
                p = None
            if p:
                out[norm(slug)] = {"slug": slug, **p}
            else:
                failed.append(slug)
            time.sleep(1.5)
    OUT.write_text(json.dumps({"source": "wildriftcore.com champion pages (computed build)", "evidence": "Heuristic", "fetched": time.strftime("%Y-%m-%d"), "champions": out, "failed": failed}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(len(out), "champions; failed:", failed)


if __name__ == "__main__":
    sys.exit(main())
