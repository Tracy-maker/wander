import unittest

from unified_coverage_report import event_evidence, reports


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

    def test_events_success_nonempty_accuracy_and_known_missing_are_distinct(self):
        valid = dict(id="oslo", country="NO", date="2026-12-20", http=200, events=12)
        missing = dict(id="montevideo", country="UY", date="2026-12-20", http=200, events=0,
                       outcome="known_missing")
        unavailable = dict(id="quito", country="EC", date="2026-12-20", http=503, events=0)
        claim = dict(id="oslo", country="NO", date="2026-12-20", listing_id="1",
                     outcome="confirmed", authority_url="https://example.invalid/check")
        obs = dict(scope="synthetic test", checked_at_utc="2026-12-17T07:00:00Z",
                   rows=[valid, missing, unavailable])
        report = event_evidence(obs)
        self.assertEqual(report["observed_countries"], 3)
        self.assertEqual(report["countries_with_at_least_one_nonempty_sample"], 1)
        self.assertEqual(report["successful_http_queries"], {"numerator": 2, "denominator": 3})
        self.assertEqual(report["nonempty_successful_queries"], {"numerator": 1, "denominator": 2})
        self.assertIsNone(report["independent_listing_accuracy"])
        self.assertEqual(report["known_missing_queries"], [missing])
        self.assertEqual(event_evidence(dict(obs, listing_reviews=[claim]))["independent_listing_accuracy"],
                         {"numerator": 1, "denominator": 1})
        with self.assertRaises(ValueError):
            event_evidence(dict(obs, listing_reviews=[claim, claim]))
