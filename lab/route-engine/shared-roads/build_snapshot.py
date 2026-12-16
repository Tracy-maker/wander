"""Build one read-only road graph from reviewed OSM inputs; no runtime downloads."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def build(out, inputs, threads):
    from valhalla import __version__ as version
    executable = Path(sys.executable).parent
    import valhalla
    tile_builder = Path(valhalla.__file__).parent/'bin'/'valhalla_build_tiles'
    if not inputs or any(not p.is_file() or not p.name.endswith('.osm.pbf') for p in inputs):
        raise ValueError('Supply checked OSM .osm.pbf files (city, country, continent or planet)')
    if len(set(inputs)) != len(inputs) or out.exists():
        raise ValueError('Use distinct files and a new build directory')
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent, prefix='.road-build-') as temp:
        base = Path(temp)/'snapshot'
        base.mkdir()
        tiles = base/'tiles'
        tiles.mkdir()
        config = json.loads(subprocess.check_output([
            executable/'valhalla_build_config','--mjolnir-tile-dir',str(tiles),
            '--mjolnir-concurrency',str(threads),
        ], text=True))
        config['mjolnir'].update(tile_extract='', traffic_extract='')
        conf = base/'valhalla.json'
        conf.write_text(json.dumps(config, indent=2)+'\n')
        subprocess.run([tile_builder,'-c',conf,*inputs], cwd=base, check=True)
        files = sorted(tiles.rglob('*.gph'))
        if not files:
            raise ValueError('No usable native road graph tiles were built')
        manifest = {'schema':1,'engine':'Valhalla','engineVersion':str(version),
                    'license':'ODbL-1.0','attribution':'© OpenStreetMap contributors',
                    'attributionUrl':'https://www.openstreetmap.org/copyright',
                    'sources':[{'file':p.name,'sha256':digest(p)} for p in inputs],
                    'tileCount':len(files),'tileBytes':sum(p.stat().st_size for p in files)}
        (base/'snapshot.json').write_text(json.dumps(manifest,indent=2)+'\n')
        config['mjolnir']['tile_dir'] = 'tiles'
        conf.write_text(json.dumps(config,indent=2)+'\n')
        base.rename(out)
    return manifest


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('out', type=Path)
    cli.add_argument('inputs', nargs='+', type=Path)
    cli.add_argument('--threads',default=2,choices=range(1,9),type=int)
    args = cli.parse_args()
    print(json.dumps(build(args.out.resolve(), [p.resolve() for p in args.inputs],args.threads)))
