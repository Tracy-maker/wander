"""Build an OTP region from data-only configuration inside the build container."""
import json
import pathlib
import shutil
import subprocess
import time
from datetime import datetime, timedelta
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

root = pathlib.Path(__file__).parent
cfg = json.loads((root/'region.json').read_text())
if not all(urlsplit(cfg[key]).scheme == 'https' for key in ('osm','gtfs')):
    raise ValueError('Download sources must be HTTPS')
for name in ('graph','raw','data'):
    (root/name).mkdir(exist_ok=True)
def command(*args):
    subprocess.run(args, cwd=root, check=True)
for key, filename in [('osm','raw/full.osm.pbf'),('gtfs','raw/region-gtfs.zip')]:
    command('curl','-fLSs','--retry','2','--max-time','360',cfg[key],'-o',filename)
command('osmium','extract','-b',','.join(map(str,cfg['extract'])),'-s','complete_ways','-o','graph/region.osm.pbf','raw/full.osm.pbf')
today=datetime.now(ZoneInfo(cfg['timezone'])).date()
days=[today+timedelta(days=offset) for offset in range(10)]
command('python3','prepare_feed.py','raw','graph',*map(str,cfg['bounds']),*map(str,days))
shutil.copyfile(root/'graph/region-gtfs.zip',root/'data/region-gtfs.zip')
(root/'graph/build-config.json').write_text(json.dumps({'osmDefaults':{'timeZone':cfg['timezone']}}))
(root/'graph/otp-config.json').write_text(json.dumps({'otpFeatures':{'GtfsGraphQlApi':True}}))
(root/'feed-checked-at').write_text(str(int(time.time())))
