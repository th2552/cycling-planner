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


if __name__ == "__main__":
    unittest.main()
