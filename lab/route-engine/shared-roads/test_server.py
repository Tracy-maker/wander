import unittest
from threading import Event, Thread
from unittest.mock import patch
from server import RouteWork, request_input, road_geometry, route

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

    def test_polyline6_is_reencoded_as_polyline5(self):
        # Two known native points: (0,0), (0.0001,0.0002).
        self.assertEqual(road_geometry('??gEoK'), ([0, 0], [.0001, .0002], '??Sg@'))
        with self.assertRaises(ValueError):
            road_geometry('??gEo')


if __name__ == '__main__':
    unittest.main()
