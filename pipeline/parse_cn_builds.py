from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

import httpx

from cn_utils import TENCENT_HEADERS, parse_tencent_js

ROOT_DIR = Path(__file__).resolve().parent.parent
GENERATED_DIR = ROOT_DIR / "pipeline" / "generated"
RAW_HERO_DIR = ROOT_DIR / "pipeline" / "raw_cn_dump" / "heroes"
OVERRIDES_PATH = ROOT_DIR / "pipeline" / "overrides.json"
PRESETS_PATH = ROOT_DIR / "app" / "public" / "api" / "latest" / "presets.json"

HERO_RANK_LIST_URL = "https://mlol.qt.qq.com/go/lgame_battle_info/hero_rank_list_v2"
HERO_DETAIL_URL = "https://game.gtimg.cn/images/lgamem/act/lrlib/js/hero/{hero_id}.js"

RECOMMEND_KEYS = (
    "equip",
    "equips",
    "equipList",
    "equipIds",
    "suit",
    "suits",
    "suitList",
    "recommend",
    "recommends",
    "recommendEquip",
    "recommend_equip",
)


def load_lookup_tables() -> tuple[
    dict[str, dict[str, Any]],
    dict[str, dict[str, Any]],
    dict[str, dict[str, Any]],
    dict[str, dict[str, Any]],
    dict[str, dict[str, Any]],
    str,
]:
    items_path = GENERATED_DIR / "items_full.json"
    runes_path = GENERATED_DIR / "runes_full.json"
    champs_path = GENERATED_DIR / "champions_full.json"

    items: list[dict[str, Any]] = (
        json.loads(items_path.read_text(encoding="utf-8")) if items_path.exists() else []
    )
    runes: list[dict[str, Any]] = (
        json.loads(runes_path.read_text(encoding="utf-8")) if runes_path.exists() else []
    )
    champs: list[dict[str, Any]] = (
        json.loads(champs_path.read_text(encoding="utf-8")) if champs_path.exists() else []
    )
    patch = "7.3g"
    if OVERRIDES_PATH.exists():
        patch = str(json.loads(OVERRIDES_PATH.read_text(encoding="utf-8")).get("patch", "7.3g"))

    item_by_cn_id: dict[str, dict[str, Any]] = {}
    item_by_cn_name: dict[str, dict[str, Any]] = {}
    for it in items:
        cn_id = str(it.get("cnEquipId", "")).strip()
        cn_name = str(it.get("cnName", "")).strip()
        if cn_id:
            existing = item_by_cn_id.get(cn_id)
            if existing is None or (it.get("englishVerified") and not existing.get("englishVerified")):
                item_by_cn_id[cn_id] = it
        if cn_name and cn_name not in item_by_cn_name:
            item_by_cn_name[cn_name] = it

    rune_by_cn_id: dict[str, dict[str, Any]] = {}
    rune_by_cn_name: dict[str, dict[str, Any]] = {}
    for r in runes:
        cn_id = str(r.get("cnRuneId", "")).strip()
        if cn_id:
            rune_by_cn_id[cn_id] = r
        for cname in r.get("cnNames", []) or []:
            if cname:
                rune_by_cn_name[str(cname).strip()] = r
        if r.get("cnName"):
            rune_by_cn_name[str(r["cnName"]).strip()] = r

    champ_by_cn_id: dict[str, dict[str, Any]] = {}
    for c in champs:
        cn_id = str(c.get("cnHeroId", "")).strip()
        if cn_id:
            champ_by_cn_id[cn_id] = c

    return item_by_cn_id, item_by_cn_name, rune_by_cn_id, rune_by_cn_name, champ_by_cn_id, patch


def _coerce_id_list(raw: Any) -> list[str]:
    if isinstance(raw, list):
        out: list[str] = []
        for entry in raw:
            if isinstance(entry, dict):
                val = entry.get("equipId") or entry.get("id") or entry.get("itemId") or entry.get("runeId")
                if val is not None:
                    out.append(str(val).strip())
            elif entry is not None and str(entry).strip():
                out.append(str(entry).strip())
        return out
    if isinstance(raw, str):
        return [tok.strip() for tok in raw.replace(";", ",").split(",") if tok.strip()]
    return []


def extract_build_candidates(payload: Any) -> list[dict[str, Any]]:
    """Scan a hero/rank payload for embedded equip/suit/recommend build arrays."""
    candidates: list[dict[str, Any]] = []

    def visit(node: Any) -> None:
        if isinstance(node, dict):
            for key in RECOMMEND_KEYS:
                val = node.get(key)
                if isinstance(val, list) and val:
                    if all(isinstance(x, (str, int)) for x in val):
                        candidates.append(
                            {
                                "label": str(node.get("title") or node.get("name") or node.get("lane") or "CN Live Recommended"),
                                "items": _coerce_id_list(val),
                                "runes": _coerce_id_list(node.get("rune") or node.get("runes") or node.get("runeIds") or []),
                            }
                        )
                    else:
                        for entry in val:
                            if isinstance(entry, dict):
                                item_raw = (
                                    entry.get("equip")
                                    or entry.get("equips")
                                    or entry.get("equipIds")
                                    or entry.get("items")
                                    or entry.get("itemIds")
                                )
                                rune_raw = (
                                    entry.get("rune")
                                    or entry.get("runes")
                                    or entry.get("runeIds")
                                )
                                item_list = _coerce_id_list(item_raw)
                                if item_list:
                                    candidates.append(
                                        {
                                            "label": str(
                                                entry.get("title")
                                                or entry.get("name")
                                                or entry.get("lane")
                                                or "CN Live Recommended"
                                            ),
                                            "items": item_list,
                                            "runes": _coerce_id_list(rune_raw),
                                        }
                                    )
            for v in node.values():
                if isinstance(v, (dict, list)):
                    visit(v)
        elif isinstance(node, list):
            for el in node:
                if isinstance(el, (dict, list)):
                    visit(el)

    visit(payload)
    return candidates


def map_candidate_to_preset(
    champ_id: str,
    idx: int,
    cand: dict[str, Any],
    item_by_cn_id: dict[str, dict[str, Any]],
    item_by_cn_name: dict[str, dict[str, Any]],
    rune_by_cn_id: dict[str, dict[str, Any]],
    rune_by_cn_name: dict[str, dict[str, Any]],
    patch: str,
) -> dict[str, Any] | None:
    mapped_items: list[str] = []
    for token in cand.get("items", []):
        it = item_by_cn_id.get(token) or item_by_cn_name.get(token)
        if it and it["id"] not in mapped_items:
            mapped_items.append(it["id"])
        if len(mapped_items) >= 6:
            break

    if len(mapped_items) < 3:
        return None

    keystone_id = "conqueror"
    keystone_stacks = 6
    minor_runes: list[str] = []
    found_keystone = False
    for rtok in cand.get("runes", []):
        rune = rune_by_cn_id.get(rtok) or rune_by_cn_name.get(rtok)
        if not rune:
            continue
        if rune.get("slot") == "keystone" and not found_keystone:
            keystone_id = rune["id"]
            keystone_stacks = int(rune.get("maxStacks", 0))
            found_keystone = True
        elif rune.get("slot") != "keystone" and rune["id"] not in minor_runes:
            minor_runes.append(rune["id"])

    label = str(cand.get("label") or "CN Live Recommended").strip()
    return {
        "id": f"{champ_id}_cn_live_{idx}",
        "championId": champ_id,
        "source": "CN Live Server",
        "label": label,
        "patch": patch,
        "build": {
            "itemIds": mapped_items,
            "keystoneId": keystone_id,
            "keystoneStacks": keystone_stacks,
            "minorRuneIds": minor_runes,
        },
    }


async def fetch_hero_detail(
    client: httpx.AsyncClient, sem: asyncio.Semaphore, cn_hero_id: str
) -> tuple[str, dict[str, Any] | None]:
    url = HERO_DETAIL_URL.format(hero_id=cn_hero_id)
    async with sem:
        try:
            resp = await client.get(url)
            resp.raise_for_status()
            return cn_hero_id, parse_tencent_js(resp.text)
        except Exception:
            return cn_hero_id, None


async def scrape_cn_builds_async(
    champ_by_cn_id: dict[str, dict[str, Any]],
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, int]]:
    hero_candidates: dict[str, list[dict[str, Any]]] = {}
    stats = {"local_files": 0, "rank_records": 0, "live_hero_files": 0}

    # 1. Check local raw_cn_dump/heroes/hero_*.json first
    if RAW_HERO_DIR.exists():
        for path in sorted(RAW_HERO_DIR.glob("hero_*.json")):
            stats["local_files"] += 1
            cn_id = path.stem.replace("hero_", "")
            try:
                payload = json.loads(path.read_text(encoding="utf-8"))
                found = extract_build_candidates(payload)
                if found:
                    hero_candidates.setdefault(cn_id, []).extend(found)
            except Exception:
                continue

    # 2. Probe live Tencent endpoints
    async with httpx.AsyncClient(headers=TENCENT_HEADERS, follow_redirects=True, timeout=15.0) as client:
        try:
            rank_resp = await client.get(HERO_RANK_LIST_URL)
            if rank_resp.status_code == 200:
                rank_payload = parse_tencent_js(rank_resp.text)
                if isinstance(rank_payload, dict):
                    data_node = rank_payload.get("data", rank_payload)
                    if isinstance(data_node, dict):
                        for lane_val in data_node.values():
                            if isinstance(lane_val, list):
                                for rec in lane_val:
                                    if isinstance(rec, dict):
                                        cn_id = str(rec.get("hero_id") or rec.get("heroId") or "").strip()
                                        if cn_id:
                                            found = extract_build_candidates(rec)
                                            if found:
                                                stats["rank_records"] += len(found)
                                                hero_candidates.setdefault(cn_id, []).extend(found)
        except Exception as exc:
            print(f"[WARN] Could not fetch {HERO_RANK_LIST_URL}: {exc}")

        sem = asyncio.Semaphore(16)
        tasks = [fetch_hero_detail(client, sem, cn_id) for cn_id in champ_by_cn_id]
        results = await asyncio.gather(*tasks)
        for cn_id, payload in results:
            if not payload:
                continue
            stats["live_hero_files"] += 1
            found = extract_build_candidates(payload)
            if found:
                hero_candidates.setdefault(cn_id, []).extend(found)

    return hero_candidates, stats


def parse_cn_builds() -> None:
    (
        item_by_cn_id,
        item_by_cn_name,
        rune_by_cn_id,
        rune_by_cn_name,
        champ_by_cn_id,
        patch,
    ) = load_lookup_tables()

    hero_candidates, stats = asyncio.run(scrape_cn_builds_async(champ_by_cn_id))

    cn_presets: list[dict[str, Any]] = []
    champions_with_presets: set[str] = set()
    for cn_id, cands in hero_candidates.items():
        champ = champ_by_cn_id.get(cn_id)
        if not champ:
            continue
        champ_id = champ["id"]
        seen_signatures: set[tuple[str, ...]] = set()
        idx = 1
        for cand in cands:
            preset = map_candidate_to_preset(
                champ_id,
                idx,
                cand,
                item_by_cn_id,
                item_by_cn_name,
                rune_by_cn_id,
                rune_by_cn_name,
                patch,
            )
            if preset is None:
                continue
            sig = tuple(preset["build"]["itemIds"])
            if sig in seen_signatures:
                continue
            seen_signatures.add(sig)
            cn_presets.append(preset)
            champions_with_presets.add(champ_id)
            idx += 1

    existing_presets: list[dict[str, Any]] = []
    if PRESETS_PATH.exists():
        existing_presets = json.loads(PRESETS_PATH.read_text(encoding="utf-8"))

    preserved = [p for p in existing_presets if p.get("source") != "CN Live Server"]
    merged = preserved + cn_presets

    PRESETS_PATH.parent.mkdir(parents=True, exist_ok=True)
    PRESETS_PATH.write_text(
        json.dumps(merged, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print(
        f"[OK] Probed {stats['local_files']} local hero dumps, {stats['live_hero_files']} live hero.js files, "
        f"and {stats['rank_records']} rank records."
    )
    print(
        f"[OK] Merged {len(cn_presets)} 'CN Live Server' presets across "
        f"{len(champions_with_presets)} champions into {PRESETS_PATH} (total presets: {len(merged)})."
    )

    for sample_id in ("sylas", "volibear", "jax"):
        samples = [p for p in merged if p.get("championId") == sample_id and p.get("source") == "CN Live Server"]
        if samples:
            print(f"[SAMPLE] {sample_id}: {json.dumps(samples[0], ensure_ascii=False)}")
        else:
            print(f"[SAMPLE] {sample_id}: no CN Live Server preset found in endpoint payload.")


if __name__ == "__main__":
    parse_cn_builds()
