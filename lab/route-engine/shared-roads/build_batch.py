"""Stage reviewed Valhalla packs locally under one explicit input budget."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import sys
import subprocess
from tempfile import TemporaryDirectory

from materialize_pack import ROOT, FILES, select_pack
from stage_preview_graph import MAX_ARCHIVE_BYTES


def preflight(catalog, lock, ids, budget):
    if not 1 <= len(ids) <= 16 or len(set(ids)) != len(ids) or budget <= 0:
        raise ValueError('Choose 1–16 distinct reviewed packs and a positive budget')
    plans = []
    for key in ids:
        config = select_pack(catalog, lock, key)
        sizes = [row.get('sourceBytes') for row in config['sources']]
        if any(type(size) is not int or size <= 0 for size in sizes):
            raise ValueError('Batch requires exact locked source sizes')
        plans.append((config, sum(sizes)))
    if sum(size for _, size in plans) > budget:
        raise ValueError('Combined locked input exceeds the batch limit')
    return plans


def run(plans, output, local_sources=None, builder=None):
    if not output.is_dir():
        raise ValueError('Create the local output directory before running the batch')
    digest = sha256()
    for file in FILES:
        digest.update(file.encode() + b'\0' + (ROOT/file).read_bytes() + b'\0')
    results = []
    for config, size in plans:
        data = json.dumps(config, sort_keys=True, separators=(',', ':')).encode()
        key = config['packId'] + '-' + sha256(digest.digest() + data).hexdigest()[:20]
        target = output / key
        if target.exists():
            # Never silently regenerate or overwrite a previously staged build.
            results.append(dict(pack=config['packId'], sourceBytes=size, status='already_staged_not_rechecked', path=key))
            continue
        try:
            with TemporaryDirectory(dir=output, prefix='.road-batch-') as work:
                staged = Path(work)/'graph'
                if builder is not None:
                    builder(config, staged, local_sources)
                else:
                    plan_file = Path(work)/'pack.json'
                    plan_file.write_bytes(data)
                    cmd = [sys.executable, '-B', str(ROOT/'stage_preview_graph.py'), str(plan_file), str(staged)]
                    if local_sources is not None:
                        cmd.extend(['--local-sources', str(local_sources.resolve())])
                    subprocess.run(cmd, check=True, stdout=sys.stderr, timeout=900)
                staged.rename(target)
            result = dict(status='built_offline', path=key)
        except (OSError, ValueError) as e:
            result = dict(status='failed', detail=str(e))
        except Exception as e:
            result = dict(status='failed', detail=type(e).__name__)
        results.append(dict(pack=config['packId'], sourceBytes=size, **result))
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('packs', nargs='+')
    parser.add_argument('--max-input-bytes', type=int, required=True)
    parser.add_argument('--build-into', type=Path, help='Without this, perform dry-run only')
    parser.add_argument('--local-sources', type=Path)
    args = parser.parse_args()
    plans = preflight(json.loads((ROOT/'pack-catalog.json').read_text()),
                      json.loads((ROOT/'pilot-sources.json').read_text()),
                      args.packs, args.max_input_bytes)
    results = (run(plans, args.build_into.resolve(), args.local_sources) if args.build_into else
               [dict(pack=p['packId'], sourceBytes=n, status='planned') for p, n in plans])
    print(json.dumps(dict(inputBudgetBytes=args.max_input_bytes,
                          archiveCapPerPackBytes=MAX_ARCHIVE_BYTES,
                          onlineCoverageProven=False, packs=results), indent=2))
    return int(any(item['status']=='failed' for item in results))


if __name__ == '__main__':
    raise SystemExit(main())
