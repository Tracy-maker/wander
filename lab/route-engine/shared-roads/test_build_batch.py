import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from build_batch import ROOT, preflight, run


class BatchBuildTest(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT/'pack-catalog.json').read_text())
        self.lock = json.loads((ROOT/'pilot-sources.json').read_text())
        self.ids = ['islands-mainland','au-southeast-261212']

    def test_reject_entire_batch_before_build_on_cumulative_overage(self):
        with self.assertRaisesRegex(ValueError, 'Combined'):
            preflight(self.catalog, self.lock, self.ids, 140_000_000)
        with self.assertRaises(ValueError):
            preflight(self.catalog, self.lock, [self.ids[0]]*2, 200_000_000)

    def test_independent_pack_finishes_after_another_pack_fails(self):
        plans = preflight(self.catalog, self.lock, self.ids, 160_000_000)
        with TemporaryDirectory() as tmp:
            output = Path(tmp)
            calls = []
            def build(config, dest, local):
                calls.append(config['packId'])
                dest.mkdir()
                (dest/'probe').write_text('ok')
                if config['packId']==self.ids[0]:
                    raise ValueError('source changed')
            first = run(plans, output, builder=build)
            self.assertEqual([r['status'] for r in first], ['failed','built_offline'])
            self.assertEqual(len(list(output.iterdir())), 1)
            self.assertEqual(run(plans, output, builder=build)[1]['status'], 'already_staged_not_rechecked')
            self.assertEqual(calls, [*self.ids, self.ids[0]])


if __name__ == '__main__':
    unittest.main()
