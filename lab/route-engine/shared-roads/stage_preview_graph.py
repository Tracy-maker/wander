"""Build a small, versioned regional road graph; never download tiles at runtime."""
import argparse
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
from build_snapshot import build, digest

MAX_SOURCE_BYTES = 18 * 1024**2
MAX_TOTAL_BYTES = 32 * 1024**2
MAX_ARCHIVE_BYTES = 96 * 1024**2
HOST = 'download.geofabrik.de'


class SourceRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlparse(newurl)
        if url.scheme != 'https' or url.hostname != HOST:
            raise ValueError('Unexpected OSM download redirect')
        # Pin to the provider only. No URL parameters or access credentials.
        if url.username or url.password or url.port or url.query:
            raise ValueError('Unexpected redirect form')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download(source, output, cap):
    path = source['path']
    if not re.fullmatch(r'[a-z0-9-]+/[a-z0-9-]+-latest\.osm\.pbf', path):
        raise ValueError('Invalid source path')
    if not re.fullmatch(r'[0-9a-f]{64}', source['sha256']):
        raise ValueError('Invalid source digest')
    request = Request('https://' + HOST + '/' + path, headers={'User-Agent': 'WanderWhiz-bounded-road-build/1'})
    with build_opener(SourceRedirect()).open(request, timeout=35) as response, output.open('xb') as target:
        expected = response.headers.get('Content-Length')
        if expected and int(expected) > cap:
            raise ValueError('Road source exceeds deployment budget')
        remaining = cap
        while chunk := response.read(min(remaining + 1, 128 * 1024)):
            remaining -= len(chunk)
            if remaining < 0:
                raise ValueError('Road source exceeds deployment budget')
            target.write(chunk)
    if digest(output) != source['sha256']:
        raise ValueError('Road snapshot changed; review, update hash and rerun acceptance')
    return cap - remaining


def prepare(config, output, local_sources=None):
    with TemporaryDirectory(prefix='wander-road-input-') as directory:
        paths = []
        total = 0
        for source in config['sources']:
            if not re.fullmatch(r'[a-z0-9-]{1,32}', source['id']):
                raise ValueError('Invalid road source name')
            name = source['path'].split('/')[-1].removesuffix('-latest.osm.pbf') + '.osm.pbf'
            cap = min(MAX_SOURCE_BYTES, MAX_TOTAL_BYTES - total)
            path = Path(directory) / name
            if local_sources:
                path = local_sources / name
                size = path.stat().st_size
                if not 0 < size <= cap or digest(path) != source['sha256']:
                    raise ValueError('Local road snapshot does not match deployment lock')
                total += size
            else:
                total += download(source, path, cap)
            paths.append(path)
        # Stage and validate the image input before publishing the directory.
        staged = output.with_name(output.name + '.staging')
        if output.exists():
            raise ValueError('Destination exists; keep the previous verified image intact')
        artifact = build(staged, paths, 2, tile_extract=True)
        if artifact['artifact']['bytes'] > MAX_ARCHIVE_BYTES:
            raise ValueError('Road archive exceeds Preview budget')
        (staged/'pilot.json').write_text(json.dumps(config, separators=(',', ':')))
        staged.rename(output)
    print(json.dumps({'sourceBytes': total, 'tileCount': artifact['tileCount'],
                      'archive': artifact['artifact']}, separators=(',', ':')))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('config', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--local-sources', type=Path)
    args = parser.parse_args()
    prepare(json.loads(args.config.read_text()), args.output.resolve(), args.local_sources)
