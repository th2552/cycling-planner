import http.client
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fetch_parking as fp


def record(lat, lon, name="Rack"):
    return {"Latitude": lat, "Longitude": lon, "Description": name, "RackType": "Racks", "RackCount": 10, "ShelterIndicator": "N"}


class FakeDataMall:
    def __init__(self, records, cap_km=99, honours_skip=True):
        self.records, self.cap, self.honours_skip = records, cap_km, honours_skip

    def __call__(self, params):
        dist = min(params["Dist"], self.cap)
        near = [r for r in self.records if fp.km_between(params["Lat"], params["Long"], r["Latitude"], r["Longitude"]) <= dist]
        skip = params["$skip"] if self.honours_skip else 0
        return near[skip:skip + 500]


def scatter(n, km=6):
    rng = random.Random(1)
    d = km / fp.KM_PER_DEG
    return [record(fp.RACK_DENSE_PROBE[0] + rng.uniform(-d, d), fp.RACK_DENSE_PROBE[1] + rng.uniform(-d, d), f"R{i}") for i in range(n)]


class GridTest(unittest.TestCase):
    def test_every_point_in_singapore_is_inside_a_circle(self):
        centres = fp.circle_centres_covering_singapore(2)
        for i in range(33):
            for j in range(51):
                lat, lon = 1.16 + i * 0.01, 103.60 + j * 0.01
                self.assertLessEqual(min(fp.km_between(lat, lon, *c) for c in centres), 2)


class DataMallTest(unittest.TestCase):
    def test_reads_past_the_500_record_page(self):
        self.assertEqual(len(fp.datamall_spots(*fp.RACK_DENSE_PROBE, 99, FakeDataMall(scatter(1200)))), 1200)

    def test_picks_the_radius_the_server_really_honours(self):
        self.assertEqual(fp.largest_honoured_radius(FakeDataMall(scatter(3000))), 5)
        self.assertEqual(fp.largest_honoured_radius(FakeDataMall(scatter(3000), cap_km=1)), 1)

    def test_shrinks_the_radius_when_paging_does_not_work(self):
        self.assertEqual(fp.largest_honoured_radius(FakeDataMall(scatter(3000), honours_skip=False)), 2)


class HttpTest(unittest.TestCase):
    def test_retries_a_connection_that_breaks_while_reading(self):
        replies = [TimeoutError(), http.client.IncompleteRead(b"x"), ConnectionResetError(), b"ok"]

        class Reply:
            def __enter__(self):
                return self

            def __exit__(self, *_):
                return False

            def read(self):
                reply = replies.pop(0)
                if isinstance(reply, Exception):
                    raise reply
                return reply

        with mock.patch("urllib.request.urlopen", lambda *_, **__: Reply()), mock.patch("time.sleep"):
            self.assertEqual(fp.http_get("https://example.test"), b"ok")


class CollectTest(unittest.TestCase):
    static = staticmethod(lambda: [fp.row(1.3, 103.8, "S", "Racks", 5, "N")])

    def test_uses_datamall_when_the_key_works(self):
        a = fp.row(1.3, 103.8, "A", "Racks", 5, "Y")
        self.assertEqual(fp.collect("k", lambda key: [a, a], self.static), ("LTA DataMall", [a]))

    def test_falls_back_without_a_key_or_when_datamall_fails(self):
        def broken(key):
            raise ValueError("bad")

        def without_coordinates(key):
            return [fp.row(None, None, "A", "Racks", 5, "N")]
        self.assertIn("data.gov.sg", fp.collect(None, broken, self.static)[0])
        self.assertIn("data.gov.sg", fp.collect("k", broken, self.static)[0])
        self.assertIn("data.gov.sg", fp.collect("k", without_coordinates, self.static)[0])


class SaveTest(unittest.TestCase):
    rows = [fp.row(1.3 + i / 1e5, 103.8, f"R{i}", "Racks", 5, "Y") for i in range(1000)]

    def test_rewrites_only_when_the_spots_change(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "p.json"
            self.assertTrue(fp.save_if_changed("x", self.rows, path, "2027-01-01"))
            before = path.read_text()
            self.assertFalse(fp.save_if_changed("x", self.rows, path, "2027-02-01"))
            self.assertEqual(path.read_text(), before)
            self.assertEqual(json.loads(before)["rows"][0], self.rows[0])

    def test_refuses_a_suspiciously_small_answer(self):
        with tempfile.TemporaryDirectory() as d, self.assertRaises(SystemExit):
            fp.save_if_changed("x", self.rows[:10], Path(d) / "p.json")


    def test_refuses_an_answer_that_lost_a_large_share_of_the_spots(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "p.json"
            fp.save_if_changed("x", self.rows, path)
            with self.assertRaises(SystemExit):
                fp.save_if_changed("x", self.rows[:800], path)
            self.assertEqual(len(json.loads(path.read_text())["rows"]), 1000)
            self.assertTrue(fp.save_if_changed("x", self.rows[:950], path))
            self.assertTrue(fp.save_if_changed("better source", self.rows[:400], path))


class RowTest(unittest.TestCase):
    def test_a_record_without_text_is_kept(self):
        self.assertEqual(fp.row(1.3, 103.8, None, None, None, None), [1.3, 103.8, "Bicycle parking", "", 0, False])


class StaticTest(unittest.TestCase):
    def test_reads_the_attribute_table(self):
        html = "<table><tr><th>SHLTR_IND</th> <td>Yes</td></tr><tr><th>TYP_CD</th> <td>Yellow Box</td></tr><tr><th>RACK_CNT</th> <td>12</td></tr></table>"
        feature = {"geometry": {"coordinates": [103.8, 1.3, 0]}, "properties": {"Name": "kml_1", "Description": html}}
        self.assertEqual(fp.parse_static({"features": [feature]}), [[1.3, 103.8, "Bicycle parking", "Yellow Box", 12, True]])


if __name__ == "__main__":
    unittest.main()
