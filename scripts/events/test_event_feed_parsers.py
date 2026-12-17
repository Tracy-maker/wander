import unittest

from event_feed_parsers import MAX_BYTES, parse_ical_events, parse_xml_events

NS = "{https://city.test/calendar}"
XML_FIELDS = {"id": ("guid",), "title": ("title",), "start": (NS + "start",), "end": (NS + "end",),
              "venue": (NS + "venue",), "url": ("link",), "status": (NS + "status",),
              "latitude": (NS + "place", "@lat"), "longitude": (NS + "place", "@lon")}


def rss(start="2026-12-19T10:00:00+11:00", end="2026-12-19T11:00:00+11:00", status="EventCancelled"):
    return f'''<rss xmlns:c="https://city.test/calendar"><channel><item>
        <title>Market</title><guid>m-123</guid><pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate>
        <link>https://city.test/market</link><c:start>{start}</c:start><c:end>{end}</c:end>
        <c:venue>Library</c:venue><c:status>{status}</c:status><c:place lat="-37.8" lon="144.9"/>
      </item></channel></rss>'''.encode()


CAL_FIELDS = {"id": "UID", "title": "SUMMARY", "start": "DTSTART", "end": "DTEND",
              "venue": "LOCATION", "url": "URL", "status": "STATUS"}


def cal(start="DTSTART;TZID=America/New_York:20261219T100000", end="DTEND;TZID=America/New_York:20261219T120000", extra=""):
    return (f"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-1\r\nSUMMARY:Holiday \\, Market\r\n"
            f"  in New York\r\nLOCATION:Public library\r\nURL:https://city.test/library\r\n{start}\r\n{end}\r\n{extra}\r\n"
            "END:VEVENT\r\nEND:VCALENDAR\r\n").encode()


class FeedParserTests(unittest.TestCase):
    def test_xml_explicit_mapping_preserves_cancelled_and_fixed_offset(self):
        row, = parse_xml_events(rss(), record_path=("channel", "item"), fields=XML_FIELDS)
        self.assertEqual(row["start"], "2026-12-19T10:00:00+11:00")
        self.assertEqual(row["status"], "cancelled")
        self.assertEqual(row["cost"], "unknown")
        self.assertEqual((row["latitude"], row["longitude"]), (-37.8, 144.9))
        self.assertEqual(row["venue"], "Library")

    def test_rss_never_uses_publication_date_as_implicit_activity_date(self):
        raw = rss(start="")
        with self.assertRaisesRegex(ValueError, "Missing mapped"):
            parse_xml_events(raw, record_path=("channel", "item"), fields=XML_FIELDS)
        rfc, = parse_xml_events(rss(start="Sat, 19 Dec 2026 10:00:00 +1100", status="feed-specific-value"),
                                record_path=("channel", "item"), fields=XML_FIELDS)
        self.assertEqual(rfc["status"], "unknown")
        self.assertEqual(rfc["start"], "2026-12-19T10:00:00+11:00")

    def test_xml_invalid_or_unknown_utc_offsets_and_bad_coordinates_fail(self):
        for start in ("2026-12-19T10:00:00", "2026-12-19T10:00:00-00:00", "2026-12-19T10:00:00+13:61",
                      "2026-12-19T10:00:00+19:30", "Sat, 19 Dec 2026 10:00:00 -0000"):
            with self.subTest(start=start), self.assertRaises(ValueError):
                parse_xml_events(rss(start=start), record_path=("channel", "item"), fields=XML_FIELDS)
        with self.assertRaisesRegex(ValueError, "coordinates"):
            parse_xml_events(rss().replace(b'-37.8', b'NaN'), record_path=("channel", "item"), fields=XML_FIELDS)

    def test_xml_doctype_entities_depth_and_size_rejected(self):
        for raw in (b"<!DOCTYPE rss [<!ENTITY foo SYSTEM 'file:///never-read'>]>" + rss(),
                    b"<a>" * 26 + b"</a>" * 26, b"x" * (MAX_BYTES + 1)):
            with self.subTest(length=len(raw)), self.assertRaises(ValueError):
                parse_xml_events(raw, record_path=("channel", "item"), fields=XML_FIELDS)

    def test_ics_folded_text_explicit_tz_and_unknown_cost(self):
        row, = parse_ical_events(cal(extra="STATUS:TENTATIVE"), fields=CAL_FIELDS)
        self.assertEqual(row["start"], "2026-12-19T10:00:00-05:00")
        self.assertEqual(row["title"], "Holiday , Market in New York")
        self.assertEqual(row["status"], "tentative")
        self.assertEqual(row["cost"], "unknown")
        date_row, = parse_ical_events(cal(start="DTSTART;VALUE=DATE:20261219", end="DTEND;VALUE=DATE:20261220",
                                          extra="STATUS:CANCELLED"), fields=CAL_FIELDS)
        self.assertEqual(date_row["start"], "2026-12-19")
        self.assertTrue(date_row["end_exclusive"])
        self.assertEqual(date_row["status"], "cancelled")

    def test_ics_standard_geo_is_explicitly_mapped(self):
        row, = parse_ical_events(cal(extra="GEO:40.7;-74"), fields={**CAL_FIELDS, "latitude": "GEO", "longitude": "GEO"})
        self.assertEqual((row["latitude"], row["longitude"]), (40.7, -74))

    def test_ics_ignores_recurrence_and_private_without_expansion(self):
        for line in ("RRULE:FREQ=DAILY", "CLASS:PRIVATE", "RECURRENCE-ID:20261219T100000Z"):
            self.assertEqual(parse_ical_events(cal(extra=line), fields=CAL_FIELDS), [])

    def test_ics_does_not_guess_local_time_or_day_light_transition(self):
        for start in ("DTSTART:20261219T100000", "DTSTART;TZID=America/New_York:20261219T100000Z",
                      "DTSTART;TZID=America/New_York:20261101T013000",
                      "DTSTART;TZID=America/New_York:20260308T023000",
                      "DTSTART;TZID=Unknown/City:20261219T100000"):
            with self.subTest(start=start), self.assertRaises(ValueError):
                parse_ical_events(cal(start=start), fields=CAL_FIELDS)

    def test_ics_rejects_duplicate_and_oversized_fields(self):
        for raw in (cal(extra="SUMMARY:Duplicate"), cal(extra="DESCRIPTION:" + "a" * 9000)):
            with self.assertRaises(ValueError):
                parse_ical_events(raw, fields=CAL_FIELDS)


if __name__ == "__main__":
    unittest.main()
