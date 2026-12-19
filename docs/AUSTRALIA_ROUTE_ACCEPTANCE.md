# WW-013 / WW-052: first national acceptance region

The [execution evidence](data-audits/2026-12-17-australia-route-acceptance.json)
separates a national sample of 26 reference pairs (all eight capitals, named
non-capitals and suburbs, date/seed-rotated small and remote locations, and five
intercity/interstate drive probes) from results actually executed in isolation.
These are not representative national or hosted coverage/accuracy percentages.

* One copy of Valhalla plus versioned OSM input processed WA, NT and Tasmania.
  Of 26 issued street queries, **10/11 walks and 14/15 drives** returned valid
  mode, time, and network geometry, including the **228.184 km** Kununurra to
  Timber Creek cross-border road and Hobart to Launceston. Coober Pedy, SA was
  inside the coarse local manifest box but outside the loaded graph; it correctly
  returned no verified path for both modes. A configured envelope is not a route.
* Five official public transport inputs from four jurisdictions passed download,
  verification and dated input staging. Three separate dated actual trip probes
  returned official scheduled shape/time, not realtime; two NT towns shared
  the same OTP process. Neither confirms nationwide or operator-wide service.
* My Plan and What If use the same gateway and walking evidence cache. Pip
  draft review reuses My Plan's map and route checker, on explicit action and
  for confirmed points. Automatic feasibility scoring in draft generation and
  structured accommodation origin/return pins are not verified. Do not
  infer/map addresses from the accommodation text.

### Free hosting constraint

[Geofabrik's national](https://download.geofabrik.de/australia-oceania/australia/)
OSM compressed input was 983,340,436 bytes on 16 December UTC; the full build
was **not** run. The WA graph alone was 181,517,144 bytes (785,760 KiB build child
peak RSS). WA + NT + TAS occupied 250,886,960 bytes of uncompressed graph,
about 1.05 GB of observed peak build scratch, 1,043,816 KiB child peak RSS and
39.27 seconds on the test machine. The tested stock Python packaging adds
383,978,772 bytes of installed modules, including pip. Together that is over
630 MB before OS/base layers; even the Python function's documented 500 MB
limit is exceeded by this packaging. Vercel Hobby [documents](https://vercel.com/docs/functions/limitations)
a 2 GB runtime memory limit, 250 MB base bundle limit, 500 MB Python limit;
build memory is not equivalent to runtime memory. Do not use these measurements
to assert a finished country graph size or that every other platform fails.

A sustainable design is offline versioned country/continent tiles, signed or
digest-verified snapshots mounted on one reusable routing service, with an
atomic graph swap and no download on an end user's route request. Keep shared
OTP graphs independently scheduled, enforce official feed licences/dates,
and report unsupported transit without blocking roads. For a free online
pilot, test a verified quota-hard-stop managed provider or existing explicitly
authorized compute/disk with no overage. Never rely on a public routing demo
or upgrade a plan automatically. No such national hosted path was activated
here; regional Melbourne/Perth/Tokyo and the production route deployment
were not changed.

The reusable sample runner `scripts/global-coverage/australia_route_acceptance.py`
only probes a loopback gateway and caps each batch at 12. For actual Preview
acceptance, repeat the dated profile with approved no-overage access, compare
a sample against authoritative schedules and independent route evidence, and
check the end-to-end itinerary, simulation and lodging paths. Never report
these local results as new Preview service coverage.
