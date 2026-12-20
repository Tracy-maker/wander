"""Build a small, versioned regional road graph; never download tiles at runtime."""
import argparse
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
from build_snapshot import build, digest

MAX_SOURCE_BYTES = 128 * 1024**2
MAX_TOTAL_BYTES = 160 * 1024**2
MAX_ARCHIVE_BYTES = 384 * 1024**2
PROVIDERS = {
    'geofabrik': ('download.geofabrik.de', r'[a-z0-9-]+/(?:(?:[a-z0-9-]+/){0,4}([a-z0-9-]+)/\1|[a-z0-9-]+)-(?:latest|[0-9]{6})\.osm\.pbf'),
    'bbbike': ('download.bbbike.org', r'osm/bbbike/([A-Za-z0-9_-]{1,64})/\1\.osm\.pbf'),
    'fixed-osm-snapshot': ('huggingface.co', r'datasets/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/resolve/[0-9a-f]{40}/[A-Za-z0-9_-]+\.osm\.pbf'),
}


def source_details(source):
    provider = PROVIDERS.get(source.get('provider', 'geofabrik'))
    identity = source.get('id', '')
    path = source.get('path', '')
    if not provider or not re.fullmatch(r'[a-z0-9-]{1,32}', identity):
        raise ValueError('Unreviewed source provider or invalid footprint ID')
    host, supported = provider
    if not re.fullmatch(supported, path) or not re.fullmatch(r'[0-9a-f]{64}', source.get('sha256', '')):
        raise ValueError('Invalid source path or content digest')
    return host, path, identity + '.osm.pbf'


class SourceRedirect(HTTPRedirectHandler):
    def __init__(self, host):
        self.host = host

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlparse(newurl)
        # The fixed snapshot uses Hugging Face's signed public LFS/Xet CDN.
        # No bearer credentials are requested or forwarded to that CDN.
        fixed_cdn = self.host == 'huggingface.co' and url.hostname in {
            'us.aws.cdn.hf.co', 'eu.aws.cdn.hf.co', 'cas-bridge.xethub.hf.co', 'cdn-lfs.huggingface.co',
            'cdn-lfs-us-1.huggingface.co'
        }
        if url.scheme != 'https' or (url.hostname != self.host and not fixed_cdn):
            raise ValueError('Unexpected OSM download redirect')
        if url.username or url.password or url.port or (url.query and not fixed_cdn):
            raise ValueError('Unexpected redirect form')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download(source, output, cap):
    host, path, _ = source_details(source)
    request = Request('https://' + host + '/' + path, headers={'User-Agent': 'WanderWhiz-bounded-road-build/1'})
    with build_opener(SourceRedirect(host)).open(request, timeout=75) as response, output.open('xb') as target:
        if response.status != 200:
            raise ValueError('OSM provider returned an incomplete file')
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


def source_plan(sources):
    """Validate and budget every locked input before starting a download."""
    if not isinstance(sources, list) or not 1 <= len(sources) <= 32:
        raise ValueError('Invalid number of staged regions')
    names = set()
    declared = 0
    for source in sources:
        _, _, filename = source_details(source)
        if filename in names:
            raise ValueError('Duplicate road footprint IDs')
        names.add(filename)
        size = source.get('sourceBytes')
        if size is not None:
            if type(size) is not int or not 0 < size <= MAX_SOURCE_BYTES:
                raise ValueError('Locked road source exceeds deployment budget')
            declared += size
    if declared > MAX_TOTAL_BYTES:
        raise ValueError('Locked road sources exceed combined deployment budget')


def prepare(config, output, local_sources=None):
    sources = config['sources']
    source_plan(sources)
    if output.exists():
        raise ValueError('Destination exists; keep the previous verified image intact')
    with TemporaryDirectory(prefix='wander-road-input-') as directory:
        paths = []
        total = 0
        for source in sources:
            _, _, name = source_details(source)
            cap = min(MAX_SOURCE_BYTES, MAX_TOTAL_BYTES - total)
            path = Path(directory) / name
            declared = source.get('sourceBytes')
            if declared is not None:
                if declared > cap:
                    raise ValueError('Road source exceeds remaining deployment budget')
                cap = declared
            if local_sources:
                path = local_sources / name
                size = path.stat().st_size
                if not 0 < size <= cap or digest(path) != source['sha256']:
                    raise ValueError('Local road snapshot does not match deployment lock')
            else:
                size = download(source, path, cap)
            if declared is not None and size != declared:
                raise ValueError('Road source size does not match deployment lock')
            total += size
            paths.append(path)
        # Stage and validate the image input before publishing the directory.
        staged = output.with_name(output.name + '.staging')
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
