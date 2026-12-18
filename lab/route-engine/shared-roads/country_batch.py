"""Read-only Geofabrik regional planning; output is never a deployment manifest."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import re
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from stage_preview_graph import MAX_SOURCE_BYTES, MAX_TOTAL_BYTES, SourceRedirect

HOST = 'download.geofabrik.de'
INDEX = 'https://' + HOST + '/index-v1.json'
BUDGET = 8 * 1024**2


def select(index, country):
    nodes = {}
    for feature in index['features']:
        row = feature['properties']
        name = row['id']
        if name in nodes:
            raise ValueError('Duplicate catalogue id')
        nodes[name] = row
    if country not in nodes:
        raise ValueError('Unknown catalogue country')
    children = sorted(n for n, r in nodes.items() if r.get('parent') == country)
    if len(children) > 64:
        raise ValueError('Index candidate cap exceeded')
    result = []
    for name in [country, *children]:
        url = nodes[name]['urls']['pbf']
        u = urlsplit(url)
        if u.scheme != 'https' or u.netloc != HOST or u.query or u.fragment or not re.fullmatch(
            r'/(?:[a-z0-9-]+/){1,6}[a-z0-9-]+-latest\.osm\.pbf', u.path
        ):
            raise ValueError('Unexpected Geofabrik PBF URL')
        result.append((name, url))
    return result


def metadata(url):
    try:
        with build_opener(SourceRedirect(HOST)).open(Request(url, method='HEAD'), timeout=10) as r:
            size = int(r.headers.get('Content-Length', '0'))
            if r.status == 200 and size > 0:
                return size, r.headers.get('Last-Modified')
    except (OSError, ValueError):
        pass
    return None, None


def plan(index, country, inspect=metadata):
    items = select(index, country)
    with ThreadPoolExecutor(max_workers=4) as pool:
        measured = list(pool.map(inspect, (url for _, url in items)))
    rows = []
    for (name, url), (size, date) in zip(items, measured):
        status = 'metadata_unavailable' if size is None else (
            'requires_offline_subdivision' if size > MAX_SOURCE_BYTES else 'fits_source_budget_only'
        )
        rows.append(dict(id=name, pbf=url, sourceBytes=size, observedModified=date, status=status))
    return dict(schema=1, country=country, maxSingleSourceBytes=MAX_SOURCE_BYTES,
                maxPackSourceBytes=MAX_TOTAL_BYTES, crossRegionConnectivity='unverified',
                publishable=False, parent=rows[0], subregions=rows[1:])


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('country_id')
    args = cli.parse_args()
    with build_opener(SourceRedirect(HOST)).open(INDEX, timeout=15) as r:
        payload = r.read(BUDGET+1)
    if len(payload) > BUDGET:
        raise ValueError('Geofabrik index exceeds metadata budget')
    print(json.dumps(plan(json.loads(payload), args.country_id), indent=2))


if __name__ == '__main__':
    main()
