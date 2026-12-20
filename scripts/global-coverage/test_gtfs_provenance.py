from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from gtfs_provenance import inspect


FILE_ROWS = {
    "agency.txt": "agency_id,agency_timezone\na,Europe/Oslo\n",
    "routes.txt": "route_id,route_type\nr,1\nb,3\n",
    "trips.txt": "route_id,service_id,trip_id\nr,week,forward\nr,week,backward\nr,holiday,extra\nr,holiday,dropoff\nr,week,nopickup\nb,week,bus\n",
    "stops.txt": "stop_id,stop_name\nx,Station A\ny,Station B\n",
    "stop_times.txt": ("trip_id,stop_id,stop_sequence,pickup_type,drop_off_type\n"
                       "forward,x,1,0,0\nforward,y,2,0,0\n"
                       "backward,y,1,0,0\nbackward,x,2,0,0\n"
                       "extra,x,1,0,0\nextra,y,2,0,0\n"
                       "dropoff,x,1,0,0\ndropoff,y,2,0,1\n"
                       "nopickup,x,1,1,0\nnopickup,y,2,0,0\n"
                       "bus,x,1,0,0\nbus,y,2,0,0\n"),
    "calendar.txt": ("service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n"
                     "week,1,1,1,1,1,0,0,20261201,20261231\n"),
    "calendar_dates.txt": "service_id,date,exception_type\nweek,20261225,2\nholiday,20261225,1\na,20261224,1\n",
}


class GTFSProvenance(unittest.TestCase):
    def test_directed_date_and_stop_access_evidence(self):
        with TemporaryDirectory() as scratch:
            archive = Path(scratch) / "fixture.zip"
            with ZipFile(archive, "w") as bundle:
                for file, text in FILE_ROWS.items():
                    bundle.writestr(file, text)
            days = [date(2026, 12, 18), date(2026, 12, 25), date(2027, 1, 1)]
            result = inspect(archive, days, "STATION A", "Station B", ["1"])
            first, holiday, inactive = result["observations"]
            self.assertEqual(first["scheduledDirectTripsByRouteType"], {"1": 1})
            self.assertEqual(holiday["scheduledDirectTripsByRouteType"], {"1": 1})
            self.assertEqual(inactive["status"], "date_no_active_service")
            self.assertEqual(result["agencyTimezones"], ["Europe/Oslo"])
            self.assertIn("no router", result["scope"])
            self.assertEqual(inspect(archive, [days[0]], "Station A", "missing")["observations"][0]["status"],
                             "anchors_not_matched")
            reverse = inspect(archive, [days[1]], "Station B", "Station A")["observations"][0]
            self.assertEqual(reverse["status"], "no_matching_scheduled_segment")

    def test_missing_archive_member_rejected(self):
        with TemporaryDirectory() as scratch:
            archive = Path(scratch) / "fixture.zip"
            with ZipFile(archive, "w") as bundle:
                bundle.writestr("calendar_dates.txt", FILE_ROWS["calendar_dates.txt"])
            with self.assertRaisesRegex(ValueError, "required"):
                inspect(archive, [date(2026, 12, 25)], "Station A", "Station B")
