# Public photographic assets
The Firebase Hosting asset site serves immutable, approved, public editorial photography. It does not store user records, map-provider photos, upload credentials or application code. New artwork must use a new versioned path; do not overwrite an existing URL. The expected SHA-256 and size are recorded in `FIREBASE_PUBLIC_ASSETS_SHA256.json`.

Production and preview load all approved decorative photography from Firebase. Cloud-only stills degrade to a neutral unavailable image without disrupting interactions if Hosting is unreachable. Keep the small, important same-origin assets: brand / manifest / favicon / social preview / maintenance, the approved Home cover, Pip, the Guide's interactive route overview and walker sprites, and map vectors. These are intentionally local safety fallbacks; they must not be silently replaced or discarded.

Browser regression never asks Firebase for photographic bytes during tests. Before running it, hydrate the exact deleted stills into the ignored test-only `.artwork-test-fixtures/` directory:

```sh
WW_ARTWORK_FIXTURE_ROOT=/path/to/approved-source-mirror node scripts/prepare-artwork-fixtures.mjs
# Or one bounded, hash-verified static download per missing pinned object:
WW_ARTWORK_FIXTURE_SOURCE=firebase node scripts/prepare-artwork-fixtures.mjs
```

The independent pre-test hydration is limited to three concurrent static reads and two attempts, verifies the expected SHA-256 and length, and fails closed on mismatch. Tests mock those exact bytes; no fixture is copied into the production build. Do not lower verification checks or introduce paid services to bypass a failed asset check.

To revert a broken visual migration, use the preserved previous app deployment/commit and immutable Firebase assets. Do not remove old cloud asset versions referenced by a deployed site.
