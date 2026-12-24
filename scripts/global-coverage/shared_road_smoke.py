#!/usr/bin/env python3
"""Use the unchanged application route gateway; a graph is not a successful query."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
from time import monotonic, sleep
from urllib.parse import urlparse
from zoneinfo import ZoneInfo
from probe import fetch_json, finite, haversine

PREVIEW = 'https://wander-git-quality-unified-remediation-tracymakers-projects.vercel.app'
FIXTURE = Path(__file__).with_name('shared-road-rotation.json')


def decode_polyline(value):
    if not isinstance(value, str) or not 4 <= len(value) <= 170000:
        raise ValueError('Invalid polyline')
    cursor, coords = 0, [0, 0]
    points = []
    while cursor < len(value):
        for axis in range(2):
            delta, shift = 0, 0
            while True:
                if cursor >= len(value) or shift > 30:
                    raise ValueError('Incomplete polyline')
                n = ord(value[cursor]) - 63
                cursor += 1
                if not 0 <= n < 64:
                    raise ValueError('Invalid polyline')
                delta |= (n & 31) << shift
                if n < 32:
                    break
                shift += 5
            coords[axis] += ~(delta >> 1) if delta & 1 else delta >> 1
        point = (coords[0] / 1e5, coords[1] / 1e5)
        if not -90 <= point[0] <= 90 or not -180 <= point[1] <= 180:
            raise ValueError('Invalid route coordinates')
        points.append(point)
    if len(points) < 2:
        raise ValueError('Too few vertices')
    return points


def assess(data, row, mode, date):
    status = data.get('status')
    if status != 'ok':
        return {'status': status if status in ('not_covered', 'no_verified_route', 'unavailable') else 'invalid'}
    try:
        route, = data['routes']
        legs = route['legs']
        seconds = route['totalSeconds']
        if not finite(seconds) or seconds <= 0 or not legs:
            raise ValueError('Invalid time/legs')
        distance, points = 0, []
        for leg in legs:
            if (leg['mode'] != {'walk': 'WALK', 'car': 'CAR'}[mode]
                    or leg['geometrySource'] != 'street_network'
                    or not finite(leg['distance']) or leg['distance'] <= 0):
                raise ValueError('No positive network distance in the requested mode')
            path = decode_polyline(leg['legGeometry']['points'])
            if points and haversine(*points[-1], *path[0]) > .04:
                raise ValueError('Route geometry is discontinuous')
            distance += leg['distance']
            points.extend(path)
        if max(haversine(*row['pairs'][0], *points[0]), haversine(*row['pairs'][1], *points[-1])) > .25:
            raise ValueError('Geometry is not near both input endpoints')
        leave = datetime.fromisoformat(route['leaveAt'])
        arrive = datetime.fromisoformat(route['arriveAt'])
        # Geoapify roads deliberately use floating destination-local planning
        # labels (server/geoapify-provider.mjs). Do not treat them as UTC or
        # the machine's timezone. Regional engines use absolute instants; an
        # explicit local offset and its equivalent Z representation are equal.
        if leave.utcoffset() is None and arrive.utcoffset() is None and data.get('region') == 'geoapify':
            local_departure = leave
            elapsed = (arrive - leave).total_seconds()
        elif leave.utcoffset() is not None and arrive.utcoffset() is not None:
            local_departure = leave.astimezone(ZoneInfo(row['zone']))
            elapsed = (arrive.astimezone(timezone.utc) - leave.astimezone(timezone.utc)).total_seconds()
        else:
            raise ValueError('Missing or mixed route time evidence')
        if (local_departure.strftime('%Y-%m-%dT%H:%M') != date + 'T09:00'
                or abs(elapsed - seconds) > 2):
            raise ValueError('Unexpected local departure or inconsistent elapsed time')
        if distance < .95 * 1000 * haversine(*points[0], *points[-1]):
            raise ValueError('Distance is shorter than the snapped endpoints')
    except (TypeError, ValueError, KeyError, AttributeError) as exc:
        return {'status': 'invalid', 'reason': str(exc)}
    return {'status': 'verified_geometry', 'region': data.get('region'),
            'distanceMetres': round(distance), 'seconds': seconds, 'vertices': len(points)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument('--local-port', type=int)
    target.add_argument('--preview', action='store_true', help='Authenticated CLI, only known zero-overage route backends')
    parser.add_argument('--date', required=True)
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    datetime.strptime(args.date, '%Y-%m-%d')
    if args.local_port is not None and not 1024 <= args.local_port <= 65535:
        parser.error('Expected a non-privileged loopback port')
    host = PREVIEW if args.preview else f'http://127.0.0.1:{args.local_port}'
    url = host + '/api/route-estimate'

    def call(payload=None):
        if not args.preview:
            return fetch_json(url, payload)
        command = ['vercel', 'curl', url, '--silent', '--show-error', '--max-time', '44']
        if payload is not None:
            command += ['--request', 'POST', '--header', 'Content-Type: application/json',
                        '--data', json.dumps(payload)]
        try:
            response = subprocess.run(command, capture_output=True, text=True, timeout=50, check=True)
            data = json.loads(response.stdout)
        except (OSError, subprocess.SubprocessError, ValueError):
            return ('preview_auth_or_transport_failure', None)
        return ('response', data) if isinstance(data, dict) else ('invalid', None)

    outcome, manifest = call()
    if outcome != 'response' or not isinstance(manifest.get('regions'), list):
        raise SystemExit('Route manifest unavailable; no requests sent: ' + outcome)
    cases = json.loads(FIXTURE.read_text())
    rows = []
    window = monotonic()
    for idx, row in enumerate(cases):
        if idx and idx % 6 == 0:
            # The gateway allows only 12 eligible checks per rolling minute
            # per caller. Pace the audit; don't turn quotas into false gaps.
            sleep(max(0, 62 - (monotonic() - window)))
            window = monotonic()
        origin, destination = row['pairs']
        modes = {}
        for mode in ('walk', 'car'):
            outcome, data = call(dict(origin=origin, destination=destination, mode=mode,
                                      date=args.date, time='09:00'))
            modes[mode] = assess(data, row, mode, args.date) if outcome == 'response' else {'status': outcome}
        rows.append({**row, 'modes': modes})
    results = {mode: dict(Counter(row['modes'][mode]['status'] for row in rows))
               for mode in ('walk', 'car')}
    args.out.write_text(json.dumps(dict(tier='preview' if args.preview else 'local-road-graph',
                                       date=args.date, endpoint=urlparse(url).path,
                                       checkedAt=datetime.now(timezone.utc).isoformat(),
                                       caseCount=len(rows), counts=results,
                                       scope='Sample shape/time validation; not mapping accuracy or global coverage.',
                                       regions=[{k: r[k] for k in ('id','modes','bounds') if k in r}
                                                for r in manifest['regions']], cases=rows), indent=2)+'\n')
    print(json.dumps(results))


if __name__ == '__main__':
    main()
