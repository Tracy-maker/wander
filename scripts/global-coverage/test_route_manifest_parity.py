import unittest
from route_manifest_parity import compare


def manifest(*regions):
    return {"version": 1, "regions": [{"bounds": bounds, "modes": modes} for bounds, modes in regions]}


class RouteManifestParityTest(unittest.TestCase):
    def test_lost_mode_keeps_gate_closed_despite_more_regions(self):
        legacy = manifest(([0, 5, 0, 5], ["walk", "car", "transit"]))
        preview = manifest(([0, 5, 0, 5], ["walk", "car"]), ([10, 20, 10, 20], ["walk", "car", "transit"]))
        report = compare(legacy, preview, [{"id": "A", "points": [[1, 1], [2, 2]]}])
        self.assertEqual(report["preMergeGate"], "hold")
        self.assertEqual(report["journeys"][0]["lost"], ["transit"])

    def test_control_never_passes_if_both_manifests_empty(self):
        report = compare(manifest(), manifest(), [{"id": "A", "points": [[1, 1], [2, 2]],
                                                   "minimumMainModes": ["walk"]}])
        self.assertEqual(report["preMergeGate"], "hold")
        self.assertEqual(report["journeys"][0]["missingMainBaseline"], ["walk"])

    def test_antimeridian_and_all_points_required(self):
        legacy = manifest(([-10, 10, 165, -168], ["walk"]))
        preview = manifest(([-10, 10, 165, 179], ["walk"]))
        controls = [{"id": "border", "points": [[1, 170], [2, -175]]}]
        self.assertEqual(compare(legacy, preview, controls)["journeys"][0]["lost"], ["walk"])
        self.assertEqual(compare(legacy, legacy, controls)["preMergeGate"], "configuration-matches")

    def test_rejects_bad_input(self):
        with self.assertRaises(ValueError):
            compare(manifest(([0, 5, 0, 5], ["public"])), manifest(), [{"id": "A", "points": [[1, 1], [2, 2]]}])
