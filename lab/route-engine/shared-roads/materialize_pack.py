"""Create a standalone reviewed Valhalla pack build context for one deployment."""
import argparse
import json
from pathlib import Path
import re
import shutil
from stage_preview_graph import source_plan

ROOT = Path(__file__).resolve().parent
FILES = ('Dockerfile.vercel', 'build_snapshot.py', 'stage_preview_graph.py',
         'server.py', 'requirements.txt', 'vercel.json')


def select_pack(catalog, lock, identity):
    packs = {row['id']: row['footprints'] for row in catalog['packs']}
    if catalog['schema'] != 1 or lock['schema'] != 1 or len(packs) != len(catalog['packs']):
        raise ValueError('Invalid pack catalog')
    if not re.fullmatch(r'[a-z][a-z0-9-]{0,31}', identity) or identity not in packs:
        raise ValueError('Unreviewed road pack')
    sources = {row['id']: row for row in lock['sources']}
    members = packs[identity]
    if len(sources) != len(lock['sources']) or not members or len(set(members)) != len(members):
        raise ValueError('Invalid pack footprints')
    rows = [sources[key] for key in members]
    source_plan(rows)

    def covers(points):
        return any(all(s <= lat <= n and w <= lon <= e for lat, lon in points)
                   for s, n, w, e in (row['bounds'] for row in rows))

    probes = [p for p in lock['startupProbes'] if covers([p['origin'], p['destination']])]
    itineraries = [p for p in lock.get('startupItineraries', [])
                   if covers([stop['point'] for stop in p['stops']])]
    # At least one native smoke in each member or a disconnected empty pack
    # might be labelled available without ever exercising its roads.
    for row in rows:
        s, n, w, e = row['bounds']
        if not any(all(s <= lat <= n and w <= lon <= e
                       for lat, lon in [p['origin'], p['destination']]) for p in probes):
            raise ValueError('Road pack footprint lacks a startup probe')
    return {'schema': 1, 'packId': identity, 'sources': rows,
            'startupProbes': probes, 'startupItineraries': itineraries}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pack')
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    config = select_pack(json.loads((ROOT/'pack-catalog.json').read_text()),
                         json.loads((ROOT/'pilot-sources.json').read_text()), args.pack)
    args.destination.mkdir(parents=False, exist_ok=False)
    for file in FILES:
        shutil.copyfile(ROOT/file, args.destination/file)
    (args.destination/'pilot-sources.json').write_text(json.dumps(config, indent=2)+'\n')


if __name__ == '__main__':
    main()
