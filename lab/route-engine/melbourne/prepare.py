"""Stage the Transport Victoria metro feeds without extracting untrusted paths."""
import csv, io, pathlib, zipfile, sys
source, target = map(pathlib.Path, sys.argv[1:])
target.mkdir(exist_ok=True, parents=True)
with zipfile.ZipFile(source) as root:
    for branch, label in (('2','train'), ('3','tram'), ('4','bus')):
        member = f'{branch}/google_transit.zip'
        info=root.getinfo(member)
        if not 0 < info.file_size < 200_000_000:
            raise ValueError(f'Invalid feed size: {member}')
        data=root.read(member)
        with zipfile.ZipFile(io.BytesIO(data)) as feed:
            for required in ('agency.txt','routes.txt','stops.txt','trips.txt','stop_times.txt'):
                assert feed.getinfo(required).file_size > 10, required
            if not {'calendar.txt','calendar_dates.txt'}.intersection(feed.namelist()):
                raise ValueError('Missing service calendars')
            with feed.open('calendar_dates.txt') as cf:
                dates=[r['date'] for r in csv.DictReader(io.TextIOWrapper(cf, encoding='utf-8-sig'))]
        path=target/f'{label}-gtfs.zip'
        path.with_suffix('.tmp').write_bytes(data)
        path.with_suffix('.tmp').replace(path)
        print(label, f'{min(dates)}–{max(dates)}' if dates else 'no calendar exceptions')
