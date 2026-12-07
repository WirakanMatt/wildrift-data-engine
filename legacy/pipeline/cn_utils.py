from __future__ import annotations

import json
import re
from typing import Any

TENCENT_HEADERS = {
    "User-Agent": "WildRiftDataEngine/1.0 (+https://github.com)",
    "Referer": "https://lolm.qq.com/",
}


def parse_tencent_js(raw_text: str) -> Any:
    """Parse raw JSON or JS variable assignments (JSONP) from Tencent CDN."""
    text = raw_text.strip()
    if text.startswith("{") or text.startswith("["):
        return json.loads(text)
    match = re.search(r"(\{.*\}|\[.*\])", text, flags=re.DOTALL)
    if not match:
        raise ValueError("Unable to extract JSON payload from Tencent response.")
    return json.loads(match.group(1))


def first_float(
    obj: dict[str, Any], candidate_keys: list[str], default: float = 0.0
) -> float:
    """Check candidate keys case-insensitively and coerce to float."""
    lowered = {k.lower(): v for k, v in obj.items()}
    for key in candidate_keys:
        val = lowered.get(key.lower())
        if val is not None and val != "":
            try:
                return float(str(val).replace("%", "").strip())
            except ValueError:
                continue
    return default


def unscale_cn_stat(val: float, divisor: float = 10000.0) -> float:
    """Tencent lrlib stores core champion stats as fixed-point ints scaled by 10,000."""
    return round(val / divisor, 4)


def strip_html(text: str) -> str:
    """Remove Tencent/Riot XML-like tooltip tags such as <stats> or <attention>."""
    cleaned = re.sub(r"<br\s*/?>", "\n", text or "", flags=re.IGNORECASE)
    cleaned = re.sub(r"<[^>]+>", "", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def slugify(text: str, fallback: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", (text or "").lower()).strip("_")
    return slug or fallback


def extract_stats_from_cn_text(raw_text: str) -> dict[str, float]:
    """
    Parse Wild Rift Chinese item/rune stat lines into our normalized ItemStats schema.
    Examples handled: '+55 攻击力', '+35% 护甲穿透', '+15 护甲穿透', '+25% 暴击率', '+20 技能急速'.
    """
    text = strip_html(raw_text)
    stats: dict[str, float] = {}

    patterns: list[tuple[str, str, float]] = [
        ("ad", r"\+?\s*(\d+(?:\.\d+)?)\s*(?:点)?攻击力", 1.0),
        ("ap", r"\+?\s*(\d+(?:\.\d+)?)\s*(?:点)?法术强度", 1.0),
        ("hp", r"\+?\s*(\d+(?:\.\d+)?)\s*(?:点)?(?:最大)?生命值", 1.0),
        ("mana", r"\+?\s*(\d+(?:\.\d+)?)\s*(?:点)?(?:最大)?法力值", 1.0),
        ("armor", r"\+?\s*(\d+(?:\.\d+)?)\s*(?:点)?护甲(?!穿透)", 1.0),
        ("mr", r"\+?\s*(\d+(?:\.\d+)?)\s*(?:点)?(?:魔法抗性|魔抗)", 1.0),
        ("abilityHaste", r"\+?\s*(\d+(?:\.\d+)?)\s*(?:点)?技能急速", 1.0),
        ("attackSpeedPct", r"\+?\s*(\d+(?:\.\d+)?)%\s*攻击速度", 1.0),
        ("critChance", r"\+?\s*(\d+(?:\.\d+)?)%\s*暴击率", 0.01),
        ("percentArmorPen", r"\+?\s*(\d+(?:\.\d+)?)%\s*护甲穿透", 0.01),
        ("flatArmorPen", r"\+?\s*(\d+(?:\.\d+)?)(?!%)\s*(?:点)?护甲穿透", 1.0),
        ("percentMagicPen", r"\+?\s*(\d+(?:\.\d+)?)%\s*法术穿透", 0.01),
        ("flatMagicPen", r"\+?\s*(\d+(?:\.\d+)?)(?!%)\s*(?:点)?法术穿透", 1.0),
        (
            "healShieldPower",
            r"\+?\s*(\d+(?:\.\d+)?)%\s*(?:治疗和护盾强度|护盾和治疗强度)",
            0.01,
        ),
    ]

    for stat_key, pattern, multiplier in patterns:
        match = re.search(pattern, text)
        if match:
            val = round(float(match.group(1)) * multiplier, 4)
            if val > 0:
                stats[stat_key] = val

    return stats
