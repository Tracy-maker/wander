from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from profile_graph import gzip_bytes, profile


class GraphProfileTest(unittest.TestCase):
    def test_streams_deterministic_compression_without_creating_an_archive(self):
        with TemporaryDirectory() as work:
            path = Path(work) / 'tiles.tar'
            path.write_bytes(b'fixture' * 262144)
            measured = gzip_bytes(path)
            self.assertEqual(measured, gzip_bytes(path))
            self.assertTrue(0 < measured < path.stat().st_size)
            self.assertEqual(list(Path(work).iterdir()), [path])

    def test_rejects_unbounded_inputs_before_loading_native_engine(self):
        for fixtures, rounds in (([], 1), ([{}] * 13, 1), ([{}], 6), ([{}], True)):
            with self.subTest(fixtures=fixtures, rounds=rounds), self.assertRaises(ValueError):
                profile(Path('must-not-be-read'), fixtures, 32, rounds)
