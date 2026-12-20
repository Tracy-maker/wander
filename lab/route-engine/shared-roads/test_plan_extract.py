import unittest
from plan_extract import plan


class ExtractPlanningTest(unittest.TestCase):
    def test_legacy_city_fit_does_not_mean_southern_margin_fits(self):
        report=plan((-38,-37.72,144.82,145.11),(-38.02,-37.53,144.68,145.30),15,90_962_504)
        self.assertEqual(report["status"],"core-only")
        self.assertLess(report["requestedDataHalo"][0],-38.02)
        self.assertFalse(report["requiresOfflineClipForBudget"])

    def test_parent_clip_budget_and_no_published_halo(self):
        core=(1,2,10,12)
        self.assertEqual(plan(core,(0,3,9,13),15,230_000_000)["advertisedCoreCandidate"],core)
        self.assertTrue(plan(core,(0,3,9,13),15,230_000_000)["requiresOfflineClipForBudget"])
        self.assertEqual(plan(core,(1.1,3,9,13),15,100)["status"],"source-does-not-cover-core")

    def test_refuses_date_line_and_polar_inputs_instead_of_wrapping(self):
        for core in ((1,2,179,-179),(88.95,88.99,1,2),(2,1,9,10)):
            with self.subTest(core=core), self.assertRaises(ValueError):
                plan(core,(0,3,9,13),15,100)
