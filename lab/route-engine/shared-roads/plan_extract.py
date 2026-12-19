"""Calculate a reviewed extraction halo without expanding advertised coverage."""
import argparse
import json
import math

MAX_INPUT_BYTES = 167_772_160
MAX_PARENT_EXTRACT_BYTES = 1_000_000_000


def bounds(values):
    if not isinstance(values, (list, tuple)) or len(values) != 4:
        raise ValueError("Expected south, north, west, east")
    s, n, w, e = values
    if not all(type(v) in (int, float) and math.isfinite(v) for v in values):
        raise ValueError("Invalid bounds")
    if not -89 < s < n < 89 or not -180 <= w < e <= 180 or e-w > 180:
        raise ValueError("These bounds need a separately reviewed split or polar policy")
    return s, n, w, e


def contains(outer, inner):
    s, n, w, e = outer
    a, b, c, d = inner
    return s <= a < b <= n and w <= c < d <= e


def plan(core, source, halo_km, source_bytes):
    core, source = bounds(core), bounds(source)
    if type(halo_km) not in (int, float) or not 0 <= halo_km <= 60 or not math.isfinite(halo_km):
        raise ValueError("Invalid halo")
    if type(source_bytes) is not int or not 0 < source_bytes <= MAX_PARENT_EXTRACT_BYTES:
        raise ValueError("Parent extract exceeds the offline review limit")
    s, n, w, e = core
    # Use a conservative km-per-degree conversion and worst absolute latitude
    # across the expanded region. This is an envelope, not network coverage.
    pad = halo_km/110.5
    s1, n1 = s-pad, n+pad
    if max(abs(s1),abs(n1)) >= 89:
        raise ValueError("The halo reaches a polar area")
    lon_pad = pad/math.cos(math.radians(max(abs(s1),abs(n1))))
    requested = bounds((s1,n1,w-lon_pad,e+lon_pad))
    status = "core-and-halo-fit" if contains(source,requested) else "core-only" if contains(source,core) else "source-does-not-cover-core"
    return {"status":status,"advertisedCoreCandidate":core,"requestedDataHalo":requested,
            "sourceEnvelope":source,"sourceBytes":source_bytes,
            "requiresOfflineClipForBudget":source_bytes>MAX_INPUT_BYTES,
            "crossPackProof":"required; only genuine connectivity through one built graph can satisfy it"}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--core",nargs=4,type=float,required=True)
    p.add_argument("--source",nargs=4,type=float,required=True)
    p.add_argument("--halo-km",type=float,default=15)
    p.add_argument("--source-bytes",type=int,required=True)
    a=p.parse_args()
    print(json.dumps(plan(a.core,a.source,a.halo_km,a.source_bytes),indent=2))

if __name__=="__main__":
    main()
