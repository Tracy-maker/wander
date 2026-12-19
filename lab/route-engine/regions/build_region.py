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
sources = {'osm': cfg['osm']}
if cfg.get('gtfs') is not None:
    sources['gtfs'] = cfg['gtfs']
if not all(isinstance(url, str) and urlsplit(url).scheme == 'https' for url in sources.values()):
    raise ValueError('Download sources must be HTTPS')
for name in ('graph','raw','data'):
    (root/name).mkdir(exist_ok=True)
# Never build over an old routing artifact, especially one with a transit feed.
if any((root/'graph').iterdir()) or any((root/'data').iterdir()):
    raise ValueError('Use a fresh build directory so no stale route or timetable data can leak into the new graph')
def command(*args):
    subprocess.run(args, cwd=root, check=True)
for key, filename in [('osm','raw/full.osm.pbf'),('gtfs','raw/region-gtfs.zip')]:
    if key in sources:
        command('curl','-fLSs','--retry','2','--max-time','360',sources[key],'-o',filename)
command('osmium','extract','-b',','.join(map(str,cfg['extract'])),'-s','complete_ways','-o','graph/region.osm.pbf','raw/full.osm.pbf')
if 'gtfs' in sources:
    today=datetime.now(ZoneInfo(cfg['timezone'])).date()
    days=[today+timedelta(days=offset) for offset in range(10)]
    command('python3','prepare_feed.py','raw','graph',*map(str,cfg['bounds']),*map(str,days))
    shutil.copyfile(root/'graph/region-gtfs.zip',root/'data/region-gtfs.zip')
graph_config = {'osmDefaults': {'timeZone': cfg['timezone']}}
if 'gtfs' not in sources:
    # Without any transit agencies, OTP needs an explicit request time zone.
    graph_config['transitModelTimeZone'] = cfg['timezone']
(root/'graph/build-config.json').write_text(json.dumps(graph_config))
(root/'graph/otp-config.json').write_text(json.dumps({'otpFeatures':{'GtfsGraphQlApi':True}}))
# Present for container copy; an OSM-only graph must not look like a fresh GTFS snapshot.
(root/'feed-checked-at').write_text(str(int(time.time()) if 'gtfs' in sources else 0))
