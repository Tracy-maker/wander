import unittest

from shared_road_smoke import assess


def encoded(points):
    previous = [0, 0]
    result = []
    for point in points:
        for axis, number in enumerate(point):
            scaled = round(number * 100_000)
            delta = scaled - previous[axis]
            previous[axis] = scaled
            value = ~(delta << 1) if delta < 0 else delta << 1
            while value >= 32:
                result.append(chr((32 | (value & 31)) + 63))
                value >>= 5
            result.append(chr(value + 63))
    return ''.join(result)


class RoadClockEvidenceTests(unittest.TestCase):
    date = '2026-12-25'
    row = {'zone': 'Asia/Singapore', 'pairs': ([1.2831, 103.8607], [1.2886, 103.8467])}

    def check(self, region, leave, arrive, seconds=1200, expected='verified_geometry'):
        body = {'status': 'ok', 'region': region, 'routes': [{
            'leaveAt': leave, 'arriveAt': arrive, 'totalSeconds': seconds,
            'legs': [{'mode': 'WALK', 'geometrySource': 'street_network',
                      'distance': 2500, 'legGeometry': {'points': encoded(self.row['pairs'])}}]
        }]}
        self.assertEqual(assess(body, self.row, 'walk', self.date)['status'], expected)

    def test_geoapify_local_plan_labels_and_regional_absolute_times(self):
        self.check('geoapify', self.date+'T09:00:00', self.date+'T09:20:00')
        self.check('regional', self.date+'T09:00:00+08:00', self.date+'T09:20:00+08:00')
        self.check('regional', self.date+'T01:00:00Z', self.date+'T01:20:00Z')

    def test_bad_or_ambiguous_time_evidence_is_not_accepted(self):
        invalid = [
            ('regional', self.date+'T09:00:00', self.date+'T09:20:00'),
            ('geoapify', self.date+'T09:00:00', self.date+'T09:20:00+08:00'),
            ('geoapify', self.date+'T09:00:00', self.date+'T09:30:00'),
            ('geoapify', self.date+'T10:00:00', self.date+'T10:20:00'),
            ('regional', self.date+'T09:00:00Z', self.date+'T09:20:00Z'),
            ('regional', self.date+'T01:00:00Z', self.date+'T01:30:00Z'),
        ]
        for region, leave, arrive in invalid:
            with self.subTest(region=region, leave=leave, arrive=arrive):
                self.check(region, leave, arrive, expected='invalid')


if __name__ == '__main__':
    unittest.main()
