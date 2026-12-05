"""Parse champion ability damage from the cached Tencent CN hero files (Patch 7.3).

Source: pipeline/raw_cn_dump/heroes/hero_<id>.json, fetched by parse_cn_champions.py
from the public Tencent hero endpoint. Each active spell has one tooltip per rank
(`detail`) with the damage formula in parentheses, e.g.
    "造成15（15+100%额外攻击力）物理伤害"  or  "造成74物理伤害（5+110%攻击力+6.5%额外）"
and per-rank variables such as `cd = 13/12/11/10`.

Output per ability matches the app's `Ability` type, plus provenance fields:
    {"id", "name", "damageType", "base", "scaling", "cooldown", "hits", "canCrit",
     "triggersOnHit", "source": "cn-7.3-tooltip", "parseNotes": [...]}

Hand-calibrated kits in overrides.json are never replaced. This module only fills
champions whose `abilities` list is empty, and adds a `hardCC` flag (Heuristic,
from tooltip keywords) used to gate Ice Overlord.

Usage:
    python parse_cn_abilities.py --validate   # compare against hand-calibrated kits
    python parse_cn_abilities.py --apply      # write into generated + app JSON
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
RAW_HERO_DIR = ROOT / "pipeline" / "raw_cn_dump" / "heroes"
TARGETS = [
    ROOT / "pipeline" / "generated" / "champions_full.json",
    ROOT / "app" / "public" / "api" / "latest" / "champions.json",
    ROOT / "app" / "public" / "api" / "latest" / "champions_full.json",
]
SOURCE_TAG = "cn-7.3-tooltip"

DAMAGE_TYPES = {"物理": "physical", "魔法": "magic", "真实": "true"}
NUM = r"\d+(?:\.\d+)?"
# value（formula）type伤害   or   value type伤害（formula）
OPEN, CLOSE = r"[（(]", r"[）)]"
PAT_A = re.compile(rf"({NUM})\s*{OPEN}([^（）()]*){CLOSE}\s*(物理|魔法|真实)伤害")
PAT_B = re.compile(rf"({NUM})\s*(物理|魔法|真实)伤害\s*{OPEN}([^（）()]*){CLOSE}")
PAT_C = re.compile(rf"({NUM})\s*额外\s*(物理|魔法|真实)伤害\s*{OPEN}([^（）()]*){CLOSE}")
PAT_D = re.compile(rf"相当于\s*({NUM})\s*加上\s*(?:目标|其)?(已损失生命值|最大生命值|当前生命值)\s*({NUM})%[^的]{{0,40}}的(物理|魔法|真实)伤害")
PAT_E = re.compile(rf"相当于\s*(?:其|目标)?\s*({NUM})%\s*(最大生命值|当前生命值|已损失生命值)的(物理|魔法|真实)伤害")
PAT_F = re.compile(rf"({NUM})\s*{OPEN}([^（）()]*){CLOSE}\s*加上相当于([^的]{{0,20}}?)(额外生命值|最大生命值)\s*({NUM})%的(物理|魔法|真实)伤害")

# Ratio stat names -> AbilityScaling keys. Order matters: longer, more specific first.
RATIO_KEYS: list[tuple[str, str]] = [
    ("目标最大生命值", "targetMaxHP"),
    ("目标已损失生命值", "targetMissingHP"),
    ("目标额外生命值", "targetBonusHP"),
    ("额外攻击力", "bonusAD"),
    ("总攻击力", "totalAD"),
    ("攻击力", "totalAD"),
    ("法术强度", "ap"),
    ("额外生命值", "bonusHP"),
    ("最大生命值", "maxHP"),
    ("生命值上限", "maxHP"),
    ("额外护甲", "bonusArmor"),
    ("额外魔法抗性", "bonusMR"),
    ("额外魔抗", "bonusMR"),
]

# Keywords for immobilizing crowd control (Ice Overlord trigger "定身"). Heuristic.
HARD_CC_WORDS = ["击晕", "眩晕", "晕眩", "定身", "禁锢", "击飞", "压制", "冰冻", "睡眠", "入睡", "昏睡", "嘲讽", "魅惑", "恐惧", "束缚"]

SLOTS = ["q", "w", "e", "r"]


def parse_formula(formula: str, damage_type: str = "magic") -> tuple[float | None, dict[str, float], list[str]]:
    """'15+100%额外攻击力' -> (15, {'bonusAD': 1.0}, notes).

    Some tooltips omit the stat name ('15+30%'). Those ratios are assumed to be
    AP for magic damage and bonus AD for physical damage (Heuristic, noted).
    """
    notes: list[str] = []
    terms = [t.strip() for t in re.split(r"\s*\+\s*", formula) if t.strip()]
    base: float | None = None
    scaling: dict[str, float] = {}
    for i, term in enumerate(terms):
        m = re.fullmatch(rf"({NUM})%", term)
        if m and i > 0:
            key = "bonusAD" if damage_type == "physical" else "ap"
            scaling[key] = scaling.get(key, 0.0) + float(m.group(1)) / 100
            notes.append(f"unnamed ratio assumed {key}")
            continue
        m = re.fullmatch(rf"额外({NUM})%攻击力", term)
        if m:
            scaling["bonusAD"] = scaling.get("bonusAD", 0.0) + float(m.group(1)) / 100
            continue
        m = re.fullmatch(rf"({NUM})%(.+)", term)
        if m:
            pct = float(m.group(1)) / 100
            name = m.group(2).replace(" ", "").replace("自身", "")
            name = name.replace("额外armour_ratio", "额外护甲").replace("armour_ratio", "额外护甲")
            if name == "最大":
                name = "最大生命值"
            key = next((k for word, k in RATIO_KEYS if name == word or name.startswith(word)), None)
            if key is None:
                notes.append(f"unmapped ratio '{term}'")
                continue
            scaling[key] = scaling.get(key, 0.0) + pct
            continue
        m = re.fullmatch(rf"({NUM})\s*-\s*({NUM})\s*随等级成长", term)
        if m and i == 0:
            base = float(m.group(1))
            notes.append("level-scaled base; using level-1 value")
            continue
        m = re.fullmatch(NUM, term)
        if m and i == 0:
            base = float(term)
            continue
        notes.append(f"unparsed term '{term}'")
    return base, scaling, notes


def first_damage(text: str) -> tuple[float, dict[str, float], str, list[str], int] | None:
    """Return (base, scaling, damageType, notes, matchStart) for the first damage instance."""
    candidates = []

    # "200（200+100%额外攻击力）加上相当于…额外生命值35%的物理伤害" (base formula plus %HP rider)
    m = PAT_F.search(text)
    if m:
        dtype = DAMAGE_TYPES[m.group(6)]
        base, scaling, notes = parse_formula(m.group(2), dtype)
        on_target = "目标" in m.group(3) or "其" in m.group(3)
        key = ({"额外生命值": "targetBonusHP", "最大生命值": "targetMaxHP"} if on_target else HP_RIDER_KEYS)[m.group(4)]
        scaling[key] = scaling.get(key, 0.0) + float(m.group(5)) / 100
        candidates.append((base if base is not None else float(m.group(1)), scaling, dtype, notes, m.start()))
    m = PAT_A.search(text)
    if m:
        dtype = DAMAGE_TYPES[m.group(3)]
        base, scaling, notes = parse_formula(m.group(2), dtype)
        candidates.append((base if base is not None else float(m.group(1)), scaling, dtype, notes, m.start()))
    for pat in (PAT_B, PAT_C):
        m = pat.search(text)
        if m:
            dtype = DAMAGE_TYPES[m.group(2)]
            base, scaling, notes = parse_formula(m.group(3), dtype)
            candidates.append((base if base is not None else float(m.group(1)), scaling, dtype, notes, m.start()))
    # "相当于150加上目标已损失生命值15%…的真实伤害"
    m = PAT_D.search(text)
    if m:
        candidates.append((float(m.group(1)), {TARGET_HP_KEYS[m.group(2)]: float(m.group(3)) / 100},
                           DAMAGE_TYPES[m.group(4)], target_hp_notes(m.group(2)), m.start()))
    # "相当于其6%最大生命值的真实伤害" (percent target HP only)
    m = PAT_E.search(text)
    if m:
        candidates.append((0.0, {TARGET_HP_KEYS[m.group(2)]: float(m.group(1)) / 100},
                           DAMAGE_TYPES[m.group(3)], target_hp_notes(m.group(2)), m.start()))
    if not candidates:
        return None
    # Earliest damage instance in the tooltip; PAT_F wins ties because it includes the rider.
    return min(candidates, key=lambda c: c[4])


HP_RIDER_KEYS = {"额外生命值": "bonusHP", "最大生命值": "maxHP"}
TARGET_HP_KEYS = {"最大生命值": "targetMaxHP", "已损失生命值": "targetMissingHP", "当前生命值": "targetMaxHP"}


def target_hp_notes(kind: str) -> list[str]:
    return ["current-HP damage approximated as max-HP damage"] if kind == "当前生命值" else []


def hits_from_text(text: str, start: int) -> tuple[int, list[str]]:
    """Detect simple multi-hit patterns in the sentence containing the damage."""
    sentence_start = max(text.rfind("。", 0, start), text.rfind("；", 0, start)) + 1
    sentence_end = text.find("。", start)
    sentence = text[sentence_start: sentence_end if sentence_end >= 0 else len(text)]
    m = re.search(r"(\d+)次", sentence)
    if m and int(m.group(1)) <= 12:
        return int(m.group(1)), [f"hits={m.group(1)} from '{m.group(0)}'"]
    if "每秒" in sentence:
        d = re.search(rf"持续({NUM})秒", sentence)
        if d:
            secs = float(d.group(1))
            return max(1, round(secs)), [f"per-second damage over {secs}s"]
    return 1, []


def split_values(raw: str) -> list[float]:
    out = []
    for part in raw.replace("%", "").split("/"):
        try:
            out.append(float(part))
        except ValueError:
            return []
    return out


def parse_spell(champ_id: str, slot: str, spell: dict[str, Any]) -> dict[str, Any] | None:
    details: list[str] = spell.get("detail") or []
    if not details:
        return None
    ranks = [first_damage(text) for text in details]
    if not ranks or any(r is None for r in ranks):
        return None
    damage_types = {r[2] for r in ranks}
    notes: list[str] = []
    if len(damage_types) > 1:
        notes.append("damage type differs across ranks")
    bases = [r[0] for r in ranks]
    keys = sorted({k for r in ranks for k in r[1]})
    scaling = {k: round(statistics.mean(r[1].get(k, 0.0) for r in ranks), 4) for k in keys}
    if any(len({round(r[1].get(k, 0.0), 4) for r in ranks}) > 1 for k in keys):
        notes.append("ratio varies by rank; using mean")
    for r in ranks:
        for n in r[3]:
            if n not in notes:
                notes.append(n)
    hits, hit_notes = hits_from_text(details[-1], ranks[-1][4])
    notes += hit_notes

    cooldown: list[float] = []
    for i in range(1, 16):
        if spell.get(f"variType{i}") == "cd":
            cooldown = split_values(spell.get(f"variValue{i}", ""))
            break
    if not cooldown:
        try:
            cooldown = [float(spell.get("cdtime") or 0)] * len(details)
        except ValueError:
            cooldown = [0.0] * len(details)
    if len(cooldown) != len(details):
        notes.append("cooldown rank count differs from tooltip ranks")

    text = " ".join(details)
    return {
        "id": f"{champ_id}_{slot}",
        "name": spell.get("name", slot.upper()),
        "damageType": ranks[0][2],
        "base": [round(b, 2) for b in bases],
        "scaling": scaling,
        "cooldown": cooldown,
        "hits": hits,
        "canCrit": False,
        **({"triggersOnHit": True} if "攻击特效" in text else {}),
        "source": SOURCE_TAG,
        **({"parseNotes": notes} if notes else {}),
    }


def load_hero(cn_id: str) -> dict[str, Any] | None:
    path = RAW_HERO_DIR / f"hero_{cn_id}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def spell_text(spell: dict[str, Any]) -> str:
    return " ".join(spell.get("detail") or [spell.get("description", "")])


CC_CONDITION_WORDS = ("若", "如果")  # "if ...": CC only when a condition is met (wall, both sides, dash hit)
CC_NOT_ON_CHAMPION_WORDS = ("小兵", "野怪", "抵御")  # CC on minions/monsters only, or CC that is blocked


def form_names(hero: dict[str, Any]) -> list[str]:
    """Form names from a transforming passive ("...形态"), default form first, e.g. Gnar: 迷你纳尔, 大大纳尔."""
    passive = " ".join(spell_text(s) for s in hero.get("spells", []) if s.get("spellKey") != "active")
    if "形态" not in passive:
        return []
    names: list[str] = []
    for m in re.finditer(r"(?:^|\s)([^\s：:，。；]{2,8})：", passive):
        name = m.group(1)
        if name not in names and name not in ("被动", "主动"):
            names.append(name)
    return names if len(names) >= 2 else []


def cc_kind(text: str, forms: list[str] | None = None) -> str | None:
    """'reliable', 'conditional' or None for one tooltip (Heuristic keyword match per sentence).

    Conditional: an "if" clause before the CC, or CC that only exists in a non-default
    form of a transforming champion (e.g. Mega Gnar W).
    """
    forms = forms or []
    kinds: set[str] = set()
    for word in HARD_CC_WORDS:
        start = 0
        while (i := text.find(word, start)) >= 0:
            start = i + len(word)
            sentence_start = max(text.rfind("。", 0, i), text.rfind("；", 0, i)) + 1
            before = text[sentence_start:i]
            if any(w in before for w in CC_NOT_ON_CHAMPION_WORDS):
                continue
            form = max(forms, key=lambda f: text.rfind(f, 0, i), default=None)
            alt_form = form is not None and text.rfind(form, 0, i) >= 0 and form != forms[0]
            conditional = alt_form or any(w in before for w in CC_CONDITION_WORDS)
            kinds.add("conditional" if conditional else "reliable")
    if "reliable" in kinds:
        return "reliable"
    return "conditional" if kinds else None


def cc_slots(hero: dict[str, Any]) -> tuple[list[str], list[str]]:
    """(reliable, conditional-only) slots among "passive", "q", "w", "e", "r"."""
    spells = hero.get("spells", [])
    actives = [s for s in spells if s.get("spellKey") == "active"]
    named = [("passive", s) for s in spells if s.get("spellKey") != "active"] + list(zip(SLOTS, actives[:4]))
    forms = form_names(hero)
    reliable: list[str] = []
    conditional: list[str] = []
    for slot, spell in named:
        kind = cc_kind(spell_text(spell), forms)
        if kind == "reliable" and slot not in reliable:
            reliable.append(slot)
    for slot, spell in named:
        if slot not in reliable and slot not in conditional and cc_kind(spell_text(spell), forms) == "conditional":
            conditional.append(slot)
    return reliable, conditional


def parse_hero(champ_id: str, hero: dict[str, Any]) -> tuple[list[dict[str, Any]], bool]:
    actives = [s for s in hero.get("spells", []) if s.get("spellKey") == "active"]
    abilities = []
    for slot, spell in zip(SLOTS, actives[:4]):
        ab = parse_spell(champ_id, slot, spell)
        if ab:
            abilities.append(ab)
    reliable, conditional = cc_slots(hero)
    return abilities, bool(reliable or conditional)


def validate(champions: list[dict[str, Any]]) -> None:
    rows = []
    for champ in champions:
        hand = [a for a in champ.get("abilities", []) if a.get("source") != SOURCE_TAG]
        if not hand:
            continue
        hero = load_hero(str(champ.get("cnHeroId", "")))
        if not hero:
            continue
        parsed, _ = parse_hero(champ["id"], hero)
        by_slot = {a["id"].rsplit("_", 1)[-1]: a for a in parsed}
        for h in hand:
            slot = h["id"].split("_")[1] if "_" in h["id"] else ""
            p = by_slot.get(slot)
            if not p:
                rows.append((champ["id"], h["id"], "not parsed", ""))
                continue
            base_ok = len(p["base"]) >= 1 and all(
                abs(a - b) <= max(1.0, 0.02 * abs(b)) for a, b in zip(p["base"], h["base"])
            )
            hs = {k: v for k, v in h.get("scaling", {}).items() if v}
            ps = {k: v for k, v in p["scaling"].items() if v}
            scale_ok = set(hs) == set(ps) and all(abs(hs[k] - ps[k]) <= 0.02 for k in hs)
            rows.append((champ["id"], h["id"], "ok" if base_ok and scale_ok else
                         ("base differs" if not base_ok else "scaling differs"),
                         f"hand base={h['base']} scale={hs} | parsed base={p['base']} scale={ps} type={p['damageType']}/{h['damageType']}"))
    ok = sum(1 for r in rows if r[2] == "ok")
    print(f"validated {len(rows)} hand-calibrated abilities: {ok} exact matches")
    for r in rows:
        if r[2] != "ok":
            print(" ", r[0], r[1], r[2], "|", r[3])


def apply(paths: list[Path]) -> None:
    for path in paths:
        champions = json.loads(path.read_text(encoding="utf-8"))
        filled = skipped = 0
        for champ in champions:
            hero = load_hero(str(champ.get("cnHeroId", "")))
            if not hero:
                continue
            parsed, hard_cc = parse_hero(champ["id"], hero)
            champ["hardCC"] = hard_cc
            champ["hardCCSlots"], champ["conditionalCCSlots"] = cc_slots(hero)
            existing = champ.get("abilities") or []
            hand = [a for a in existing if a.get("source") != SOURCE_TAG]
            if hand:
                continue  # never overwrite hand-calibrated kits
            if parsed:
                champ["abilities"] = parsed
                filled += 1
            else:
                skipped += 1
        path.write_text(json.dumps(champions, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{path.relative_to(ROOT)}: filled {filled}, no damaging abilities parsed {skipped}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--validate", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    champions = json.loads(TARGETS[0].read_text(encoding="utf-8"))
    if args.validate:
        validate(champions)
    if args.apply:
        apply(TARGETS)


if __name__ == "__main__":
    main()
