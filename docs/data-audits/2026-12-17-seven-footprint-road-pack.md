# Seven-footprint bounded road pack and global evidence

2026-12-17. Existing isolated Preview architecture only. No external runtime road API, storage integration, production edits or billing changes.

## Capacity and transfer

- Retained the same Tokyo, Djibouti, Vaduz–Schaan and Malé input digests. Added dated ODbL Geofabrik data for [Fiji](https://download.geofabrik.de/australia-oceania/fiji.html), [Belize](https://download.geofabrik.de/central-america/belize.html) and [Suriname](https://download.geofabrik.de/south-america/suriname.html). Input replication timestamps for the three were 2026-12-16 21:21:18 UTC.
- Byte-for-byte comparison with dated downloads succeeded. Preflight now checks declared individual and aggregate byte budgets before downloading; the actual sizes and SHA-256 hashes must all match. A missing or changed source fails the new build rather than silently replacing a known-good deployment.
- One Valhalla 3.9.3 build: 158,741,264 compressed source bytes, 571 routing tiles, 177,745,920-byte runtime archive, 113,240 KiB local process peak RSS after startup probes, with a 32 MiB tile cache. Native tile build approximately 23 seconds locally, not a hosted SLA. Earlier four-footprint archive: 135,802,880 bytes, separate hosted startup high-water RSS 111,792 KiB. Runtime archive is memory mapped and not decompressed wholesale.
- Current enforced budgets: 128 MiB per source, 160 MiB combined, 384 MiB runtime archive; **9,030,896 source bytes remain** with these inputs. These are configured safety margins and measured headroom for this pack, not maximum free hosting or a worldwide coverage estimate. Direct continent extracts cannot be assumed to fit; a 246,748,858-byte Victoria input alone exceeds both source thresholds. No new cloud storage has been approved or tested.
- Next step for dense or adjacent jurisdictions: one consistently dated clipped extract per connected serving footprint with boundary buffer; use the native Valhalla spatial index inside each packed archive. Measure aggregate build, compute, egress, availability and access on the actual free host before routing between multiple resident packs. Test route continuity at boundaries. The existing pack does not fetch tiles on user requests, does not claim seamless cross-pack routing, and is not a planet-scale deployment. Use last working deployment if a dated upstream file is retired.

## Complete routes over actual local HTTP

Every sample had four ordered street-network legs (stay → sight → food → sight → stay). Departure 09:00 local; distances and travel times are road estimates, not opening-hours/traffic verification. Slugs below are fixture labels, not routing branches.

| Sample | Walk | Drive |
| --- | ---: | ---: |
| Tokyo regression | 7,682 m / 5,499 s | 9,155 m / 1,098 s |
| Suva, Fiji | 2,451 m / 1,737 s | 3,337 m / 247 s |
| Belize City, Belize | 4,613 m / 3,273 s | 4,160 m / 427 s |
| Paramaribo, Suriname | 2,852 m / 2,026 s | 3,628 m / 391 s |

32/32 genuine ordered legs passed over local authenticated HTTP; road modes and transit were all rejected for an intentionally disconnected Fiji–Belize request. Earlier Tokyo browser test used a different itinerary. These selected probes do not quantify real-world geographic accuracy or 95% global success.

## Other evidence

The audit reports fixed/rotating/edge cohorts separately and withholds hosted coverage rates for loopback and synthetic fixtures. Snapshot freshness is audited locally and in the existing workflow without live provider traffic; it flags the earlier of expiry and the end of stocked event dates before the data goes dark. A freshness warning is neither an automatic refresh nor a new activity record. Holiday source provenance and transit controls are unchanged.
