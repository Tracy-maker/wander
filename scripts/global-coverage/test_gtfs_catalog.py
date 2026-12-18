import csv
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from gtfs_catalog import discover, match, refresh, stage


class Catalogue(unittest.TestCase):
    entry={"id":"fixture","download":"https://transit.example.org/gtfs.zip",
           "authority":"https://transit.example.org/data",
           "license":"https://creativecommons.org/licenses/by/4.0/","attribution":"Example data"}
    now=datetime(2026,12,17,12,tzinfo=timezone.utc)
    origin=(60.18,24.94)
    dest=(60.20,24.98)

    def setUp(self):
        self.tmp=TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)
        self.archive=self.path/"feed.zip"
        self.index=self.path/"index"
        with ZipFile(self.archive,"w") as z:
            files={
                "agency.txt":"agency_id,agency_name,agency_url,agency_timezone\na,Test,https://transit.example.org,Europe/Helsinki\n",
                "routes.txt":"\nroute_id,route_type\nr,1\n",
                "stops.txt":"stop_id,stop_name,stop_lat,stop_lon\na,Start,60.17,24.91\nb,End,60.25,25.02\n",
                "trips.txt":"route_id,trip_id,service_id\nr,t,svc\n",
                "stop_times.txt":"trip_id,stop_id,stop_sequence\nt,a,1\nt,b,2\n",
                "calendar_dates.txt":"service_id,date,exception_type\nsvc,20261217,1\nsvc,20261218,1\nnot_in_trips,20261219,1\n",
                "feed_info.txt":"feed_start_date,feed_end_date\n20261217,20261217\n",
            }
            for name,value in files.items():z.writestr(name,value)

    def test_discovery_filters_type_status_and_bounds(self):
        p=self.path/"catalog.csv"
        with p.open("w") as f:
            wr=csv.writer(f)
            wr.writerow(["id","provider","data_type","status","is_official",*("location.bounding_box."+x for x in
                         ("minimum_latitude","maximum_latitude","minimum_longitude","maximum_longitude"))])
            for key,kind,status in [("mdb-1","gtfs","active"),("mdb-2","gtfs","deprecated"),("mdb-3","gtfs_rt","active")]:
                wr.writerow([key,"Test",kind,status,"true",60,61,24,25])
        self.assertEqual([x["id"] for x in discover(p,self.origin,self.dest)],["mdb-1"])
        self.assertEqual(discover(p,self.origin,(0.,0.)),[])

    def test_refresh_match_and_fail_closed(self):
        r=refresh(self.entry,self.index,self.archive,lambda:self.now)
        self.assertEqual(r["serviceDates"],["2026-12-17"])
        self.assertEqual(r["timeZone"],"Europe/Helsinki")
        self.assertEqual(match(self.index,self.origin,self.dest,date(2026,12,17),self.now),[r])
        self.assertEqual(match(self.index,self.origin,self.dest,date(2026,12,18),self.now),[])
        self.assertEqual(match(self.index,self.origin,self.dest,date(2026,12,17),self.now+timedelta(days=8)),[])
        bad=self.path/"bad.zip"
        with ZipFile(bad,"w") as z:z.writestr("../x","bad")
        with self.assertRaises(ValueError):refresh(self.entry,self.index,bad,lambda:self.now)
        self.assertEqual(match(self.index,self.origin,self.dest,date(2026,12,17),self.now),[r])
        with self.assertRaises(ValueError):
            refresh({**self.entry,"license":"https://example.org/unknown"},self.index,self.archive,lambda:self.now)

    def test_cli_and_shared_preparation(self):
        cli=Path(__file__).with_name("gtfs_catalog.py")
        registry=self.path/"fixture-registry.json"
        import json
        registry.write_text(json.dumps([self.entry]))
        # Exercise CLI parsing with a fixture clock, not a calendar date that
        # passes only until this synthetic archive's one scheduled day is over.
        bootstrap = (
            "from datetime import datetime; from functools import partial; "
            "import gtfs_catalog as app; import sys; "
            "now=datetime.fromisoformat(sys.argv.pop(1)); "
            "app.refresh=partial(app.refresh,clock=lambda:now); app.main()"
        )
        cmd=[sys.executable,"-B","-c",bootstrap,self.now.isoformat(),"refresh",str(registry),str(self.index),"--feed","fixture","--archive",str(self.archive)]
        refreshed=json.loads(subprocess.check_output(cmd,cwd=cli.parent))
        self.assertEqual(refreshed["id"],"fixture")
        checked_at=datetime.fromisoformat(refreshed["checkedAt"])
        self.assertEqual(checked_at,self.now)
        prepared=self.path/"graph"
        script=Path(os.environ.get("WANDER_TEST_OTP_PREPARE",cli.resolve().parents[2]/"lab/route-engine/regions/prepare_feed.py"))
        result=stage(self.index,prepared,self.origin,self.dest,date(2026,12,17),checked_at,script)
        self.assertEqual(result["status"],"otp_input_staged_not_built")
        with ZipFile(prepared/"fixture-gtfs.zip") as z:
            self.assertIn(b"svc,20261217,1",z.read("calendar_dates.txt"))
            self.assertNotIn(b"20261218",z.read("calendar_dates.txt"))
            self.assertEqual(z.read("routes.txt").splitlines()[0],b"route_id,route_type")


if __name__=="__main__":
    unittest.main()
