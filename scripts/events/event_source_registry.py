"""Read review-approved event source declarations; never trust an end-user URL."""
import ipaddress
import json
import math
from pathlib import Path
import re
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / 'server/events/source-registry.json'
MAX_BYTES, MAX_ROWS, MAX_SOURCES = 8_000_000, 8_000, 24
SLUG = re.compile(r'[a-z][a-z0-9-]{1,47}')


def https_url(value, hosts=None):
    if not isinstance(value, str) or len(value) > 650 or any(ord(c) < 33 for c in value):
        raise ValueError('Invalid registered URL')
    endpoint = urlsplit(value)
    if (endpoint.scheme != 'https' or not endpoint.hostname or endpoint.username or endpoint.password
            or endpoint.port is not None or endpoint.fragment or endpoint.path.startswith('//')
            or (hosts is not None and endpoint.hostname not in hosts)):
        raise ValueError('Unapproved registered URL')
    try:
        ipaddress.ip_address(endpoint.hostname)
    except ValueError:
        if "." not in endpoint.hostname or endpoint.hostname.endswith((".local", ".localhost", ".internal")):
            raise ValueError("Registered publisher must be an approved public hostname")
    else:
        raise ValueError("Registered publisher must not be a literal IP address")
    return endpoint


def load_registry(path=REGISTRY):
    raw = json.loads(path.read_text(encoding='utf-8'))
    rows = raw.get('sources')
    if raw.get('version') != 1 or not isinstance(rows, list) or not 1 <= len(rows) <= MAX_SOURCES:
        raise ValueError('Invalid source registry envelope')
    results, ids, filenames = {}, set(), set()
    for row in rows:
        key, provider = row['id'], row['provider_id']
        if not isinstance(key, str) or not SLUG.fullmatch(key) or key in results:
            raise ValueError('Duplicate or invalid source id')
        if not isinstance(provider, str) or not SLUG.fullmatch(provider) or provider in ids:
            raise ValueError('Duplicate or invalid provider id')
        if row['policy'] not in ('additional', 'outage-only') or not isinstance(row['display_name'], str) or not row['display_name']:
            raise ValueError('Invalid publication policy')
        profile, endpoints, limit = row['profile'], row['network'], row['limits']
        meta = profile['metadata']
        country = meta['country']
        if not re.fullmatch(r'[A-Z]{2}', country) or not meta['city'] or not meta['publisher']:
            raise ValueError('Missing reviewed locality or publisher')
        ZoneInfo(meta['zone'])
        if not isinstance(row['admin'], list) or any(not re.fullmatch(country + r'-[A-Z0-9]{1,4}', admin) for admin in row['admin']):
            raise ValueError('Invalid administrative scope')
        https_url(meta['dataset'])
        https_url(meta['licence'])
        s, n, w, e = profile['bounds']
        if not all(type(x) in (int, float) and math.isfinite(x) for x in (s,n,w,e)) or not (-90 <= s < n <= 90 and -180 <= w < e <= 180):
            raise ValueError('Invalid geographic bounds')
        if profile['format'] not in ('jsonld','csv','mapped-csv','json','xml','rss','ical') or not profile['localities']:
            raise ValueError('Unreviewed input format')
        if row.get('matching','locality') not in ('locality','geographic'):
            raise ValueError('Unreviewed snapshot matching mode')
        if not 1 <= profile.get('days_valid',14) <= 30:
            raise ValueError('Unreasonable expiry')
        hosts = endpoints['hosts']
        if not isinstance(hosts,list) or not hosts or any(not re.fullmatch(r'[a-z0-9.-]+', h) or '.' not in h for h in hosts):
            raise ValueError('Missing reviewed publisher host')
        https_url(endpoints['metadata_url'], hosts)
        https_url(endpoints['export_url'], hosts)
        snapshot = endpoints['snapshot']
        if not re.fullmatch(r'[a-z0-9-]+\.json',snapshot) or snapshot in filenames:
            raise ValueError('Invalid registered snapshot filename')
        if (limit.get('no_key') is not True or limit.get('max_requests_per_review') != 2
                or limit.get('review_interval_hours') != 24
                or not 1 <= limit.get('max_rows',0) <= MAX_ROWS
                or not 1 <= limit.get('max_export_bytes',0) <= MAX_BYTES):
            raise ValueError('Unsupported update or resource budget')
        if row['publication']['format'] not in ('json-path','labeled-spanish-date'):
            raise ValueError('Unreviewed publication schema')
        ids.add(provider)
        filenames.add(snapshot)
        results[key] = row
    return results
