"""Authenticated WanderWhiz road routing over one locally mounted Valhalla graph."""
import hmac
import json
import math
import os
import re
import resource
import time
import tarfile
from concurrent.futures import Future
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from itertools import islice
from pathlib import Path
from threading import BoundedSemaphore, Lock
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

LIMIT_METRES = {'walk': 50_000, 'car': 2_000_000}
SNAP_METRES = 180
ROUTE_MODE = {'walk': ('pedestrian', 'WALK'), 'car': ('auto', 'CAR')}
# 442 is Valhalla’s native search exhaustion, not a service outage.
NO_ROUTE_CODES = {154, 170, 171, 172, 442}
MAX_SHAPE = 170_000


def result(status):
    return {'status': status, 'routes': []}


def metres(first, second):
    a, x, b, y = map(math.radians, (*first, *second))
    v = math.sin((a-b)/2)**2 + math.cos(a)*math.cos(b)*math.sin((x-y)/2)**2
    return 12_742_000 * math.asin(math.sqrt(min(1, max(0, v))))


def point(value):
    if (not isinstance(value, list) or len(value) != 2
            or any(type(n) not in (int, float) for n in value)
            or not -90 <= value[0] <= 90 or not -180 <= value[1] <= 180):
        raise ValueError('Invalid map point')
    return value


def road_geometry(shape):
    """Decode Valhalla polyline6, return exact endpoints and app-compatible polyline5."""
    if not isinstance(shape, str) or not 4 <= len(shape) <= MAX_SHAPE:
        raise ValueError('Invalid road shape')
    values, i, location = [], 0, [0, 0]
    while i < len(shape):
        for axis in (0, 1):
            n, shift = 0, 0
            while True:
                if i == len(shape) or shift > 30:
                    raise ValueError('Incomplete road shape')
                c = ord(shape[i])-63
                i += 1
                if not 0 <= c <= 63:
                    raise ValueError('Invalid road shape character')
                n |= (c & 31) << shift
                if c < 32:
                    break
                shift += 5
            location[axis] += ~(n >> 1) if n & 1 else n >> 1
        values.append(point([location[0]/1e6, location[1]/1e6]))
    if len(values) < 2:
        raise ValueError('Road shape has fewer than two points')
    encoded, last = [], [0, 0]
    for pair in values:
        for axis, n in enumerate(pair):
            n = round(n*1e5)
            diff, last[axis] = n-last[axis], n
            v = (diff << 1) ^ (-1 if diff < 0 else 0)
            while v >= 32:
                encoded.append(chr(63 + ((v & 31) | 32)))
                v >>= 5
            encoded.append(chr(v+63))
    return values[0], values[-1], ''.join(encoded)


def request_input(body):
    if not isinstance(body, dict) or not isinstance(body.get('mode'), str):
        raise ValueError('Missing mode')
    mode = body['mode']
    if mode not in (*ROUTE_MODE, 'transit'):
        raise ValueError('Unknown mode')
    a, b = (point(body.get(key)) for key in ('origin', 'destination'))
    stamp = str(body.get('date', '')) + 'T' + str(body.get('time', ''))
    if not re.fullmatch(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}', stamp):
        raise ValueError('Invalid local departure')
    return mode, a, b, datetime.fromisoformat(stamp)


def route(body, actor, tz_at):
    mode, start, end, requested = request_input(body)
    if mode == 'transit':
        return result('not_covered')
    direct = metres(start, end)  # input resource bound only; never returned as route distance
    if direct <= 1 or direct > LIMIT_METRES[mode]:
        return result('no_verified_route')
    try:
        zone_from, zone_to = [ZoneInfo(tz_at(lat=p[0], lng=p[1]) or '') for p in (start, end)]
    except (ValueError, ZoneInfoNotFoundError):
        return result('no_verified_route')
    departure = requested.replace(tzinfo=zone_from)
    alternate = requested.replace(tzinfo=zone_from, fold=1)
    if (departure.utcoffset() != alternate.utcoffset()
            or departure.astimezone(UTC).astimezone(zone_from).replace(tzinfo=None) != requested):
        return result('no_verified_route')
    costing, output_mode = ROUTE_MODE[mode]
    try:
        raw = actor.route({
            'locations': [{'lat': lat, 'lon': lon, 'search_cutoff': SNAP_METRES} for lat, lon in (start, end)],
            'costing': costing, 'costing_options': {costing: {'use_ferry': 0}},
            'units': 'kilometers', 'shape_format': 'polyline6', 'directions_type': 'none',
        })
    except Exception as exc:
        if getattr(exc, 'code', None) in NO_ROUTE_CODES:
            return result('no_verified_route')
        raise
    try:
        trip = raw['trip']
        if trip['status'] != 0 or trip['units'] != 'kilometers' or len(trip['legs']) != 1:
            return result('no_verified_route')
        summary = trip['legs'][0]['summary']
        if summary['has_ferry'] or summary['has_time_restrictions']:
            return result('no_verified_route')
        distance, duration = summary['length'] * 1000, summary['time']
        if any(type(n) not in (float, int) or not math.isfinite(n) or n <= 0 for n in (distance, duration)):
            return result('no_verified_route')
        p, q, shape = road_geometry(trip['legs'][0]['shape'])
        if metres(start, p) > SNAP_METRES or metres(end, q) > SNAP_METRES:
            return result('no_verified_route')
    except (IndexError, KeyError, TypeError, ValueError):
        return result('no_verified_route')
    seconds = math.ceil(duration)
    arrival = (departure.astimezone(UTC)+timedelta(seconds=seconds)).astimezone(zone_to)
    leave, arrive = departure.isoformat(), arrival.isoformat()
    leg = {'mode': output_mode, 'distance': round(distance, 2), 'geometrySource': 'street_network',
           'from': {'name': 'Start', 'lat': p[0], 'lon': p[1]}, 'to': {'name': 'Destination', 'lat': q[0], 'lon': q[1]},
           'legGeometry': {'points': shape}, 'route': None,
           'start': {'scheduledTime': leave}, 'end': {'scheduledTime': arrive}}
    return {'status': 'ok', 'coverage': 'network', 'scheduleBased': False, 'realtime': False,
            'routes': [{'leaveAt': leave, 'arriveAt': arrive, 'totalSeconds': seconds,
                        'waitBeforeDepartureSeconds': 0, 'transferCount': 0, 'legs': [leg]}]}


class RouteWork:
    """One native calculation, with a short wait for identical requests only."""

    def __init__(self, calculate, duplicate_wait=4):
        self.calculate = calculate
        self.duplicate_wait = duplicate_wait
        self.guard = Lock()
        self.active = None

    def __call__(self, body):
        mode, start, end, departure = request_input(body)
        if mode == 'transit':
            return 200, result('not_covered')
        key = mode, tuple(start), tuple(end), departure
        with self.guard:
            leader = self.active is None
            if leader:
                completed = Future()
                self.active = key, completed
            elif self.active[0] == key:
                completed = self.active[1]
            else:
                return 503, result('unavailable')
        if not leader:
            try:
                return completed.result(timeout=self.duplicate_wait)
            except TimeoutError:
                return 503, result('unavailable')
        response = 503, result('unavailable')
        try:
            response = 200, self.calculate(body)
        except Exception:
            pass
        finally:
            with self.guard:
                self.active = None
                completed.set_result(response)
        return response


class BoundedHTTPServer(ThreadingHTTPServer):
    # Refuse excess connections before allocating a thread.
    request_queue_size = 8

    def __init__(self, address, handler):
        self.slots = BoundedSemaphore(8)
        super().__init__(address, handler)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


def verify_tile_extract(path):
    """Fast fail-closed header check, not a coverage or graph integrity proof."""
    size = path.stat().st_size
    if not path.is_file() or size < 1024:
        raise ValueError('Valhalla tile archive is missing or empty')
    try:
        # Native Valhalla memory-maps an uncompressed archive. The builder
        # writes its optional index followed by numeric *.gph tile paths.
        # Read only a bounded prefix of tar headers, not the graph payloads.
        with tarfile.open(path, 'r:') as archive:
            for member in islice(archive, 32):
                if (member.isreg() and
                        re.fullmatch(r'(?:[0-2]/)(?:[0-9]{3}/)*[0-9]{3}\.gph', member.name)
                        and 0 < member.size <= size - member.offset_data):
                    return
    except (tarfile.TarError, OSError) as error:
        raise ValueError('Valhalla tile archive is not a readable uncompressed tar') from error
    raise ValueError('Valhalla tile archive has no local graph tile in its header prefix')


def local_engine_config(settings, cache_mib=128):
    """Mount a prebuilt graph and load only requested tiles using a bounded native cache."""
    if type(cache_mib) is not int or not 32 <= cache_mib <= 256:
        raise ValueError('Valhalla tile cache must be 32–256 MiB')
    settings = Path(settings).resolve(strict=True)
    config = json.loads(settings.read_text())
    graph = config['mjolnir']
    for key in ('tile_url', 'traffic_tile_url'):
        if graph.get(key):
            raise ValueError('Remote runtime routing tiles are disabled; mount a reviewed graph snapshot')
    # Accept exactly one source. Never read an older directory as silent
    # fallback for an extract that does not contain the requested region.
    if graph.get('tile_extract'):
        extract = (settings.parent / graph['tile_extract']).resolve(strict=True)
        verify_tile_extract(extract)
        graph.update(tile_extract=str(extract), tile_dir='')
    elif graph.get('tile_dir'):
        directory = (settings.parent / graph['tile_dir']).resolve(strict=True)
        if not directory.is_dir() or not any(
                tile.is_file() and tile.stat().st_size > 0
                for pattern in ('*.gph', '*.gph.gz') for tile in directory.rglob(pattern)):
            raise ValueError('Valhalla tile directory has no local graph')
        graph['tile_dir'] = str(directory)
    else:
        raise ValueError('Local Valhalla graph is required')
    graph.update(max_cache_size=cache_mib * 1024 * 1024, use_lru_mem_cache=True,
                 lru_mem_cache_hard_control=True, global_synchronized_cache=True,
                 max_concurrent_reader_users=1)
    limits = config['service_limits']
    for ours, (profile, _) in ROUTE_MODE.items():
        limits[profile]['max_distance'] = LIMIT_METRES[ours]
        limits[profile]['max_locations'] = 2
    return config



def pilot_evidence(config, calculate):
    """Route only fixed public smoke coordinates once, while the process starts."""
    today = datetime.now(UTC).date().isoformat()
    rows = []
    for item in config['startupProbes']:
        for mode in ROUTE_MODE:
            start = time.perf_counter()
            result = calculate({'origin': item['origin'], 'destination': item['destination'],
                                'date': today, 'time': '09:00', 'mode': mode})
            if result.get('status') != 'ok' or len(result['routes']) != 1:
                raise ValueError('Pilot graph failed its bounded startup check')
            journey = result['routes'][0]
            metres = sum(leg['distance'] for leg in journey['legs'])
            if not (metres > 0 and journey['totalSeconds'] > 0 and
                    all(leg['geometrySource'] == 'street_network' and leg['legGeometry']['points']
                        for leg in journey['legs'])):
                raise ValueError('Pilot graph did not return authoritative road geometry')
            rows.append({'region': item['id'], 'mode': mode, 'metres': round(metres),
                         'seconds': journey['totalSeconds'],
                         'calculationMs': round(1000 * (time.perf_counter() - start), 1)})
    return rows


def pilot_day_evidence(fixtures, calculate):
    """Check all ordered road legs of a bounded day, not just endpoints."""
    today = datetime.now(UTC).date().isoformat()
    results = []
    for fixture in fixtures:
        stops = fixture['stops']
        if (not 4 <= len(stops) <= 9 or not {'stay', 'sight', 'food'} <= {stop['role'] for stop in stops}):
            raise ValueError('Pilot full-day checks require stays, food and sights')
        for mode in ROUTE_MODE:
            metres = seconds = 0
            for start, end in zip(stops, stops[1:]):
                answer = calculate({'origin': start['point'], 'destination': end['point'],
                                    'date': today, 'time': '09:00', 'mode': mode})
                if answer.get('status') != 'ok' or len(answer['routes']) != 1:
                    raise ValueError('Pilot full-day check contains a missing road leg')
                route = answer['routes'][0]
                if route['totalSeconds'] <= 0 or not route['legs'] or any(
                    leg['geometrySource'] != 'street_network' or not leg['legGeometry']['points']
                    or leg['distance'] <= 0 for leg in route['legs']
                ):
                    raise ValueError('Pilot full-day check contains unverified road geometry')
                metres += sum(leg['distance'] for leg in route['legs'])
                seconds += route['totalSeconds']
            results.append({'id': fixture['id'], 'mode': mode, 'legs': len(stops)-1,
                            'metres': round(metres), 'seconds': seconds})
    return results

def serve():
    from valhalla import Actor
    from timezonefinder import TimezoneFinder

    boot = time.perf_counter()
    token = os.environ['WANDER_ROUTER_BEARER']
    if len(token) < 16:
        raise ValueError('Independent router credential required')
    config = local_engine_config(os.environ['WANDER_VALHALLA_CONFIG'],
                                 int(os.environ.get('WANDER_VALHALLA_CACHE_MIB', '128')))
    actor, tz = Actor(config), TimezoneFinder()

    def calculate(body):
        return route(body, actor, tz.timezone_at)

    pilot_path = os.environ.get('WANDER_ROUTER_PILOT_CONFIG')
    pilot = json.loads(Path(pilot_path).read_text()) if pilot_path else None
    health = {'status': 'alive', 'profiles': ['walk', 'car']}
    if pilot:
        health.update(startupRoutes=pilot_evidence(pilot, calculate),
                      startupDays=pilot_day_evidence(pilot.get('startupItineraries', []), calculate),
                      archiveBytes=Path(config['mjolnir']['tile_extract']).stat().st_size,
                      peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                      startupMs=round(1000 * (time.perf_counter() - boot), 1))
    work = RouteWork(calculate)

    class Handler(BaseHTTPRequestHandler):
        def reply(self, status, payload):
            raw = json.dumps(payload, separators=(',', ':'), allow_nan=False).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def setup(self):
            super().setup()
            self.connection.settimeout(5)

        def do_GET(self):
            return self.reply(200, health) if self.path == '/health' else self.reply(404, result('not_covered'))

        def do_POST(self):
            if self.path != '/v1/check':
                return self.reply(404, result('not_covered'))
            if not hmac.compare_digest(self.headers.get('Authorization', '').encode(), ('Bearer '+token).encode()):
                return self.reply(401, result('unavailable'))
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if not 0 < size <= 1024:
                    raise ValueError('Invalid request size')
                parsed = json.loads(self.rfile.read(size))
                _, start, end, _ = request_input(parsed)
            except (OSError, ValueError, UnicodeError):
                return self.reply(400, result('unavailable'))
            if pilot and not any(all(south <= lat <= north and west <= lon <= east
                                     for lat, lon in (start, end))
                                 for south, north, west, east in (x['bounds'] for x in pilot['sources'])):
                return self.reply(200, result('not_covered'))
            return self.reply(*work(parsed))

    BoundedHTTPServer((os.environ.get('WANDER_ROUTER_BIND', '127.0.0.1'), int(os.environ.get('PORT', '3010'))), Handler).serve_forever()


if __name__ == '__main__':
    serve()
