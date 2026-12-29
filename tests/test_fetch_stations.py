import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fetch_stations as fs


class StationsTest(unittest.TestCase):
    def test_places_a_station_at_its_most_central_exit(self):
        def exit_at(lon):
            return {"geometry": {"coordinates": [lon, 1.3]}, "properties": {"STATION_NA": "ONE-NORTH MRT STATION"}}
        self.assertEqual(fs.stations({"features": [exit_at(103.1), exit_at(103.2), exit_at(103.4)]}),
                         [["One-North MRT Station", 1.3, 103.2]])

    def test_stations_published_as_codes_get_their_names(self):
        def exit_at(name, lon):
            return {"geometry": {"coordinates": [lon, 1.3]}, "properties": {"STATION_NA": name}}
        rows = fs.stations({"features": [exit_at("CC30", 103.8), exit_at("PAYA LEBAR MRT STATION", 103.9), exit_at("CC9", 103.9)]})
        self.assertEqual([r[0] for r in rows], ["Keppel MRT Station", "Paya Lebar MRT Station"])
        with self.assertRaises(SystemExit):
            fs.stations({"features": [exit_at("ZZ99", 103.8)]})


if __name__ == "__main__":
    unittest.main()
