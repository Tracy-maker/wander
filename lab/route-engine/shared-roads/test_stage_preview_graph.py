from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from build_snapshot import digest
from stage_preview_graph import MAX_SOURCE_BYTES, prepare, source_plan


def source(ident='region', size=None):
    row = {'id': ident, 'path': f'africa/{ident}-261216.osm.pbf', 'sha256': 'd' * 64}
    return row if size is None else {**row, 'sourceBytes': size}


class PackPreflightTests(TestCase):
    def test_dated_and_legacy_locks_both_work(self):
        old = {**source('legacy'), 'path': 'asia/example-latest.osm.pbf'}
        source_plan([old, source('dated', 42)])

    def test_country_subregion_lock_uses_canonical_path(self):
        source_plan([{**source('tasmania', 42),
                      'path': 'australia-oceania/australia/tasmania/tasmania-261216.osm.pbf'}])
        with self.assertRaises(ValueError):
            source_plan([{**source('tasmania', 42),
                          'path': 'australia-oceania/australia/tasmania/victoria-261216.osm.pbf'}])

    def test_pack_declared_over_budget_fails_before_network(self):
        with TemporaryDirectory() as root, patch('stage_preview_graph.download') as download:
            with self.assertRaisesRegex(ValueError, 'combined'):
                prepare({'sources': [source('large', MAX_SOURCE_BYTES), source('next', MAX_SOURCE_BYTES)]},
                        Path(root) / 'new')
            download.assert_not_called()

    def test_local_sizes_must_match_even_when_digest_matches(self):
        with TemporaryDirectory() as root, patch('stage_preview_graph.build') as build:
            root = Path(root)
            road = root / 'region.osm.pbf'
            road.write_bytes(b'test graph source')
            row = {**source(size=32), 'sha256': digest(road)}
            with self.assertRaisesRegex(ValueError, 'size does not match'):
                prepare({'sources': [row]}, root / 'new', root)
            build.assert_not_called()

    def test_duplicate_invalid_or_overlarge_source_never_reaches_build(self):
        for rows in ([source(), source()], [source(size=True)], [source(size=MAX_SOURCE_BYTES+1)],
                     [{**source(), 'path': 'https://elsewhere.example/file.osm.pbf'}]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                source_plan(rows)
