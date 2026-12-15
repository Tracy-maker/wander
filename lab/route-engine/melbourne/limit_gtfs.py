"""Filter trips to service dates and a metropolitan coverage window."""
import csv,io,zipfile,pathlib,datetime,sys
source,target=map(pathlib.Path,sys.argv[1:3])
dates=[datetime.date.fromisoformat(v) for v in sys.argv[3:]]
assert dates and len(dates)<=10
target.mkdir(exist_ok=True)
for f in source.glob('*-gtfs.zip'):
    with zipfile.ZipFile(f) as zin:
        def records(name):
            with zin.open(name) as fh:
                yield from csv.DictReader(io.TextIOWrapper(fh,encoding='utf-8-sig'))
        date_str={d.strftime('%Y%m%d'):d for d in dates}
        service=set()
        if 'calendar.txt' in zin.namelist():
            for r in records('calendar.txt'):
                for s,d in date_str.items():
                    if r['start_date']<=s<=r['end_date'] and r[d.strftime('%A').lower()]=='1':
                        service.add((r['service_id'],s))
        if 'calendar_dates.txt' in zin.namelist():
            for r in records('calendar_dates.txt'):
                if r['date'] not in date_str:continue
                pair=(r['service_id'],r['date'])
                if r['exception_type']=='1':service.add(pair)
                else:service.discard(pair)
        ids={s for s,_ in service}
        trips=[r for r in records('trips.txt') if r['service_id'] in ids]
        trip_ids={r['trip_id'] for r in trips}
        inner={r['stop_id'] for r in records('stops.txt') if r.get('stop_lat') and r.get('stop_lon')
               and -38.02<=float(r['stop_lat'])<=-37.70 and 144.79<=float(r['stop_lon'])<=145.14}
        local_trips={r['trip_id'] for r in records('stop_times.txt') if r['trip_id'] in trip_ids and r['stop_id'] in inner}
        trips=[r for r in trips if r['trip_id'] in local_trips]
        trip_ids=local_trips
        shapes={r.get('shape_id','') for r in trips}
        routes={r['route_id'] for r in trips}
        def has(r,key,allowed): return not r.get(key) or r[key] in allowed
        opts={'stop_times.txt':lambda r:r['trip_id'] in trip_ids,'shapes.txt':lambda r:r['shape_id'] in shapes,
              'routes.txt':lambda r:r['route_id'] in routes,
              'frequencies.txt':lambda r:r['trip_id'] in trip_ids,
              'transfers.txt':lambda r:all(has(r,k,allowed) for k,allowed in (('from_trip_id',trip_ids),('to_trip_id',trip_ids),('from_route_id',routes),('to_route_id',routes)))}
        # Retain route definitions for ancillary fare/replacement metadata.
        opts.pop('routes.txt')
        with zipfile.ZipFile(target/f.name,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as zout:
            zout.writestr('calendar_dates.txt','service_id,date,exception_type\n'+''.join(f'{s},{d},1\n' for s,d in sorted(service)))
            for name in zin.namelist():
                if name in ('calendar.txt','calendar_dates.txt'):continue
                if name not in opts and name!='trips.txt':
                    with zin.open(name) as src,zout.open(name,'w') as dst:
                        __import__('shutil').copyfileobj(src,dst)
                    continue
                with zin.open(name) as src,zout.open(name,'w') as dst:
                    reader=csv.DictReader(io.TextIOWrapper(src,encoding='utf-8-sig'))
                    writer=csv.DictWriter(io.TextIOWrapper(dst,encoding='utf-8',write_through=True,newline=''),reader.fieldnames)
                    writer.writeheader()
                    writer.writerows(trips if name=='trips.txt' else (r for r in reader if opts[name](r)))
        print(f.name,len(trips),len(service),flush=True)
