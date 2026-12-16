"""Scoped transit shape evidence regression (no network requests)."""
import io
import json
import tempfile
import unittest
import zipfile
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import route


def feed(path, namespace, known_shape):
    with zipfile.ZipFile(path, "w") as archive:
        head="feed_id," if namespace else ""
        value=f"{namespace}," if namespace else ""
        archive.writestr("feed_info.txt", f"{head}feed_start_date,feed_end_date\n{value}20261217,20261217\n")
        archive.writestr("trips.txt", "trip_id,shape_id\nshared:trip,A\n")
        if known_shape:
            archive.writestr("shapes.txt", "shape_id\nA\n")


class ShapeEvidence(unittest.TestCase):
    def evaluate(self, ids, namespaces=("first", "second")):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)
            data=path/"data"
            data.mkdir()
            for i, namespace in enumerate(namespaces):
                feed(data/f"{i}-gtfs.zip", namespace, i==0)
            start=datetime(2026,12,17,9,tzinfo=route.LOCAL)
            legs=[{"mode":"BUS","trip":{"gtfsId":id_},"legGeometry":{"points":"mock"}} for id_ in ids]
            itinerary={"start":start.isoformat(),"end":start.replace(minute=10).isoformat(),
                       "legs":legs,"numberOfTransfers":0}
            response={"data":{"plan":{"itineraries":[itinerary],"routingErrors":[]}}}
            with patch.object(route,"__file__",str(path/"route.py")), patch.object(route,"PROFILE","shared"), \
                 patch.dict(route.REGIONS,{"shared":("Asia/Tokyo",route.bounds)}), patch.object(route.OPENER,"open") as open_:
                open_.return_value=io.StringIO(json.dumps(response))
                route.verified_transit_geometry.cache_clear()
                route.publisher_windows.cache_clear()
                self.addCleanup(route.verified_transit_geometry.cache_clear)
                self.addCleanup(route.publisher_windows.cache_clear)
                result=route.plan((35.65,139.65),(35.66,139.66),start)
            return [leg["geometrySource"] for leg in result["routes"][0]["legs"]]

    def test_colliding_trip_id_cannot_use_another_operators_shape(self):
        self.assertEqual(self.evaluate(["first:shared:trip","second:shared:trip","unknown:shared:trip","shared:trip"]),
                         ["operator_shape","stop_sequence_only","stop_sequence_only","stop_sequence_only"])

    def test_duplicate_namespaces_fail_closed(self):
        self.assertEqual(self.evaluate(["first:shared:trip"],("first","first")),["stop_sequence_only"])

    def test_legacy_singleton_id_and_unknown_multi_feed_ids(self):
        self.assertEqual(self.evaluate(["1:shared:trip"],(None,)),["operator_shape"])
        self.assertEqual(self.evaluate(["1:shared:trip"],(None,None)),["stop_sequence_only"])


if __name__=="__main__":
    unittest.main()
