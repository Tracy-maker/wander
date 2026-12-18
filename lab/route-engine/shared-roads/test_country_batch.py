import unittest
from country_batch import plan, select, HOST, MAX_SOURCE_BYTES


def row(name, parent=None, domain=HOST):
    return {'properties': {'id': name, 'parent': parent,
            'urls': {'pbf': f'https://{domain}/continent/state/{name}-latest.osm.pbf'}}}


class CountryBatchTest(unittest.TestCase):
    def test_country_and_all_children_preserve_unknowns_without_claiming_connectivity(self):
        index = {'features': [row('au'), row('state-b', 'au'), row('state-a', 'au'),
                              row('other'), row('other-child', 'other')]}
        def inspect(url):
            return (None if 'state-a-' in url else MAX_SOURCE_BYTES if 'state-b-' in url
                    else MAX_SOURCE_BYTES + 1), None
        report = plan(index, 'au', inspect)
        self.assertEqual(report['parent']['status'], 'requires_offline_subdivision')
        self.assertEqual([r['status'] for r in report['subregions']],
                         ['metadata_unavailable', 'fits_source_budget_only'])
        self.assertFalse(report['publishable'])
        self.assertEqual(report['crossRegionConnectivity'], 'unverified')

    def test_untrusted_or_unknown_raises(self):
        with self.assertRaises(ValueError):
            select({'features': [row('au', domain='example.test')]}, 'au')
        with self.assertRaises(ValueError):
            select({'features': [row('au')]}, 'nope')
