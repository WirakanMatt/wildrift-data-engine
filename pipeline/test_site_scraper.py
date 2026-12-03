import json

try:
    from .scrape_site_builds import merge_presets, normalize_name, parse_wildriftfire_html, sanitize_items
except ImportError:
    from scrape_site_builds import merge_presets, normalize_name, parse_wildriftfire_html, sanitize_items


def test_normalize_and_aliases():
    assert normalize_name("Plated Steelcaps") == "platedsteelcaps"
    assert normalize_name("Serylda's Grudge") == "seryldasgrudge"
    assert normalize_name("Manamune") == "manamune"


def test_html_parsing():
    html = '<section><h2>Core Build</h2><img alt="Manamune"><img alt="Serylda\'s Grudge"></section><div>Keystone: Conqueror</div>'
    parsed = parse_wildriftfire_html(html)
    assert "Manamune" in parsed["items"]
    assert parsed["keystone"] == "Conqueror"


def test_unique_group_sanitization():
    lookup = {"a": {"id": "a"}, "b": {"id": "b"}, "c": {"id": "c"}}
    assert sanitize_items(["A", "B", "C"], lookup, {"a": "boots", "b": "boots"}) == ["a", "c"]


def test_safe_merge_preserves_curated_and_replaces_generated():
    existing = [
        {"id": "1_generated", "championId": 1, "source": "WildRiftFire", "build": {"itemIds": ["old"], "keystoneId": "conqueror", "keystoneStacks": 6}},
        {"id": "manual", "championId": 1, "source": "manual", "build": {"itemIds": ["custom"], "keystoneId": "conqueror", "keystoneStacks": 6}},
    ]
    live = [{"id": "1_wildriftfire_live", "championId": 1, "source": "WildRiftFire", "label": "WildRiftFire live build", "patch": "7.3g", "build": {"itemIds": ["new"], "keystoneId": "conqueror", "keystoneStacks": 6}}]
    merged = merge_presets(existing, live, [])
    assert {p["id"] for p in merged} == {"1_wildriftfire_live", "manual"}
    assert next(p for p in merged if p["id"] == "1_wildriftfire_live")["build"]["keystoneStacks"] == 6
    assert next(p for p in merged if p["id"] == "manual")["build"]["itemIds"] == ["custom"]
