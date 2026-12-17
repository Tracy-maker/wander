"""Config-only onboarding and provenance guards. Fixture records are never product data."""
from copy import deepcopy
from datetime import date, datetime, timezone
import json
from pathlib import Path
import tempfile
import unittest

import refresh_municipal_candidate as review
from compile_source_registry import compile_module
from event_source_registry import REGISTRY, load_registry

STAMP = int(datetime(2026, 12, 16, 17, tzinfo=timezone.utc).timestamp())


def fixture():
    entry = deepcopy(load_registry()['nyc-parks'])
    entry.update(id='fixture-harbour', provider_id='fixture-harbour', display_name='Fixture Harbour', admin=['ZA-WC'])
    entry['network'].update(metadata_url='https://archive.example.test/catalogue', export_url='https://archive.example.test/feed.json',
                            snapshot='fixture-harbour.json', hosts=['archive.example.test'])
    entry['publication'] = dict(format='json-path',timestamp=['revision'],timestamp_format='epoch-seconds',
                                asserted_values=[dict(path=['authority'],equals='Fixture publisher')])
    entry['profile'] = dict(format='json', record_path=['results'], localities=['fixture harbour'],
                            metadata=dict(city='Fixture Harbour',country='ZA',zone='Africa/Johannesburg',
                                          publisher='Fixture publisher',dataset='https://archive.example.test/catalogue',
                                          licence='https://archive.example.test/reuse'),
                            categories=None, bounds=[-34.2,-33.7,18.3,18.8], url_host='archive.example.test',
                            url_path_prefix='/listings/', id_pattern=r'F-[0-9]+', fields={
                                'id':['id'],'title':['title'],'start':['times','start'],'end':['times','end'],
                                'venue':['venue'],'url':['url'],'latitude':['lat'],'longitude':['lon'],'status':['status']})
    return entry


def demo(status='confirmed', lon=18.48):
    return dict(id='F-1',title='Fixture show',times={'start':'2026-12-19T10:00:00+02:00','end':'2026-12-19T11:00:00+02:00'},
                venue='Fixture venue',url='https://archive.example.test/listings/1',lat=-33.95,lon=lon,status=status)


class SourceRegistryTests(unittest.TestCase):
    def setup_fixture(self, directory):
        location=Path(directory)/'registry.json'
        location.write_text(json.dumps({'version':1,'sources':[fixture()]}))
        return load_registry(location)

    def test_new_municipality_by_config_then_reviewed_snapshot_only(self):
        with tempfile.TemporaryDirectory() as d:
            sources=self.setup_fixture(d)
            assert 'fixture-harbour' not in review.SOURCES
            approved=Path(d)/'fixture-harbour.json'
            self.assertNotIn('snapshot0',compile_module(sources,Path(d)))
            metadata=lambda stamp: json.dumps({'authority':'Fixture publisher','revision':stamp}).encode()
            export=json.dumps({'results':[demo(),{**demo('cancelled'),'id':'F-2'},
                  {**demo(lon=29.1),'id':'F-3'},demo()]}).encode()
            old={'sourceUpdatedOn':'2026-12-15','events':[]}
            snapshot,report=review.build_candidate('fixture-harbour',metadata(STAMP),export,old,date(2026,12,17),registry=sources)
            self.assertEqual([row['id'] for row in snapshot['events']],['F-1'])
            self.assertEqual(snapshot['events'][0]['date'],'2026-12-19')
            self.assertEqual(report['status'],'manual-review-required')
            unchanged,report=review.build_candidate('fixture-harbour',metadata(STAMP),None,snapshot,date(2026,12,17),registry=sources)
            self.assertIsNone(unchanged)
            self.assertEqual(report['status'],'unchanged-source-date')
            refreshed,_=review.build_candidate('fixture-harbour',metadata(STAMP+60),export,snapshot,date(2026,12,17),registry=sources)
            self.assertNotEqual(refreshed['sourceVersion'], snapshot['sourceVersion'])
            approved.write_text(json.dumps(snapshot))
            self.assertIn('fixture-harbour.json',compile_module(sources,Path(d)))

    def test_ical_config_uses_same_bounded_output_and_preserves_exclusive_end(self):
        config=fixture()
        config["profile"].update(format="ical", fields=dict(id="UID",title="SUMMARY",start="DTSTART",end="DTEND",
          venue="LOCATION",url="URL",latitude="GEO",longitude="GEO",status="STATUS"))
        raw=("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:F-52\r\nSUMMARY:Fixture concert\r\n"
             "DTSTART;VALUE=DATE:20261219\r\nDTEND;VALUE=DATE:20261220\r\nLOCATION:Fixture hall\r\n"
             "GEO:-33.95;18.48\r\nURL:https://archive.example.test/listings/52\r\nSTATUS:CONFIRMED\r\n"
             "END:VEVENT\r\nEND:VCALENDAR\r\n").encode()
        snapshot=review.STAGER.stage(raw,date(2026,12,17),date(2026,12,16),config["profile"])
        self.assertEqual([r["date"] for r in snapshot["events"]],["2026-12-19"])
        self.assertNotIn("price",snapshot["events"][0])
        with self.assertRaisesRegex(ValueError,"No usable"):
            review.STAGER.stage(raw.replace(b"CONFIRMED",b"CANCELLED"),date(2026,12,17),date(2026,12,16),config["profile"])

    def test_registry_refuses_nonapproved_host_nonpreviewable_limits_and_path(self):
        for field,value in [('export_url','https://different.example.test/export'),
                            ('snapshot','../secret.json'),('metadata_url','http://archive.example.test/meta')]:
            item=fixture()
            item['network'][field]=value
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'registry.json'
                p.write_text(json.dumps({'version':1,'sources':[item]}))
                with self.assertRaises(ValueError):
                    load_registry(p)
        self.assertTrue(REGISTRY.is_file())
