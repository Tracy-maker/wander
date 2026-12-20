"""Bounded local OSM crop and build. Outputs are not deployed automatically."""
import argparse
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from build_snapshot import digest
from plan_extract import bounds, contains, plan, MAX_PARENT_EXTRACT_BYTES
from stage_preview_graph import MAX_SOURCE_BYTES, MAX_ARCHIVE_BYTES


def build(output, sources, threads, *, tile_extract):
    command = [sys.executable, '-B', str(Path(__file__).with_name('build_snapshot.py')),
               str(output), *map(str, sources), '--threads', str(threads)]
    if tile_extract:
        command.append('--tile-extract')
    subprocess.run(command, check=True, stdout=sys.stderr, timeout=900)
    return json.loads((output/'snapshot.json').read_text())


def split(core):
    s, n, w, e = core
    if n-s >= (e-w)*math.cos(math.radians((s+n)/2)):
        m = (s+n)/2
        return (s,m,w,e),(m,n,w,e)
    m = (w+e)/2
    return (s,n,w,m),(s,n,m,e)


def stage(parent, expected_sha, coverage, core, output, *, osmium, input_cap, halo, depth, corridors=()):
    size = parent.stat().st_size
    core, coverage = bounds(core), bounds(coverage)
    if not (0 < size <= MAX_PARENT_EXTRACT_BYTES and 0 < input_cap <= MAX_SOURCE_BYTES):
        raise ValueError("Parent or per-clip source budget exceeded")
    if not contains(coverage, core) or digest(parent) != expected_sha:
        raise ValueError("Parent coverage or content lock mismatch")
    if output.exists() or not 0 <= depth <= 5 or len(corridors) > 8:
        raise ValueError("Use a new output directory and a bounded batch")
    corridors = [bounds(box) for box in corridors]
    if any(not contains(coverage, box) for box in corridors):
        raise ValueError("Every corridor must fit the declared parent envelope")
    if shutil.disk_usage(output.parent).free < max(1024**3, 2*size):
        raise ValueError("Insufficient free disk for offline scratch space")

    rows = []
    output_bytes = 0
    def process(box, key, remaining):
        nonlocal output_bytes
        if shutil.disk_usage(work).free < 768*1024**2:
            raise ValueError('Not enough remaining scratch disk for another clip')
        wanted = plan(box, coverage, halo, size)['requestedDataHalo']
        a,b,c,d = wanted
        s,n,w,e = coverage
        crop = (max(s,a),min(n,b),max(w,c),min(e,d))
        s,n,w,e = crop
        with TemporaryDirectory(dir=work, prefix='.clip-') as td:
            pbf = Path(td)/'clip.osm.pbf'
            subprocess.run([osmium,'extract','-s','smart','-S','types=multipolygon,restriction',
                            '-b',f'{w},{s},{e},{n}','-o',pbf,parent],
                           check=True,timeout=180,stdout=subprocess.DEVNULL)
            source_bytes = pbf.stat().st_size
            if source_bytes <= input_cap:
                artifact = build(work/key,[pbf],2,tile_extract=True)
                archive = artifact['artifact']['bytes']
                if archive <= MAX_ARCHIVE_BYTES:
                    output_bytes += archive
                    if output_bytes > 2*1024**3:
                        raise ValueError('Combined offline artifact budget exceeded')
                    rows.append(dict(id=key,core=box,crop=crop,haloClipped=crop != wanted,
                                     clippedBytes=source_bytes,archiveBytes=archive,
                                     archiveSha256=artifact['artifact']['sha256'],
                                     tileCount=artifact['tileCount']))
                    return
                shutil.rmtree(work/key)
        if not remaining:
            raise ValueError(f'{key} exceeds the offline pack budget; no output published')
        for ordinal, child in enumerate(split(box)):
            process(child,f'{key}-{ordinal}',remaining-1)

    with TemporaryDirectory(dir=output.parent, prefix='.road-partition-') as td:
        work = Path(td)/'batch'
        work.mkdir()
        process(core,'region',depth)
        for ordinal, box in enumerate(corridors):
            # A corridor must fit as one graph. Never split/stitch a route at a boundary.
            process(box,f'corridor-{ordinal}',0)
        result = dict(schema=1,parentBytes=size,parentSha256=expected_sha,processed=rows,onlineCoverageProven=False,
                      crossPackConnectivity='unverified; route probes must pass on a single graph')
        (work/'manifest.json').write_text(json.dumps(result,indent=2)+'\n')
        work.rename(output)
    return result


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('parent',type=Path)
    cli.add_argument('output',type=Path)
    cli.add_argument('--sha256',required=True)
    cli.add_argument('--source',nargs=4,type=float,required=True)
    cli.add_argument('--core',nargs=4,type=float,required=True)
    cli.add_argument('--corridor',nargs=4,type=float,action='append',default=[])
    cli.add_argument('--osmium',default='osmium')
    cli.add_argument('--max-clip-bytes',type=int,default=MAX_SOURCE_BYTES)
    cli.add_argument('--halo-km',type=float,default=15)
    cli.add_argument('--max-depth',type=int,default=2)
    args=cli.parse_args()
    print(json.dumps(stage(args.parent,args.sha256,args.source,args.core,args.output,
                           osmium=args.osmium,input_cap=args.max_clip_bytes,halo=args.halo_km,
                           depth=args.max_depth,corridors=args.corridor),indent=2))


if __name__ == '__main__':
    main()
