import unittest
from server import request_input, road_geometry, route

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

    def test_polyline6_is_reencoded_as_polyline5(self):
        # Two known native points: (0,0), (0.0001,0.0002).
        self.assertEqual(road_geometry('??gEoK'), ([0, 0], [.0001, .0002], '??Sg@'))
        with self.assertRaises(ValueError):
            road_geometry('??gEo')


if __name__ == '__main__':
    unittest.main()
