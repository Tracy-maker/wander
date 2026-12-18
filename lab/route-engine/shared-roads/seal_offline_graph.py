"""Package a hash-locked offline graph in a bounded, standalone Preview context."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory

from server import verify_tile_extract

ARCHIVE_CAP = 384 * 1024**2
CONTEXT_BUDGET = 90_000_000  # Project headroom below Hobby CLI upload cap.
ROOT = Path(__file__).resolve().parent


def digest(file):
    with file.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def expand(input_dir, out):
    lock = json.loads((input_dir/'graph-lock.json').read_text())
    packed = input_dir/'tiles.tar.gz'
    if not 0 < packed.stat().st_size < CONTEXT_BUDGET or digest(packed) != lock['gzipSha256']:
        raise ValueError('Compressed road archive does not match its reviewed lock')
    if type(lock['archiveBytes']) is not int or not 0 < lock['archiveBytes'] <= ARCHIVE_CAP:
        raise ValueError('Invalid expanded road archive size')
    with TemporaryDirectory(dir=out.parent) as temporary:
        build = Path(temporary)/'graph'
        build.mkdir()
        archive = build/'tiles.tar'
        with gzip.open(packed,'rb') as source, archive.open('xb') as target:
            remaining = lock['archiveBytes']
            while chunk := source.read(min(remaining+1, 1024**2)):
                remaining -= len(chunk)
                if remaining < 0:
                    raise ValueError('Road archive expands beyond its reviewed size')
                target.write(chunk)
        if remaining or digest(archive) != lock['archiveSha256']:
            raise ValueError('Expanded road archive does not match its reviewed lock')
        verify_tile_extract(archive)
        for filename in ('pilot.json','valhalla.json'):
            file = input_dir/filename
            if digest(file) != lock[filename]:
                raise ValueError('Graph metadata changed after packaging')
            shutil.copyfile(file,build/filename)
        if out.exists():
            raise ValueError('Do not replace a previously verified graph')
        build.rename(out)


def package(graph, pilot, out):
    archive = graph/'tiles.tar'
    manifest = json.loads((graph/'snapshot.json').read_text())
    if out.exists() or not 0 < archive.stat().st_size <= ARCHIVE_CAP:
        raise ValueError('Use a fresh destination and an archive within policy')
    if manifest['artifact']['bytes'] != archive.stat().st_size or manifest['artifact']['sha256'] != digest(archive):
        raise ValueError('Archive does not match its offline build manifest')
    verify_tile_extract(archive)
    config = json.loads((graph/'valhalla.json').read_text())['mjolnir']
    if config.get('tile_extract') != 'tiles.tar' or any(config.get(k) for k in ('tile_dir','tile_url','traffic_tile_url')):
        raise ValueError('Require the reviewed local single-archive configuration')
    with TemporaryDirectory(dir=out.parent) as temporary:
        context = Path(temporary)/'context'
        context.mkdir()
        packed = context/'tiles.tar.gz'
        with packed.open('xb') as target, archive.open('rb') as source:
            with gzip.GzipFile(filename='',mode='wb',fileobj=target,mtime=0,compresslevel=6) as compressed:
                shutil.copyfileobj(source,compressed)
        for src, name in ((pilot,'pilot.json'),(graph/'valhalla.json','valhalla.json'),
                          (graph/'snapshot.json','snapshot.json')):
            shutil.copyfile(src,context/name)
        (context/'graph-lock.json').write_text(json.dumps(dict(archiveBytes=archive.stat().st_size,
            archiveSha256=manifest['artifact']['sha256'],gzipSha256=digest(packed),
            **{name:digest(context/name) for name in ('pilot.json','valhalla.json')}),sort_keys=True)+'\n')
        for name in ('seal_offline_graph.py','server.py','requirements.txt','vercel.json'):
            shutil.copyfile(ROOT/name,context/name)
        docker = (ROOT/'Dockerfile.vercel').read_text()
        start = docker.index('COPY build_snapshot.py')
        end = docker.index('\nFROM ',start)
        docker = docker[:start]+'''COPY seal_offline_graph.py server.py pilot.json valhalla.json graph-lock.json tiles.tar.gz .\nRUN /opt/router/bin/python seal_offline_graph.py expand . /graph\n'''+docker[end:]
        (context/'Dockerfile.vercel').write_text(docker)
        size = sum(p.stat().st_size for p in context.iterdir())
        if size >= CONTEXT_BUDGET:
            raise ValueError('Compressed Preview context exceeds the local upload safety budget')
        context.rename(out)
        return size


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='action',required=True)
    pack = sub.add_parser('package')
    pack.add_argument('graph',type=Path); pack.add_argument('pilot',type=Path); pack.add_argument('destination',type=Path)
    extract = sub.add_parser('expand')
    extract.add_argument('source',type=Path); extract.add_argument('destination',type=Path)
    args = parser.parse_args()
    if args.action == 'package':
        print(json.dumps({'contextBytes':package(args.graph,args.pilot,args.destination)}))
    else:
        expand(args.source,args.destination)
