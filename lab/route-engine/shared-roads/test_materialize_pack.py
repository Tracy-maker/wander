from copy import deepcopy
import json
import unittest
from materialize_pack import ROOT, select_pack


class PackTest(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT/'pack-catalog.json').read_text())
        self.lock = json.loads((ROOT/'pilot-sources.json').read_text())

    def test_independent_pack_keeps_verified_fixture_and_source_locks(self):
        core = select_pack(self.catalog, self.lock, 'core')
        shard = deepcopy(select_pack(self.catalog, self.lock, 'islands-mainland'))
        self.assertEqual({row['id'] for row in core['sources']}, {'tokyo-wards', 'male', 'djibouti', 'liechtenstein'})
        self.assertEqual({row['id'] for row in shard['sources']}, {'fiji', 'belize', 'suriname'})
        self.assertEqual(len(core['startupItineraries']), 1)
        self.assertEqual(len(shard['startupItineraries']), 3)
        self.assertEqual(sum(row['sourceBytes'] for row in shard['sources']), 57057398)
        next(row for row in self.lock['sources'] if row['id'] == 'suriname')['sourceBytes'] += 16
        self.assertEqual(select_pack(self.catalog, self.lock, 'core'), core)
        self.assertNotEqual(select_pack(self.catalog, self.lock, 'islands-mainland'), shard)

    def test_southeast_australia_is_independently_versioned_and_road_only(self):
        pack = select_pack(self.catalog, self.lock, 'au-southeast-261212')
        self.assertEqual([row['id'] for row in pack['sources']], ['victoria-metro'])
        self.assertEqual(pack['sources'][0]['sourceBytes'], 90_962_504)
        self.assertEqual(len(pack['startupProbes']), 1)
        self.assertEqual([row['id'] for row in pack['startupItineraries']], ['melbourne-full-day'])
        self.assertEqual(pack['startupItineraries'][0]['stops'][0], pack['startupItineraries'][0]['stops'][-1])

    def test_missing_probes_and_unknown_packs_fail(self):
        self.lock['startupProbes'] = []
        with self.assertRaises(ValueError):
            select_pack(self.catalog, self.lock, 'core')
        with self.assertRaises(ValueError):
            select_pack(self.catalog, self.lock, '../core')
