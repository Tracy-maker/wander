import unittest
import json
from io import BytesIO
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Thread
from unittest.mock import patch
from server import RouteWork, local_engine_config, pilot_day_evidence, request_input, road_geometry, route

REQUEST = {'origin': [37.743, -25.6573], 'destination': [37.7509, -25.6822],
           'mode': 'walk', 'date': '2026-12-17', 'time': '09:00'}


class SharedRoadGuardTests(unittest.TestCase):
    def test_refuses_transit_before_engine(self):
        self.assertEqual(route({**REQUEST, 'mode': 'transit'}, None, None)['status'], 'not_covered')

    def test_no_route_for_destinations_outside_resource_budget(self):
        self.assertEqual(route({**REQUEST, 'destination': [1.2, 103.8]}, None, None)['status'], 'no_verified_route')

    def test_rejects_ambiguous_departure_and_invalid_points(self):
        request = {**REQUEST, 'date': '2026-11-01', 'time': '01:30'}
        self.assertEqual(route(request, None, lambda **kw: 'America/New_York')['status'], 'no_verified_route')
        with self.assertRaises(ValueError):
            request_input({**REQUEST, 'destination': [True, 0]})

    def test_exact_parallel_requests_coalesce_without_queueing_different_work(self):
        entered, release, follower_waiting = Event(), Event(), Event()
        calls, responses = [], []

        def calculate(body):
            calls.append(body)
            entered.set()
            self.assertTrue(release.wait(3))
            return {'status': 'ok', 'routes': []}

        work = RouteWork(calculate)
        first = Thread(target=lambda: responses.append(work(REQUEST)))
        second = Thread(target=lambda: responses.append(work({**REQUEST, 'unused': True})))
        first.start()
        try:
            self.assertTrue(entered.wait(2))
            original = work.active[1].result

            def await_result(*args, **kwargs):
                follower_waiting.set()
                return original(*args, **kwargs)

            with patch.object(work.active[1], 'result', side_effect=await_result):
                second.start()
                self.assertTrue(follower_waiting.wait(2))
                self.assertEqual(work({**REQUEST, 'time': '09:04'})[0], 503)
                self.assertEqual(work({**REQUEST, 'mode': 'transit'}), (200, {'status': 'not_covered', 'routes': []}))
                self.assertEqual(len(calls), 1)
                release.set()
                second.join(3)
        finally:
            release.set()
            first.join(3)
        self.assertEqual(responses, [(200, {'status': 'ok', 'routes': []})]*2)
        self.assertEqual(work(REQUEST)[0], 200)
        self.assertEqual(len(calls), 2)

    def test_duplicate_wait_is_bounded_and_router_can_recover_after_error(self):
        entered, release = Event(), Event()

        def fail(_body):
            entered.set()
            release.wait(3)
            raise ValueError('local test error')

        work = RouteWork(fail, duplicate_wait=0)
        responses = []
        first = Thread(target=lambda: responses.append(work(REQUEST)))
        first.start()
        try:
            self.assertTrue(entered.wait(2))
            self.assertEqual(work(REQUEST)[0], 503)
        finally:
            release.set()
            first.join(3)
        self.assertEqual(responses, [(503, {'status': 'unavailable', 'routes': []})])
        work.calculate = lambda _body: {'status': 'ok', 'routes': []}
        self.assertEqual(work(REQUEST)[0], 200)

    def test_a_full_day_requires_every_ordered_network_leg(self):
        points = [[35.68, 139.69], [35.69, 139.70], [35.70, 139.71], [35.71, 139.72]]
        table = [{'id': 'shared-test-day', 'stops': [{'role': role, 'point': point}
                  for role, point in zip(('stay', 'sight', 'food', 'sight'), points)]}]
        calls = []

        def good(body):
            calls.append((body['mode'], body['origin'], body['destination']))
            return {'status': 'ok', 'routes': [{'totalSeconds': 120, 'legs': [
                {'distance': 500, 'geometrySource': 'street_network', 'legGeometry': {'points': 'encoded'}}
            ]}]}

        results = pilot_day_evidence(table, good)
        self.assertEqual(calls, [(mode, a, b) for mode in ('walk', 'car') for a, b in zip(points, points[1:])])
        self.assertTrue(all(r['legs'] == 3 and r['metres'] == 1500 and r['seconds'] == 360 for r in results))
        with self.assertRaises(ValueError):
            pilot_day_evidence(table, lambda body: {'status': 'not_covered'} if body['origin'] == points[1] else good(body))

    def test_native_no_path_is_not_a_service_outage(self):
        class Unreachable(Exception):
            code = 442

        class Actor:
            def route(self, _request):
                raise Unreachable()

        response = route(REQUEST, Actor(), lambda **kw: 'Atlantic/Azores')
        self.assertEqual(response, {'status': 'no_verified_route', 'routes': []})

    def test_polyline6_is_reencoded_as_polyline5(self):
        # Two known native points: (0,0), (0.0001,0.0002).
        self.assertEqual(road_geometry('??gEoK'), ([0, 0], [.0001, .0002], '??Sg@'))
        with self.assertRaises(ValueError):
            road_geometry('??gEo')


class TileConfigTests(unittest.TestCase):
    def test_mount_and_native_cache_are_required(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            config = root / 'valhalla.json'
            def write(**options):
                config.write_text(json.dumps({'mjolnir': options,
                                             'service_limits': {'auto': {}, 'pedestrian': {}}}))
            write(tile_dir='tiles')
            tiles = root / 'tiles' / '2'
            tiles.mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, 'no local graph'):
                local_engine_config(config)
            (tiles / 'sample.gph').write_bytes(b'fixture')
            result = local_engine_config(config)['mjolnir']
            self.assertEqual(result['tile_dir'], str(tiles.parent))
            self.assertEqual(result['max_cache_size'], 128 * 1024 * 1024)
            self.assertTrue(result['lru_mem_cache_hard_control'])
            with self.assertRaises(ValueError):
                local_engine_config(config, 1024)
            write(tile_dir='tiles', tile_url='https://example.invalid/{tilePath}')
            with self.assertRaisesRegex(ValueError, 'Remote runtime routing tiles'):
                local_engine_config(config)
            write(tile_dir='tiles', tile_extract='tiles.tar')
            (root / 'tiles.tar').touch()
            with self.assertRaisesRegex(ValueError, 'archive'):
                local_engine_config(config)
            (root / 'tiles.tar').write_bytes(bytes(1024))
            with self.assertRaisesRegex(ValueError, 'archive'):
                local_engine_config(config)
            (root / 'tiles.tar').write_bytes(b'x' * 4096)
            with self.assertRaisesRegex(ValueError, 'archive'):
                local_engine_config(config)

            def write_tar(tile_path):
                with tarfile.open(root / 'tiles.tar', 'w') as archive:
                    for name in ('index.bin', tile_path):
                        entry = tarfile.TarInfo(name)
                        entry.size = 512
                        archive.addfile(entry, BytesIO(bytes(entry.size)))

            write_tar('README.txt')
            with self.assertRaisesRegex(ValueError, 'no local graph tile'):
                local_engine_config(config)
            write_tar('2/000/001/234.gph')
            result = local_engine_config(config)['mjolnir']
            self.assertEqual(result['tile_dir'], '')
            self.assertEqual(result['tile_extract'], str(root / 'tiles.tar'))


if __name__ == '__main__':
    unittest.main()
