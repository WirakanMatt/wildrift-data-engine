import tempfile
import unittest
from pathlib import Path

from pipeline.import_match_screenshots import Candidate, OcrBox, _focused_kda, classify_screen, extract_duration, extract_result_scoreline, merge_candidate, pair_candidates, parse_general_row, parse_general_rows, parse_kda_fragments, parse_scoreboard_rows


def box(text, x, y, w=.03, h=.02):
    return OcrBox(text, 1.0, x, y, x+w, y+h, x+w/2, y+h/2, x, y, x+w, y+h, x+w/2, y+h/2)


class ImporterTests(unittest.TestCase):
    def test_focused_kda_fallback_recognition(self):
        import numpy as np
        image = np.zeros((1320, 2868, 3), dtype="uint8")
        polygon = [[10, 10], [100, 10], [100, 40], [10, 40]]
        calls = []

        def fake_engine(_image, **kwargs):
            calls.append(kwargs)
            return (None, 0) if len(calls) == 1 else ([(polygon, "11 / 3 / 3", .99)], 0)

        result = _focused_kda(image, fake_engine, {"gold_x1": 1107.0, "row_y_top": 262.0}, 1320)
        self.assertEqual(result, (11, 3, 3))
        self.assertGreaterEqual(len(calls), 2)

    def test_real_rapidocr_kda_fragments(self):
        self.assertEqual(parse_kda_fragments([" 11 / 1", "1", "/11"]), (11, 1, 11))
        self.assertEqual(parse_kda_fragments(["/7/", "3", "3"]), (3, 7, 3))
        self.assertEqual(parse_kda_fragments([" 11 / 0 ", "/5"]), (11, 0, 5))

    def test_real_ocr_boxes_run_all_spatial_parsers(self):
        boxes = [box("RANKED", .05, .04), box("15:42", .08, .08), box("34", .28, .10), box("VICTORY", .45, .10), box("17", .61, .10)]
        for row in range(5):
            y = .18 + row * .132
            boxes.extend([box(f"Player{row}", .18, y), box("1/2/3", .30, y), box("10,000", .38, y)])
        self.assertEqual(classify_screen(boxes), "scoreboard")
        self.assertEqual(extract_result_scoreline(boxes), ("WIN", 34, 17))
        self.assertEqual(extract_duration(boxes), 15.7)
        self.assertEqual(len(parse_scoreboard_rows(boxes)), 10)
        self.assertEqual(len(parse_general_rows(boxes)), 10)

    def test_scoreline_ignores_timer(self):
        boxes = [box("Wild Rift·15:42", .05, .05, .15), box("34", .28, .10), box("VICTORY", .45, .10), box("17", .61, .10)]
        self.assertEqual(extract_result_scoreline(boxes), ("WIN", 34, 17))

    def test_duration_reads_timer_embedded_in_header_text(self):
        from pipeline.import_match_screenshots import extract_duration
        self.assertEqual(extract_duration([box("Wild Rift·16:22", .04, .05, .16)]), 16.37)

    def test_summoner_is_not_split_into_champion_name(self):
        rows = parse_scoreboard_rows([box("TestPlayer", .18, .20), box("8/2/7", .30, .20), box("12,345", .38, .20)])
        self.assertEqual(rows[0]["summonerName"], "TestPlayer")

    def test_general_columns_split_merged_percent_tokens(self):
        boxes = [box("TestPlayer", .18, .20), box("40,319 39%", .17, .26, .05), box("12,000", .24, .26), box("0 0%", .31, .26), box("42%", .38, .26), box("18,500 20%", .45, .26)]
        row = parse_general_row(boxes, "blue", 0)
        self.assertEqual((row["damageDealt"], row["damageTaken"], row["healingAndShielding"], row["killParticipationPct"], row["gold"]), (40319, 12000, 0, 42.0, 18500))

    def test_scoreboard_and_general_pair_into_one_match(self):
        with tempfile.NamedTemporaryFile(suffix=".png") as handle:
            image = Path(handle.name)
            players = [{"team": "blue" if i < 5 else "red", "role": ["Solo", "Jungle", "Mid", "Duo", "Support"][i % 5], "summonerName": f"Player{i}", "championId": "ahri", "kills": 1, "deaths": 2, "assists": 3, "gold": 10000, "damageDealt": 0, "damageTaken": 0, "healingAndShielding": 0, "itemIds": []} for i in range(10)]
            stats = [dict(row, damageDealt=100, damageTaken=200, healingAndShielding=0, killParticipationPct=40) for row in players]
            score = Candidate("scoreboard", image, [], "WIN", 34, 17, "Ranked", 15.7, players)
            general = Candidate("stats_general", image, [], "WIN", 34, 17, "Normal", 0, stats)
            pairs = pair_candidates([score], [general])
            self.assertEqual(len(pairs), 1)
            self.assertIsNotNone(pairs[0][1])
            self.assertEqual(len(merge_candidate(score, pairs[0][1], "Player0")["players"]), 10)


if __name__ == "__main__":
    unittest.main()
