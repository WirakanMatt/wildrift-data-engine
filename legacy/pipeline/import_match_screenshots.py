#!/usr/bin/env python3
"""Spatial Wild Rift post-game screenshot importer."""
from __future__ import annotations

import argparse, hashlib, json, re, traceback
from dataclasses import dataclass, field
from datetime import datetime, timezone
from difflib import SequenceMatcher
from statistics import median
from pathlib import Path
from typing import Any, Sequence

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".heic", ".heif"}
ROLES = ("Solo", "Jungle", "Mid", "Duo", "Support")
ROW_Y0, ROW_H = .17, .132
KDA_RE = re.compile(r"^(\d{1,2})\s*/\s*(\d{1,2})\s*/\s*(\d{1,2})$")
TIMER_RE = re.compile(r"^(\d{1,2}):(\d{2})$")


@dataclass(frozen=True)
class OcrBox:
    text: str; score: float; x1: float; y1: float; x2: float; y2: float; cx: float; cy: float
    nx1: float = 0.; ny1: float = 0.; nx2: float = 0.; ny2: float = 0.; ncx: float = 0.; ncy: float = 0.

    @property
    def nx(self) -> float:
        return self.ncx

    @property
    def ny(self) -> float:
        return self.ncy


@dataclass
class Catalog:
    champions: list[dict[str, Any]]
    items: list[dict[str, Any]]


@dataclass
class Candidate:
    kind: str; image: Path; boxes: list[OcrBox]; result: str; blue_score: int; red_score: int
    queue: str; duration_minutes: float; players: list[dict[str, Any]]
    warnings: list[str] = field(default_factory=list); patch: str = "7.3g"


def extract_ocr_items(output: Any) -> list[tuple[Any, str, float]]:
    """Normalize RapidOCR v3 objects and legacy ``(result, elapsed)`` tuples."""
    if output is None:
        return []
    if any(hasattr(output, n) for n in ("boxes", "txts", "scores")):
        boxes, texts, scores = (getattr(output, n, None) for n in ("boxes", "txts", "scores"))
        boxes, texts, scores = ([] if boxes is None else boxes, [] if texts is None else texts, [] if scores is None else scores)
        return [(boxes[i] if i < len(boxes) else None, str(texts[i]), float(scores[i]) if i < len(scores) else 0.)
                for i in range(len(texts)) if texts[i] is not None and str(texts[i]).strip()]
    if isinstance(output, tuple) and output and output[0] is not None:
        return [(row[0], str(row[1]), float(row[2])) for row in output[0]
                if isinstance(row, (list, tuple)) and len(row) >= 3 and str(row[1]).strip()]
    return []


def normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.casefold().replace("’", "'"))


def _bounds(poly: Any) -> tuple[float, float, float, float]:
    try:
        points = [(float(p[0]), float(p[1])) for p in poly]
        return min(x for x, _ in points), min(y for _, y in points), max(x for x, _ in points), max(y for _, y in points)
    except (TypeError, ValueError, IndexError):
        return 0., 0., 0., 0.


def make_ocr_boxes(output: Any, width: int, height: int) -> list[OcrBox]:
    boxes = []
    for poly, text, score in extract_ocr_items(output):
        x1, y1, x2, y2 = _bounds(poly); cx, cy = (x1+x2)/2, (y1+y2)/2
        boxes.append(OcrBox(text.strip(), score, x1, y1, x2, y2, cx, cy, x1/width, y1/height, x2/width, y2/height, cx/width, cy/height))
    return boxes


def load_catalog(root: Path) -> Catalog:
    def read(name: str):
        with (root / "app/public/api/latest" / name).open(encoding="utf-8") as f: return json.load(f)
    return Catalog(read("champions.json"), read("items.json"))


def patch_version(root: Path) -> str:
    with (root / "app/public/api/latest/meta.json").open(encoding="utf-8") as f: return str(json.load(f)["patch"])


def classify_screen(boxes: Sequence[OcrBox]) -> str:
    top = " ".join(b.text for b in boxes if b.ncy < .16).casefold()
    if "stats" in top or "stat comparison" in top or "general" in top: return "stats_general"
    timer = any(TIMER_RE.fullmatch(b.text.strip()) for b in boxes if b.ncy < .16)
    kda = any(KDA_RE.fullmatch(re.sub(r"\s+", "", b.text)) for b in boxes if b.ncy < .16)
    return "scoreboard" if any(x in top for x in ("ranked", "legendary ranked", "pvp")) or (timer and kda) else "unknown"


def _int_token(text: str, lo=0, hi=150) -> int | None:
    text = text.strip().replace(",", "")
    if ":" in text or not re.fullmatch(r"\d+", text): return None
    value = int(text); return value if lo <= value <= hi else None


def extract_result_scoreline(boxes: Sequence[OcrBox]) -> tuple[str, int, int]:
    victory = next((b for b in boxes if re.fullmatch(r"VICTORY|DEFEAT", b.text.strip(), re.I)), None)
    if not victory: return "WIN", 0, 0
    result = "WIN" if victory.text.casefold() == "victory" else "LOSS"
    band = [b for b in boxes if abs(b.ncy-victory.ncy) < .055]
    left = sorted((b for b in band if victory.ncx-.18 < b.ncx < victory.ncx-.03), key=lambda b: b.ncx, reverse=True)
    right = sorted((b for b in band if victory.ncx+.03 < b.ncx < victory.ncx+.18), key=lambda b: b.ncx)
    blue = next((_int_token(b.text) for b in left if _int_token(b.text) is not None), 0)
    red = next((_int_token(b.text) for b in right if _int_token(b.text) is not None), 0)
    return result, blue, red


def extract_duration(boxes: Sequence[OcrBox]) -> float:
    for b in boxes:
        if b.nx < .35 and b.ny < .16:
            match = re.search(r"(\d{1,2})\s*[:：]\s*(\d{2})", b.text)
            if match and int(match.group(2)) < 60:
                return round(int(match.group(1))+int(match.group(2))/60, 2)
    return 0.


def extract_queue(boxes: Sequence[OcrBox]) -> str:
    top = " ".join(b.text for b in boxes if b.nx1 < .30 and b.ny1 < .15).casefold()
    return "Legendary Ranked" if "legendary" in top else "Ranked" if "ranked" in top else "Normal"


def _row_boxes(boxes: Sequence[OcrBox], row: int, team: str, split=.5):
    lo, hi = ROW_Y0+row*ROW_H, ROW_Y0+(row+1)*ROW_H
    return [b for b in boxes if lo <= b.ncy < hi and ((team == "blue" and b.ncx < split) or (team == "red" and b.ncx > split))]


def _kda(row):
    for b in sorted(row, key=lambda x: x.ncy):
        match = KDA_RE.fullmatch(re.sub(r"\s+", "", b.text))
        if match and b.ncy < ROW_Y0+ROW_H*.60: return b, tuple(map(int, match.groups()))
    return None, (0, 0, 0)


def _row_anchors(boxes: Sequence[OcrBox], height: int, width: int, kind: str = "scoreboard") -> dict[tuple[str, int], dict[str, float]]:
    """Build pixel anchors; X values use W and Y values use H exclusively."""
    anchors: dict[tuple[str, int], dict[str, float]] = {}
    if kind == "scoreboard":
        specs = (("blue", .179, .386, .422), ("red", .580, .787, .823))
        row0 = .198
    else:
        specs = (("blue", .158, None, None), ("red", .578, None, None))
        row0 = .207
    for team, name_target, gold_target_x1, gold_target_x2 in specs:
        row_names: dict[int, list[OcrBox]] = {}
        row_gold: dict[int, list[OcrBox]] = {}
        for row in range(5):
            expected = row0 + row * .1335
            names = [b for b in boxes if abs(b.ncy - expected) < .060
                     and ((team == "blue" and .145 <= b.nx1 <= .285) or (team == "red" and .545 <= b.nx1 <= .685))
                     and not re.search(r"\d", b.text)]
            row_names[row] = names
            if kind == "scoreboard":
                row_gold[row] = [b for b in boxes if abs(b.ncy - expected) < .060
                                 and abs(b.nx1 - gold_target_x1) < .035
                                 and abs(b.nx2 - gold_target_x2) < .035
                                 and _int_token(b.text, 3000, 40000) is not None]
        observed_y = {row: median([b.y1 for b in values]) for row, values in row_gold.items() if values} if kind == "scoreboard" else {row: median([b.y1 for b in values]) for row, values in row_names.items() if values}
        observed_stride = median([observed_y[b] - observed_y[a] for a, b in zip(sorted(observed_y), sorted(observed_y)[1:])]) if len(observed_y) > 1 else .1335 * height
        for row in range(5):
            if row in observed_y:
                top = observed_y[row]
            elif observed_y:
                nearest = min(observed_y, key=lambda r: abs(r-row))
                top = observed_y[nearest] + (row-nearest) * observed_stride
            else:
                top = (row0 + row*.1335) * height
            names = row_names.get(row, [])
            name_x = median([b.x1 for b in names]) if names else name_target * width
            if kind == "scoreboard":
                gold = row_gold.get(row, [])
                gold_x1 = median([b.x1 for b in gold]) if gold else gold_target_x1 * width
                gold_x2 = median([b.x2 for b in gold]) if gold else gold_target_x2 * width
            else:
                gold_x1 = gold_x2 = 0.
            anchors[(team, row)] = {"name_x1": name_x, "gold_x1": gold_x1, "gold_x2": gold_x2, "row_y_top": top}
    return anchors


def parse_kda_fragments(fragments: Sequence[str]) -> tuple[int, int, int] | None:
    text = " ".join(fragments)
    normalized = text.replace("//", "/")
    normalized = re.sub(r"(?<=\d)[|lI](?=\d)", "/", normalized)
    match = re.search(r"(\d{1,2})\s*/\s*(\d{1,2})\s*/\s*(\d{1,2})", normalized)
    if match:
        return tuple(int(part) for part in match.groups())
    slash_number = [int(value) for fragment in fragments for value in re.findall(r"/\s*(\d{1,2})\s*/", fragment)]
    standalone = [int(value) for fragment in fragments if not re.search(r"/", fragment) for value in re.findall(r"(?<!\d)\d{1,2}(?!\d)", fragment)]
    if slash_number and len(standalone) >= 2:
        return standalone[0], slash_number[0], standalone[-1]
    values = re.findall(r"(?<!\d)(\d{1,2})(?!\d)", normalized)
    if len(values) >= 4:
        return int(values[0]), int(values[1]), int(values[-1])
    return tuple(map(int, values[:3])) if len(values) >= 3 else None


def _x_nms(items: Sequence[tuple[Any, str, float]]) -> list[tuple[Any, str, float]]:
    ordered = sorted(items, key=lambda item: _bounds(item[0])[0])
    kept: list[tuple[Any, str, float]] = []
    for item in ordered:
        x1, _, x2, _ = _bounds(item[0]); width = max(1., x2-x1); duplicate = False
        for old in list(kept):
            ox1, _, ox2, _ = _bounds(old[0]); overlap = max(0., min(x2, ox2)-max(x1, ox1)) / min(width, max(1., ox2-ox1))
            if overlap > .45:
                old_width = max(1., ox2-ox1)
                if old_width >= width: duplicate = True; break
                kept.remove(old)
        if not duplicate: kept.append(item)
    return sorted(kept, key=lambda item: _bounds(item[0])[0])


def _focused_kda(image, engine, anchor: dict[str, float], height: int) -> tuple[int, int, int] | None:
    import cv2, numpy as np
    x1 = max(0, int(anchor["gold_x1"] - .230*height)); x2 = min(image.shape[1], int(anchor["gold_x1"] - .025*height))
    base_y1 = int(anchor["row_y_top"] - .010*height); base_y2 = int(anchor["row_y_top"] + .048*height)
    def run_ocr(padded, direct=False):
        try:
            output = engine(padded, use_det=False, use_cls=False, use_rec=True) if direct else engine(padded)
        except TypeError:
            output = engine(padded)
        items = _x_nms(extract_ocr_items(output))
        return parse_kda_fragments([text for _, text, _ in items])

    attempts = ((x1, x2, 0, 0), (x1+1, x2 - int(.004*image.shape[1]), 3, -2), (x1+1, x2 - int(.004*image.shape[1]), 0, -2), (x1, x2, -3, -3))
    for x1_attempt, x2_attempt, y1_shift, y2_shift in attempts:
        y1 = max(0, base_y1 + y1_shift); y2 = min(image.shape[0], base_y2 + y2_shift)
        crop = image[y1:y2, x1_attempt:x2_attempt]
        if crop.size == 0:
            continue
        up = cv2.resize(crop, None, fx=2.5, fy=2.5, interpolation=cv2.INTER_CUBIC)
        padded = cv2.copyMakeBorder(up, 28, 28, 36, 36, cv2.BORDER_REPLICATE)
        parsed = run_ocr(padded)
        if parsed is not None:
            return parsed
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        bright = cv2.normalize(gray, None, 0, 255, cv2.NORM_MINMAX)
        bright = cv2.createCLAHE(clipLimit=1.5, tileGridSize=(8, 8)).apply(bright)
        bright = cv2.cvtColor(cv2.resize(bright, None, fx=3.0, fy=3.0, interpolation=cv2.INTER_CUBIC), cv2.COLOR_GRAY2BGR)
        bright = cv2.copyMakeBorder(bright, 28, 28, 36, 36, cv2.BORDER_REPLICATE)
        parsed = run_ocr(bright)
        if parsed is not None:
            return parsed
        parsed = run_ocr(padded, direct=True)
        if parsed is not None:
            return parsed
    return None


def _name(row, team, right=None):
    name_lo, name_hi = ((.155, .285) if team == "blue" else (.555, .685))
    words = [b.text.strip() for b in sorted(row, key=lambda x: x.ncx)
             if b.ncy < ROW_Y0+ROW_H*.55 and name_lo <= b.nx1 <= name_hi
             and not (.455 < b.ncx < .545) and not (b.ncx > .83 or .43 < b.ncx < .47)
             and (right is None or b.ncx < right) and not re.search(r"\d", b.text)]
    return " ".join(words) or "Unknown player"


def _gold(row, left):
    for b in sorted(row, key=lambda x: x.ncx):
        value = _int_token(b.text, 3000, 40000)
        if value is not None and b.ncx > (left or 0) and b.ncy < ROW_Y0+ROW_H*.60: return value
    return 0


def parse_scoreboard_rows(boxes: Sequence[OcrBox], split=.5, image=None, engine=None, warnings=None) -> list[dict[str, Any]]:
    players=[]
    anchors = _row_anchors(boxes, image.shape[0], image.shape[1]) if image is not None else {}
    for team in ("blue", "red"):
        for row, role in enumerate(ROLES):
            rb = _row_boxes(boxes, row, team, split); kb, stats = _kda(rb); k, d, a = stats
            if image is not None and engine is not None:
                focused = _focused_kda(image, engine, anchors[(team, row)], image.shape[0])
                if focused is not None:
                    k, d, a = focused
            players.append({"team":team,"role":role,"summonerName":_name(rb, team, kb.ncx if kb else None),"championId":"unknown","kills":k,"deaths":d,"assists":a,"gold":_gold(rb,kb.ncx if kb else None),"damageDealt":0,"damageTaken":0,"healingAndShielding":0,"itemIds":[],"_row":row})
    return players


def extract_team_score(players: Sequence[dict[str, Any]], team: str) -> int:
    return sum(int(player.get("kills", 0)) for player in players if player.get("team") == team)


def _parts(text):
    return [p for p in text.replace(",", "").split() if re.fullmatch(r"\d+(?:\.\d+)?%?", p)]


def parse_general_row(row_boxes: Sequence[OcrBox], team: str, row: int, split=.5) -> dict[str, Any]:
    start, end = ((.16, split-.02) if team == "blue" else (split+.02, .94)); width=end-start
    name_lo, name_hi = ((.155, .285) if team == "blue" else (.555, .685))
    name = " ".join(b.text.strip() for b in sorted(row_boxes,key=lambda x:x.ncx)
                    if b.ncy < ROW_Y0+row*ROW_H+ROW_H*.50 and name_lo <= b.nx1 <= name_hi
                    and not (.455 < b.ncx < .545) and not (b.ncx > .83 or .43 < b.ncx < .47)
                    and not re.search(r"\d",b.text)) or "Unknown player"
    columns=[[] for _ in range(5)]
    for b in row_boxes:
        if b.ncy < ROW_Y0+row*ROW_H+ROW_H*.42 or not start <= b.ncx <= end: continue
        col=min(4,max(0,int((b.ncx-start)/width*5)))
        columns[col].extend(_parts(b.text))
    def first(col, percent=False):
        for part in columns[col]:
            if percent == part.endswith("%"): return float(part[:-1]) if percent else int(part)
        return 0
    return {"team":team,"role":ROLES[row],"summonerName":name,"_row":row,"damageDealt":first(0),"damageTaken":first(1),"healingAndShielding":first(2),"killParticipationPct":first(3,True),"gold":first(4)}


def parse_general_rows(boxes, split=.5):
    return [parse_general_row(_row_boxes(boxes,row,team,split),team,row,split) for team in ("blue","red") for row in range(5)]


def _sim(a,b): return SequenceMatcher(None,normalize(a),normalize(b)).ratio()


def pair_candidates(scoreboards: Sequence[Candidate], generals: Sequence[Candidate]):
    used=set(); pairs=[]
    for score in scoreboards:
        best=None
        for index, general in enumerate(generals):
            if index in used or (score.result,score.blue_score,score.red_score)!=(general.result,general.blue_score,general.red_score): continue
            overlap=sum(max((_sim(a["summonerName"],b["summonerName"]) for b in general.players),default=0)>=.72 for a in score.players)
            if overlap >= 3 and (best is None or overlap > best[0]): best=(overlap,index,general)
        if best: used.add(best[1]); pairs.append((score,best[2]))
        else: pairs.append((score,None))
    return pairs


def merge_candidate(score: Candidate, general: Candidate | None, summoner: str) -> dict[str, Any]:
    players=[]; warnings=list(score.warnings)
    for i, source in enumerate(score.players):
        stats=general.players[i] if general else {}; row=dict(source)
        score_candidates = dict(source.get("_championCandidates", []))
        stats_candidates = dict(stats.get("_championCandidates", []))
        combined = sorted({*score_candidates, *stats_candidates}, key=lambda champion: .45*score_candidates.get(champion, 0.) + .55*stats_candidates.get(champion, 0.), reverse=True)
        chosen = None
        used_team = {p.get("championId") for p in players if p.get("team") == source.get("team")}
        for champion in combined:
            confidence = .45*score_candidates.get(champion, 0.) + .55*stats_candidates.get(champion, 0.)
            if champion not in used_team or confidence > .72:
                chosen = champion; break
        if chosen:
            row["championId"] = chosen
        for key in ("damageDealt","damageTaken","healingAndShielding","killParticipationPct"): row[key]=stats.get(key,row.get(key,0))
        if general and source.get("gold") and stats.get("gold") and source["gold"] != stats["gold"]: warnings.append(f"Gold mismatch for {source['summonerName']}.")
        row.pop("_row",None); row.pop("_championCandidates",None); row["isMe"]=_sim(row["summonerName"],summoner)>=.72; players.append(row)
    me=next((p for p in players if p["isMe"]),None); played=datetime.fromtimestamp(score.image.stat().st_mtime,timezone.utc).isoformat(); digest=hashlib.sha1(f"{score.image.resolve()}:{played}".encode()).hexdigest()[:12]
    return {"id":f"screenshot_{digest}","playedAt":played,"patch":score.patch,"queue":score.queue,"durationMinutes":score.duration_minutes,"result":score.result,"blueScore":score.blue_score,"redScore":score.red_score,"myTeam":me["team"] if me else "blue","myRole":me["role"] if me else "Solo","myChampionId":me["championId"] if me else "unknown","players":players,"source":"screenshot_ocr","parseWarnings":warnings}


# Public name used by callers that treat scoreboard/general records as a pair.
merge_pair = merge_candidate


def _cv2():
    import cv2
    return cv2


def load_icon_templates(directory: Path, size: int = 48, mask_badge: bool = True, extra_directories: Sequence[Path] = ()) -> dict[str, tuple[Any, Any, Any]]:
    """Load masked BGR templates and masked HSV histograms once per run."""
    import cv2, numpy as np
    templates = {}
    radius = int(round(size * .39)) if size == 48 else int(round(size * .39))
    paths = list(directory.glob("*.png")) + list(directory.glob("*.jpg")) + list(directory.glob("*.jpeg"))
    for extra in extra_directories:
        paths.extend(extra.glob("*.png")); paths.extend(extra.glob("*.jpg")); paths.extend(extra.glob("*.jpeg"))
    for path in paths:
        image = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
        if image is None: continue
        if image.ndim == 3 and image.shape[2] == 4:
            alpha = image[:, :, 3:4].astype(np.float32) / 255.
            navy = np.full(image[:, :, :3].shape, (28, 22, 18), dtype=np.float32)
            image = (image[:, :, :3].astype(np.float32) * alpha + navy * (1-alpha)).astype(np.uint8)
        elif image.ndim == 2:
            image = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
        image = cv2.resize(image, (size, size), interpolation=cv2.INTER_AREA)
        mask = np.zeros((size, size), dtype=np.uint8)
        if not mask_badge:
            mask[:, :] = 255
        else:
            cv2.circle(mask, (size//2, size//2), int(size*.38) if size == 64 else radius, 255, -1)
            if size == 64:
                mask[int(size*.78):, :] = 0
        hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
        hist = cv2.normalize(cv2.calcHist([hsv], [0, 1], mask, [18, 16], [0, 180, 0, 256]), None).flatten()
        templates[path.stem] = (image, mask, hist)
    return templates


def _hist_corr(hsv, mask, template_hist):
    cv2 = _cv2()
    hist = cv2.normalize(cv2.calcHist([hsv], [0, 1], mask, [18, 16], [0, 180, 0, 256]), None).flatten()
    return max(0., float(cv2.compareHist(hist, template_hist, cv2.HISTCMP_CORREL)))


def cache_icons(catalog: Catalog, root: Path):
    import httpx
    dirs=(root/"pipeline/icon_cache/champions",root/"pipeline/icon_cache/items"); warnings=[]
    failed_path = root / "pipeline/icon_cache/.failed_icons.json"
    try: failed = set(json.loads(failed_path.read_text(encoding="utf-8")))
    except (FileNotFoundError, json.JSONDecodeError, TypeError): failed = set()
    for d in dirs:d.mkdir(parents=True,exist_ok=True)
    with httpx.Client(follow_redirects=True,timeout=5.0) as client:
        item_rows = [row for row in catalog.items if row.get("tier", "completed") in ("completed", "boots")]
        for rows,key,directory in ((catalog.champions,"avatar",dirs[0]),(item_rows,"icon",dirs[1])):
            for row in rows:
                target=directory/f"{row.get('id','')}.png"
                icon_id = str(row.get("id", ""))
                if target.exists() or not icon_id or not row.get(key) or icon_id in failed: continue
                try:
                    print(f"[icons] downloading {icon_id}")
                    response=client.get(str(row[key]));response.raise_for_status();target.write_bytes(response.content)
                except Exception as exc:
                    failed.add(icon_id)
                    if not (getattr(exc, "response", None) is not None and getattr(exc.response, "status_code", None) == 404):
                        warnings.append(f"Could not cache {icon_id}: {exc}")
    failed_path.write_text(json.dumps(sorted(failed), indent=2) + "\n", encoding="utf-8")
    return dirs[0],dirs[1],warnings


def _icon_score(crop, template):
    cv2=_cv2(); crop=cv2.resize(crop,(48,48));template=cv2.resize(template,(48,48)); corr=cv2.matchTemplate(crop,template,cv2.TM_CCOEFF_NORMED)[0][0]
    hsv_a,hsv_b=cv2.cvtColor(crop,cv2.COLOR_BGR2HSV),cv2.cvtColor(template,cv2.COLOR_BGR2HSV); ha=cv2.normalize(cv2.calcHist([hsv_a],[0,1],None,[16,16],[0,180,0,256]),None).flatten();hb=cv2.normalize(cv2.calcHist([hsv_b],[0,1],None,[16,16],[0,180,0,256]),None).flatten()
    return max(0.,min(1.,.60*((corr+1)/2)+.40*max(0.,float(cv2.compareHist(ha,hb,cv2.HISTCMP_CORREL)))))


def match_icon(crop, directory):
    cv2=_cv2(); best=(None,0.)
    if crop is None or crop.size==0:return best
    for path in directory.glob("*.png"):
        template=cv2.imread(str(path))
        if template is not None:
            score=_icon_score(crop,template)
            if score>best[1]:best=(path.stem,score)
    return best


def match_portrait_candidates(image, team, row, kind, templates, anchors):
    import cv2
    height, width = image.shape[:2]
    anchor = anchors[(team, row)]
    diameter = (.0909 if kind == "scoreboard" else .1000) * height
    center_x = anchor["name_x1"] - (.059 if kind == "scoreboard" else .072) * height
    center_y = anchor["row_y_top"] + (.037 if kind == "scoreboard" else .038) * height
    side = 1.55 * diameter
    x1, y1 = max(0, int(center_x-side/2)), max(0, int(center_y-side/2))
    x2, y2 = min(width, int(center_x+side/2)), min(height, int(center_y+side/2))
    patch = image[y1:y2, x1:x2]
    if patch.size == 0: return []
    patch = cv2.resize(patch, (max(65, int(round(side/diameter*64))),)*2, interpolation=cv2.INTER_CUBIC)
    candidates=[]
    for template_key, (template, mask, template_hist) in templates.items():
        response = cv2.matchTemplate(patch, template, cv2.TM_CCOEFF_NORMED, mask=mask)
        response = __import__("numpy").nan_to_num(response, nan=-1.0, posinf=-1.0, neginf=-1.0)
        _, peak, _, location = cv2.minMaxLoc(response)
        sub = patch[location[1]:location[1]+64, location[0]:location[0]+64]
        if sub.shape[:2] != (64,64): continue
        champion_id = template_key.split("__", 1)[0]
        candidates.append((champion_id, .90*float(peak)+.10*_hist_corr(cv2.cvtColor(sub,cv2.COLOR_BGR2HSV),mask,template_hist)))
    return sorted(candidates, key=lambda item:item[1], reverse=True)[:5]


def match_item_slots(image, team, row, templates, anchors):
    """Match six scoreboard slots, ignoring empty/dark slots."""
    cv2 = _cv2(); height, width = image.shape[:2]; anchor = anchors[(team, row)]
    size = .0303 * height; pitch = .0430 * height; center_y = anchor["row_y_top"] + .067 * height
    ids, warnings = [], []
    for slot in range(6):
        center_x = anchor["gold_x2"] - (.2650 - slot*.0430) * height
        padded = 1.45 * size
        x1, x2 = max(0, int(center_x-padded/2)), min(width, int(center_x+padded/2))
        y1, y2 = max(0, int(center_y-padded/2)), min(image.shape[0], int(center_y+padded/2))
        crop = image[y1:y2, x1:x2]
        if crop.size == 0: continue
        inner_side = max(2, int(size*.70)); cx0, cy0 = crop.shape[1]//2, crop.shape[0]//2
        inner = crop[max(0,cy0-inner_side//2):cy0+inner_side//2, max(0,cx0-inner_side//2):cx0+inner_side//2]
        gray = cv2.cvtColor(inner, cv2.COLOR_BGR2GRAY)
        if float(gray.mean()) < 42 and float(gray.std()) < 18: continue
        patch = cv2.resize(crop, (max(41, int(round(padded/size*40))),)*2, interpolation=cv2.INTER_CUBIC)
        best_id, best_score = None, 0.
        for item_id, (template, _, _) in templates.items():
            inner_templ = template[3:37, 3:37]
            center_mask = __import__("numpy").full((34,34), 255, dtype="uint8")
            hsv_template = cv2.cvtColor(inner_templ, cv2.COLOR_BGR2HSV)
            hist = cv2.normalize(cv2.calcHist([hsv_template], [0,1], center_mask, [18,16], [0,180,0,256]), None).flatten()
            response = cv2.matchTemplate(patch, inner_templ, cv2.TM_CCOEFF_NORMED)
            response = __import__("numpy").nan_to_num(response, nan=-1.0, posinf=-1.0, neginf=-1.0)
            _, tm_peak, _, location = cv2.minMaxLoc(response)
            sub = patch[location[1]:location[1]+34, location[0]:location[0]+34]
            if sub.shape[:2] != (34,34): continue
            score = .75*float(tm_peak) + .25*_hist_corr(cv2.cvtColor(sub,cv2.COLOR_BGR2HSV),center_mask,hist)
            if score > best_score: best_id,best_score=item_id,score
        if best_id and best_score >= .56: ids.append(best_id)
        elif best_score < .56: warnings.append(f"Low-confidence item slot for {team} row {row}: {best_score:.2f}")
    return ids, warnings


def save_debug_overlay(path,boxes,root,regions=None):
    cv2=_cv2();image=cv2.imread(str(path))
    if image is None:return
    for b in boxes:cv2.rectangle(image,(int(b.x1),int(b.y1)),(int(b.x2),int(b.y2)),(0,220,0),2)
    for color, label, rects in regions or []:
        for index, (x1,y1,x2,y2) in enumerate(rects):
            cv2.rectangle(image,(int(x1),int(y1)),(int(x2),int(y2)),color,2)
            cv2.putText(image,f"{label}{index}",(int(x1),int(y1)-3),cv2.FONT_HERSHEY_SIMPLEX,.45,color,1)
    target=root/"pipeline/raw_cn_dump/ocr_debug";target.mkdir(parents=True,exist_ok=True);cv2.imwrite(str(target/f"{path.stem}_debug.jpg"),image)


def ocr_image(path: Path, engine):
    from PIL import Image
    image=Image.open(path).convert("RGB");return image,make_ocr_boxes(engine(image),image.width,image.height)


def parse_image(path,engine,catalog,patch,champion_cache=None,item_cache=None,debug=False,root=None):
    image,boxes=ocr_image(path,engine);kind=classify_screen(boxes);result,blue,red=extract_result_scoreline(boxes);warnings=[] if kind!="unknown" else ["Could not classify screenshot."]
    if kind == "scoreboard":
        import cv2, numpy as np
        frame = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
        players = parse_scoreboard_rows(boxes, image=frame, engine=engine, warnings=warnings)
        duration,queue=extract_duration(boxes),extract_queue(boxes)
        blue_kills, red_kills = extract_team_score(players, "blue"), extract_team_score(players, "red")
        if blue_kills != blue: warnings.append(f"Blue kill sum {blue_kills} does not match scoreline {blue}.")
        if red_kills != red: warnings.append(f"Red kill sum {red_kills} does not match scoreline {red}.")
    else:
        players=parse_general_rows(boxes);duration,queue=0.,"Normal"
    anchors = None
    if debug and root:
        import cv2, numpy as np
        frame = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR); anchors = _row_anchors(boxes, frame.shape[0], frame.shape[1], kind); h = frame.shape[0]
        portraits=[]; kdas=[]; items=[]
        for team in ("blue", "red"):
            for row in range(5):
                anchor=anchors[(team,row)]; d=(.0909 if kind=="scoreboard" else .1000)*h; cx=anchor["name_x1"]-(.059 if kind=="scoreboard" else .072)*h; cy=anchor["row_y_top"]+(.037 if kind=="scoreboard" else .038)*h; portraits.append((cx-d/2,cy-d/2,cx+d/2,cy+d/2))
                if kind=="scoreboard":
                    kdas.append((anchor["gold_x1"]-.230*h,anchor["row_y_top"]-.010*h,anchor["gold_x1"]-.025*h,anchor["row_y_top"]+.048*h))
                    for slot in range(6):
                        icx=anchor["gold_x2"]-(.2650-slot*.0430)*h; s=.0303*h; items.append((icx-.725*s,anchor["row_y_top"]+.067*h-.725*s,icx+.725*s,anchor["row_y_top"]+.067*h+.725*s))
        save_debug_overlay(path,boxes,root,[((0,220,0),"P",portraits),((0,220,220),"K",kdas),((255,255,0),"I",items)])
    if champion_cache:
        import cv2,numpy as np
        image=cv2.cvtColor(np.array(image),cv2.COLOR_RGB2BGR);visual_kind=kind if kind!="unknown" else "scoreboard"
        anchors = _row_anchors(boxes, image.shape[0], image.shape[1], visual_kind)
        skin_dir = champion_cache.parent / "skin_overrides"
        champion_templates = load_icon_templates(champion_cache, 64, extra_directories=(skin_dir,) if skin_dir.exists() else ())
        item_templates = load_icon_templates(item_cache, 40, mask_badge=False) if item_cache else {}
        for row in players:
            candidates = match_portrait_candidates(image,row["team"],row["_row"],visual_kind,champion_templates,anchors)
            row["_championCandidates"] = candidates
            row["championId"] = candidates[0][0] if candidates else "unknown"
            confidence = candidates[0][1] if candidates else 0.
            if confidence<.50:warnings.append(f"Low-confidence champion portrait for {row['summonerName']}: {confidence:.2f}")
            if kind == "scoreboard" and item_cache:
                row["itemIds"], item_warnings = match_item_slots(image, row["team"], row["_row"], item_templates, anchors)
                warnings.extend(item_warnings)
    return Candidate(kind,path,boxes,result,blue,red,queue,duration,players,warnings,patch)


def import_screenshots(input_dir,output,summoner,root,*,dry_run=False,debug_crops=False,replace=False):
    catalog=load_catalog(root);patch=patch_version(root);champion_cache,item_cache,cache_warnings=cache_icons(catalog,root)
    try:
        from rapidocr import RapidOCR
    except ImportError:
        from rapidocr_onnxruntime import RapidOCR
    engine=RapidOCR()  # exactly one OCR engine for this run
    images=sorted(p for p in input_dir.iterdir() if p.is_file() and p.suffix.casefold() in IMAGE_EXTENSIONS)
    if not images:raise FileNotFoundError(f"No screenshots found in {input_dir}")
    records=[parse_image(p,engine,catalog,patch,champion_cache,item_cache,debug_crops,root) for p in images];scores=[r for r in records if r.kind=="scoreboard"];generals=[r for r in records if r.kind=="stats_general"]
    matches=[merge_candidate(s,g,summoner) for s,g in pair_candidates(scores,generals)]
    for match in matches:match["parseWarnings"]=cache_warnings+match.get("parseWarnings",[])
    if not replace and output.exists():
        old=json.loads(output.read_text(encoding="utf-8"));old=old.get("matches",old) if isinstance(old,dict) else old
        if isinstance(old,list):matches=[m for m in old if not str(m.get("id","")).startswith("screenshot_")]+matches
    if not dry_run:output.parent.mkdir(parents=True,exist_ok=True);output.write_text(json.dumps({"matches":matches},indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    return matches


def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("--input",type=Path,required=True);parser.add_argument("--summoner",required=True);parser.add_argument("--output",type=Path,required=True);parser.add_argument("--dry-run",action="store_true");parser.add_argument("--debug-crops",action="store_true");parser.add_argument("--replace",action="store_true");args=parser.parse_args(argv)
    try:
        matches=import_screenshots(args.input,args.output,args.summoner,Path(__file__).resolve().parent.parent,dry_run=args.dry_run,debug_crops=args.debug_crops,replace=args.replace);print(f"{'Parsed' if args.dry_run else 'Wrote'} {len(matches)} match(es)");return 0
    except Exception:traceback.print_exc();return 1


if __name__ == "__main__":raise SystemExit(main())
