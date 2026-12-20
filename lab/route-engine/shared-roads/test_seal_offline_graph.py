import io
import json
from pathlib import Path
import tarfile
from tempfile import TemporaryDirectory
import unittest

from seal_offline_graph import digest,expand,package


class SealTest(unittest.TestCase):
    def setUp(self):
        self.temp=TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.graph=self.root/'source'
        self.graph.mkdir()
        self.archive=self.graph/'tiles.tar'
        with tarfile.open(self.archive,'w') as archive:
            tile=tarfile.TarInfo('2/000/123.gph')
            tile.size=4
            archive.addfile(tile,io.BytesIO(b'test'))
        (self.graph/'snapshot.json').write_text(json.dumps({'artifact':{'bytes':self.archive.stat().st_size,
                                                                         'sha256':digest(self.archive)}}))
        (self.graph/'valhalla.json').write_text('{"mjolnir":{"tile_extract":"tiles.tar","tile_dir":""}}')
        self.pilot=self.root/'pilot.json'
        self.pilot.write_text('{"startupProbes":[]}')
        self.ctx=self.root/'context'
        package(self.graph,self.pilot,self.ctx)

    def test_reopens_identical_local_archive(self):
        out=self.root/'graph'
        expand(self.ctx,out)
        self.assertEqual(digest(self.archive),digest(out/'tiles.tar'))
        self.assertIn('seal_offline_graph.py expand', (self.ctx/'Dockerfile.vercel').read_text())

    def test_size_and_integrity_fail_closed(self):
        path=self.ctx/'graph-lock.json'
        lock=json.loads(path.read_text())
        lock['archiveBytes']-=100
        path.write_text(json.dumps(lock))
        with self.assertRaisesRegex(ValueError,'expands beyond'):
            expand(self.ctx,self.root/'output')
        self.assertFalse((self.root/'output').exists())
        lock['archiveBytes']+=100
        path.write_text(json.dumps(lock))
        (self.ctx/'pilot.json').write_text('{}')
        with self.assertRaisesRegex(ValueError,'metadata changed'):
            expand(self.ctx,self.root/'output')
        self.assertFalse((self.root/'output').exists())
