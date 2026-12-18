"""Measure a local, immutable Valhalla graph against public fixed itineraries."""
import argparse
import gzip
from importlib.metadata import version
import json
import os
from pathlib import Path
import resource
import shutil
import statistics
import sys
from time import perf_counter

from server import local_engine_config, pilot_day_evidence, route


class ByteCounter:
    def __init__(self):
        self.size = 0

    def write(self, chunk):
        self.size += len(chunk)
        return len(chunk)


def gzip_bytes(archive):
    """Stream a deterministic estimate; do not allocate another archive on disk."""
    count = ByteCounter()
    with archive.open('rb') as source, gzip.GzipFile(filename='', fileobj=count, mode='wb',
                                                   compresslevel=1, mtime=0) as output:
        shutil.copyfileobj(source, output, length=1024**2)
    return count.size


def profile(config_path, fixtures, cache_mib, rounds):
    if not isinstance(fixtures, list) or not 1 <= len(fixtures) <= 12:
        raise ValueError('Use a bounded list of 1–12 public itinerary fixtures')
    if type(rounds) is not int or not 1 <= rounds <= 5:
        raise ValueError('Measure only 1–5 fixed rounds')
    from valhalla import Actor
    from timezonefinder import TimezoneFinder

    settings = local_engine_config(str(config_path), cache_mib)
    archive = Path(settings['mjolnir']['tile_extract'])
    start = perf_counter()
    actor, timezone = Actor(settings), TimezoneFinder()
    actor_ms = round(1000 * (perf_counter() - start), 2)
    timings = []
    evidence = None
    for _ in range(rounds):
        start = perf_counter()
        observed = pilot_day_evidence(fixtures, lambda body: route(body, actor, timezone.timezone_at))
        timings.append(round(1000 * (perf_counter() - start), 2))
        if evidence is not None and observed != evidence:
            raise ValueError('Repeated native itinerary evidence did not match')
        evidence = observed
    # Linux runner only: ru_maxrss is KiB here, not bytes. Read before gzip.
    peak_rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return {'scope': 'local native actor; no network traffic or hosted claims',
            'valhalla': version('pyvalhalla'), 'cacheMiB': cache_mib,
            'archiveBytes': archive.stat().st_size, 'gzipLevel1Bytes': gzip_bytes(archive),
            'actorAndTimezoneMs': actor_ms, 'firstRouteMatrixMs': timings[0],
            'warmRouteMatrixMs': round(statistics.median(timings[1:]), 2) if rounds > 1 else None,
            'matrixRounds': rounds, 'processPeakRssKiB': peak_rss,
            'completeModeItinerariesPerRound': len(evidence), 'routes': evidence}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('config', type=Path)
    parser.add_argument('fixtures', type=Path)
    parser.add_argument('--cache-mib', type=int, default=32)
    parser.add_argument('--rounds', type=int, default=3)
    args = parser.parse_args()
    # The native extension emits diagnostics to fd 1; keep stdout machine-readable.
    sys.stdout.flush()
    saved_stdout = os.dup(1)
    try:
        os.dup2(2, 1)
        report = profile(args.config, json.loads(args.fixtures.read_text()), args.cache_mib, args.rounds)
    finally:
        os.dup2(saved_stdout, 1)
        os.close(saved_stdout)
    print(json.dumps(report, indent=2))
