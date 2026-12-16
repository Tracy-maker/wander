import unittest

from unified_coverage_report import reports


class UnifiedReportTests(unittest.TestCase):
    def test_reports_keep_configuration_historical_outages_and_untested_distinct(self):
        holidays = {'schema': 1, 'stats': [{'eligible': 249}]}
        events = {'mode': 'offline-source-routing-inventory', 'window': {}, 'rows': [
            {'city': 'A', 'tier': 'additional-source-planned'},
            {'city': 'B', 'tier': 'global-fallback-only'},
        ], 'totals': {'additionalSourcePlanned': 1, 'linkOnlyGapCandidates': 1}}
        routes = {key: 'metadata' for key in ('baselineCommit', 'checkedAt', 'sampleType', 'travelDateLocal')}
        routes['cities'] = [{'city': name, 'modes': {'walk': {
            'status': status, 'http': http, 'manifestMatches': matches,
        }}} for name, status, http, matches in [
            ('OK', 'ok', 200, ['region']), ('Outage', 'unavailable', 503, ['region']),
            ('Gap', 'not_covered', 200, []), ('No probe', 'not_tested', None, []),
        ]]
        result = reports(holidays, events, routes)
        walk = result['transportation']['modes']['walk']
        self.assertEqual(walk['configured_within_historical_sample'], {'numerator': 2, 'denominator': 3})
        self.assertEqual(walk['historical_online_validated_response'], {'numerator': 1, 'denominator': 3})
        self.assertEqual(walk['historical_uncovered'], ['Gap'])
        self.assertEqual(walk['historical_temporarily_unavailable'], ['Outage'])
        self.assertEqual(walk['planned_but_untested'], ['No probe'])
        self.assertIsNone(result['transportation']['modes']['transit']['historical_online_validated_response'])
        self.assertIsNone(result['events']['hosted_candidate_results'])
