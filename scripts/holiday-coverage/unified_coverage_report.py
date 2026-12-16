#!/usr/bin/env python3
"""Combine existing scope and probe evidence without reusing a denominator or sending traffic."""
import argparse
from collections import Counter
from datetime import date, datetime
from zoneinfo import ZoneInfo
import json
from pathlib import Path


def ratio(numerator, denominator):
    return {'numerator': numerator, 'denominator': denominator}


def reports(holidays, events, historical_routes=None, historical_local=None, observed=None, events_snapshot=None, as_of=None):
    if holidays.get('schema') != 1 or any(row['eligible'] != 249 for row in holidays['stats']):
        raise ValueError('Expected curated 249-country/territory holiday sample')
    if events.get('mode') != 'offline-source-routing-inventory':
        raise ValueError('Expected the existing Events source inventory')
    inventory = events['rows']
    without = [row['city'] for row in inventory if row['tier'] != 'additional-source-planned']
    with_additional = len(inventory) - len(without)
    if with_additional != events['totals']['additionalSourcePlanned']:
        raise ValueError('Events sample denominator mismatch')
    staged = None
    if events_snapshot:
        start, expiry = (date.fromisoformat(events_snapshot[key]) for key in ('checkedOn', 'expiresOn'))
        seen = as_of or datetime.now(ZoneInfo(events_snapshot['zone'])).date()
        active = start <= seen <= expiry
        rows = events_snapshot['events']
        visible = [row for row in rows if active and date.fromisoformat(row['date']) >= seen]
        staged = {'source': events_snapshot['source'], 'reviewed': str(start), 'expires': str(expiry),
                  'as_of_local_date': str(seen), 'state': 'active' if active else 'outside_snapshot_window',
                  'retained_event_records': len(rows), 'active_event_records': len(visible),
                  'active_cities': sorted({row['city'] for row in visible})}
    route_counts = {}
    for mode in ('walk', 'car', 'transit'):
        rows = (historical_routes or {}).get('cities', [])
        cases = [(row['city'], row['modes'][mode]) for row in rows if mode in row['modes']]
        attempted = [(city, result) for city, result in cases if isinstance(result.get('http'), int)]
        tested = [(row['name'], row['status']) for row in (historical_local or {}).get('evidence', [])
                  if row['request']['mode'] == mode]
        statuses = Counter(result['status'] for _, result in attempted)
        route_counts[mode] = {
            'configured_within_historical_sample': ratio(sum(bool(result['manifestMatches']) for _, result in attempted), len(attempted)) if attempted else None,
            'historical_online_validated_response': ratio(statuses['ok'], len(attempted)) if attempted else None,
            'historical_uncovered': [city for city, result in attempted if result['status'] == 'not_covered'],
            'historical_temporarily_unavailable': [city for city, result in attempted if result['status'] == 'unavailable'],
            'historical_other_outcomes': {status: count for status, count in statuses.items() if status not in ('ok', 'not_covered', 'unavailable')},
            'planned_but_untested': [city for city, result in cases if not isinstance(result.get('http'), int)],
            'earlier_loopback_graph_results': dict(Counter(status for _, status in tested)),
            'earlier_loopback_graph_scope': sorted({name for name, _ in tested}),
            'deployment_of_this_candidate_verified': False,
            'independent_accuracy_or_network_completeness_rate': None,
        }
    return {
        'schema': 1, 'method': 'Read-only join. A source, country-year, city and route request are different units. No aggregate worldwide percentage.',
        'holiday': {
            'country_year_denominator': 249,
            'theoretical_rule_geography': 'ruleSourceCountryProfiles and regionalRuleCount reflect the pinned rules for each year, not calendar completeness.',
            'definition': 'At least one displayable row at the sampled scope. Official/legacy records never reclassified as complete national calendars.',
            'local_candidate_rows': holidays['stats'],
            'hosted_candidate_results': None,
            'independent_accuracy_or_calendar_completeness_rate': None,
        },
        'events': {
            'window': events['window'],
            'source_theory': None,
            'candidate_additional_source_plans': ratio(with_additional, len(inventory)),
            'cities_without_additional_plans': without,
            'cities_with_no_source_plan': [row['city'] for row in inventory if row['tier'] == 'no-source-planned'],
            'link_only_gap_candidates': events['totals']['linkOnlyGapCandidates'],
            'staged_open_events_outside_fixed_cohort': staged,
            'hosted_candidate_results': None,
            'independent_accuracy_or_calendar_completeness_rate': None,
            'definition': 'Additional planner source is neither a live call nor verified event inventory. Null means not measured, not zero.',
        },
        'transportation': {
            'theoretical_osm_or_gtfs_usable_coverage_rate': None,
            'latest_deployment_and_config_observations': observed,
            'historical_online_run': {key: historical_routes[key] for key in ('baselineCommit','checkedAt','sampleType','travelDateLocal')} if historical_routes else None,
            'modes': route_counts,
            'definition': 'Validated response is not independent route accuracy. Unlisted places/dates and the current candidate online are untested, not uncovered.',
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('holidays','events','historical-routes','historical-local','observed','output'):
        parser.add_argument('--'+name, type=Path, required=name in ('holidays','events','output'))
    parser.add_argument('--events-snapshot', type=Path)
    parser.add_argument('--as-of', type=date.fromisoformat)
    args = parser.parse_args()
    def data(path):
        return json.loads(path.read_text(encoding='utf-8')) if path else None
    result = reports(data(args.holidays), data(args.events), data(args.historical_routes),
                     data(args.historical_local), data(args.observed), data(args.events_snapshot), args.as_of)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')


if __name__ == '__main__':
    main()
