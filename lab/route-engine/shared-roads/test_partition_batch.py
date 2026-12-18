from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from partition_batch import split, stage, digest


class PartitionTest(unittest.TestCase):
    def test_long_dimension_keeps_shared_boundary(self):
        left, right = split((-38,-37,140,145))
        self.assertEqual(left[3],right[2])
        self.assertEqual(left[:2],right[:2])

    def test_sizes_force_split_but_corridor_must_stay_in_one_graph(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            parent = root/'metro.osm.pbf'
            parent.write_bytes(b'Map')
            calls = []
            def crop(command, **_):
                calls.append(command)
                Path(command[command.index('-o')+1]).write_bytes(b'x'*(20 if len(calls)==1 else 5))
            def build(target, *_args, **_kwargs):
                target.mkdir()
                return dict(artifact=dict(bytes=10,sha256='0'*64),tileCount=2)
            with patch('partition_batch.subprocess.run',side_effect=crop), patch('partition_batch.build',side_effect=build):
                result = stage(parent,digest(parent),(-38,-37,140,145),(-38,-37,140,145),root/'result',
                               osmium='osmium',input_cap=10,halo=0,depth=1,corridors=[(-37.9,-37.1,141,144)])
            self.assertEqual([r['id'] for r in result['processed']],['region-0','region-1','corridor-0'])
            self.assertFalse(result['onlineCoverageProven'])
            self.assertEqual(result['parentSha256'],digest(parent))
            self.assertTrue(all(r['archiveSha256']=='0'*64 for r in result['processed']))
            self.assertTrue(all('smart' in call for call in calls))
            self.assertTrue((root/'result'/'manifest.json').exists())
