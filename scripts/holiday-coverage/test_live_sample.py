from datetime import date
import unittest
from sample_live_agenda import selection,matches,usable_event,evidence_metrics

class LiveSampleTests(unittest.TestCase):
    def test_selection_is_repeatable_in_one_week_and_spans_all_regions(self):
        first=selection(date(2026,12,14))
        later=selection(date(2026,12,15))
        self.assertEqual(first,later)
        self.assertEqual({x[-1] for x in first[3]},{"Africa","Americas","Asia","Europe","Oceania"})
        self.assertIn("Accra",{x[0] for x in first[3]})
        self.assertEqual(selection(date(2027,12,15))[4],[])

    def test_multiday_dates_and_event_holiday_sets_are_separate(self):
        payload={"events":[{"title":"Example Market","start":"2026-11-20","end":"2027-01-06"}],
                 "holidays":[{"day":"2026-12-24","name":"Christmas Eve"}]}
        self.assertTrue(matches(("City","event","2026-12-20","Example Market",""),payload))
        self.assertFalse(matches(("City","event","2026-12-24","Christmas Eve",""),payload))
        self.assertFalse(matches(("City","holiday","2026-12-20","Example Market",""),payload))


    def test_sparse_event_is_not_counted_on_unlisted_date(self):
        payload={"holidays":[], "events":[{"title":"Example Market","start":"2026-12-17",
                 "end":"2026-12-20","listedDates":["2026-12-17","2026-12-20"]}]}
        self.assertFalse(matches(("City","event","2026-12-18","Example Market",""),payload))
        self.assertTrue(matches(("City","event","2026-12-20","Example Market",""),payload))

    def test_usable_events_and_known_positives_have_separate_denominators(self):
        day=date(2027,1,9)
        event={"id":"id","title":"Exhibition","source":"Council","start":"2027-01-08",
               "end":"2027-01-10","venue":"Library","url":"https://example.org/event"}
        self.assertTrue(usable_event(event,day,day))
        self.assertFalse(usable_event({**event,"venue":""},day,day))
        self.assertFalse(usable_event({**event,"listedDates":["2027-01-08"]},day,day))
        self.assertFalse(usable_event({**event,"url":"javascript:evil"},day,day))
        metrics=evidence_metrics([
          {"availability":"partial","usable_event_rows":1,"stale":True,
           "verified_examples":[{"kind":"event","result":"not_returned_partial"}]},
          {"availability":"unavailable"},
        ],[("City","event","2027-01-09","Exhibition","https://example.org/event"),
           ("Other","event","2027-01-09","Market","https://example.org/market")])
        self.assertEqual(metrics["live_response"],{"returned_usable_payload":1,"attempted":2,"partial":1,"includes_stale_data":1})
        self.assertEqual(metrics["event_coverage"]["cities_with_structurally_valid_listings"],1)
        self.assertEqual(metrics["official_positive_check"]["event"],{"applicable":2,"assessed":1,"matched":0})
