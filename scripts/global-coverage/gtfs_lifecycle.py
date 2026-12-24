"""Offline, metadata-only GTFS/graph lifecycle report. Never opens a URL or a ZIP."""
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
import json
import re
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

MAX_METADATA_BYTES = 1_000_000
WARNING_DAYS = 3
IDENTIFIER = re.compile(r"[a-zA-Z0-9-]{1,90}")
DIGEST = re.compile(r"[a-f0-9]{64}")


def parse_instant(value):
    if not isinstance(value, str):
        raise ValueError("timestamp required")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("timestamp must have an explicit time zone")
    return parsed.astimezone(timezone.utc)


def observed(value, now):
    checked = parse_instant(value)
    if checked > now:
        raise ValueError("future observation cannot establish current evidence")
    return checked


def safe_url(value):
    url = urlsplit(value)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.query or url.fragment or url.port not in (None, 443)):
        raise ValueError("public credential-free HTTPS URL required")
    return value


def identifier(value):
    if not isinstance(value, str) or not IDENTIFIER.fullmatch(value):
        raise ValueError("invalid provider/feed ID")
    return value


def digest(value):
    if not isinstance(value, str) or not DIGEST.fullmatch(value):
        raise ValueError("verified artifact SHA-256 required")
    return value


def ref(value):
    # Only a local versioned evidence citation; it is not opened or executed.
    if (not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z0-9_./-]{1,240}", value)
            or value.startswith("/") or ".." in value.split("/")):
        raise ValueError("local versioned reference required")
    return value


def integer(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise ValueError("invalid bounded integer")
    return value


def day_window(days, today):
    if not days:
        return {"status": "unknown", "firstServiceDate": None,
                "lastServiceDate": None, "daysRemaining": None, "todayHasService": None}
    end = days[-1]
    remaining = (end - today).days
    if remaining < 0:
        state = "expired"
    elif today < days[0]:
        state = "future_window"
    elif remaining <= WARNING_DAYS:
        state = "expires_soon"
    else:
        state = "within_observed_window"
    return {"status": state, "firstServiceDate": days[0].isoformat(),
            "lastServiceDate": end.isoformat(), "daysRemaining": remaining,
            "todayHasService": today in days}


def service_dates(value):
    # Same date-list representation as gtfs_catalog.inspect_feed(). No day
    # inferred from first/last: service may be sparse or canceled by exception.
    if not isinstance(value, list) or not 1 <= len(value) <= 366:
        raise ValueError("explicit inspected service dates required")
    dates = [date.fromisoformat(day) for day in value]
    if dates != sorted(set(dates)) or any(d.isoformat() != v for d, v in zip(dates, value)):
        raise ValueError("service dates must be unique sorted ISO dates")
    return dates


def snapshot_report(snapshot, now, today, max_age_days):
    if snapshot is None:
        return {"artifactStatus": "unknown", "checkedAt": None, "sha256": None,
                "proofRef": None, "freshnessStatus": "unknown", "window": day_window([], today)}
    checked = observed(snapshot["checkedAt"], now)
    days = service_dates(snapshot["serviceDates"])
    expires = checked + timedelta(days=max_age_days)
    freshness = ("expired" if now > expires else "expires_soon"
                 if expires - now <= timedelta(days=WARNING_DAYS) else "within_age_limit")
    return {"artifactStatus": "verified_metadata", "checkedAt": checked.isoformat(),
            "sha256": digest(snapshot["sha256"]), "proofRef": ref(snapshot["proofRef"]),
            "freshnessStatus": freshness, "freshnessDeadline": expires.isoformat(),
            "window": day_window(days, today)}


def metadata_observation(value, now):
    if value is None:
        return None
    item = {"checkedAt": observed(value["checkedAt"], now).isoformat(),
            "status": integer(value["status"], 100, 599), "proofRef": ref(value["proofRef"])}
    etag = value.get("etag")
    if etag is not None:
        # ETags are opaque but never permit controls or arbitrary header text.
        if not isinstance(etag, str) or not re.fullmatch(r'(?:W/)?"[\x21\x23-\x7e]{0,250}"', etag):
            raise ValueError("invalid observed ETag")
        item["etag"] = etag
    last_modified = value.get("lastModified")
    if last_modified is not None:
        item["lastModified"] = observed(last_modified, now).isoformat()
    return item


def metadata_plan(metadata, now):
    previous = metadata_observation(metadata.get("previous"), now)
    current = metadata_observation(metadata.get("current"), now)
    if previous and current and parse_instant(previous["checkedAt"]) > parse_instant(current["checkedAt"]):
        raise ValueError("metadata observations out of order")
    state = "unknown"
    if current:
        code = current["status"]
        if code == 304:
            state = ("unchanged" if previous and previous["status"] == 200 and
                     (previous.get("etag") or previous.get("lastModified")) else "unknown")
        elif code == 200:
            for key in ("etag", "lastModified"):
                if previous and previous["status"] == 200 and previous.get(key) and current.get(key):
                    state = "unchanged" if previous[key] == current[key] else "changed"
                    break
        elif code in (404, 405, 501):
            state = "metadata_unknown"  # HEAD rejection is not evidence of GET failure.
        else:
            state = "metadata_unavailable"
    if current and now - parse_instant(current["checkedAt"]) > timedelta(days=1):
        state = "metadata_stale"
    validators = current if current and current["status"] == 200 else previous
    if validators and validators["status"] != 200:
        validators = None
    # These are labels for a future explicitly approved metadata-only check,
    # never instructions to fetch a URL now (nor to fall back to downloading).
    conditional = (["If-None-Match"] if validators and validators.get("etag") else
                   ["If-Modified-Since"] if validators and validators.get("lastModified") else [])
    return {"status": state, "previous": previous, "current": current,
            "plan": {"method": "HEAD", "conditionalHeaders": conditional, "execute": False,
                     "requiresReview": state != "unchanged"}}


def expected_clip(deployment, zone, today, clip_days, now):
    if deployment is None:
        return {"certainty": "unknown", "status": "unknown", "start": None, "end": None}
    ready = observed(deployment["readyAt"], now)
    recorded_on = date.fromisoformat(deployment["observedOnUtc"])
    if not ready.date() <= recorded_on <= now.astimezone(timezone.utc).date():
        raise ValueError("deployment observation date is outside the evidence period")
    if clip_days is None:
        return {"certainty": "no_configured_clip", "status": "unknown", "start": None, "end": None}
    # A READY time is not a build date. This upper-bound scenario assumes
    # same local day; Docker caching or prior build inputs may be older.
    start = ready.astimezone(zone).date()
    end = start + timedelta(days=clip_days - 1)
    remaining = (end - today).days
    return {"certainty": "inferred_from_ready_date_not_verified", "start": start.isoformat(),
            "end": end.isoformat(), "daysRemaining": remaining,
            "status": "expected_expired" if remaining < 0 else
            "expected_expires_soon" if remaining <= WARNING_DAYS else "expected_within_clip"}


def audit(registry, now, source_age_days=7):
    if registry.get("schemaVersion") != 1 or now.tzinfo is None:
        raise ValueError("schema version 1 and timezone-aware clock required")
    providers = registry["providers"]
    if not isinstance(providers, list) or not 1 <= len(providers) <= 80:
        raise ValueError("invalid provider count")
    output = []
    provider_ids = set()
    for p in providers:
        key = identifier(p["id"])
        if key in provider_ids:
            raise ValueError("duplicate provider ID")
        provider_ids.add(key)
        zone = ZoneInfo(p["timeZone"])
        today = now.astimezone(zone).date()
        policy = p["graphPolicy"]
        clip_days = policy.get("clipDays")
        if clip_days is not None:
            integer(clip_days, 1, 90)
        max_age = integer(policy["maxAgeDays"], 1, 90)
        integer(policy["futureRequestLimitDays"], 1, 90)
        ref(policy["configuredIn"]); ref(policy["freshnessGuardIn"])
        feeds = p["feeds"]
        if not isinstance(feeds, list) or not 1 <= len(feeds) <= 16:
            raise ValueError("invalid feed count")
        feed_ids = set(); feed_rows = []
        for f in feeds:
            fid = identifier(f["id"])
            if fid in feed_ids:
                raise ValueError("duplicate feed ID")
            feed_ids.add(fid)
            for field in ("download", "authority", "licenseReference"):
                safe_url(f[field])
            ref(f["configuredIn"])
            snapshot = f.get("snapshot")
            row = snapshot_report(snapshot, now, today, source_age_days)
            origin = snapshot.get("source") if snapshot else None
            if origin not in (None, "official_https", "reviewed_local_snapshot"):
                raise ValueError("unknown snapshot provenance")
            if snapshot and origin is None:
                raise ValueError("snapshot provenance required")
            if snapshot and snapshot.get("timeZone") != p["timeZone"]:
                raise ValueError("source snapshot timezone mismatch")
            row.update({"id": fid, "configuredSource": {k: f[k] for k in
                        ("download", "authority", "licenseReference", "configuredIn")},
                        "source": origin, "publisherFreshness": "not_checked_live",
                        "metadata": metadata_plan(f.get("metadata", {}), now)})
            feed_rows.append(row)
        graph = p.get("graphSnapshot")
        actual = snapshot_report(graph, now, today, max_age)
        if graph is not None:
            built = observed(graph["builtAt"], now)
            if built < parse_instant(graph["checkedAt"]):
                raise ValueError("graph was built before source capture")
            if clip_days is not None:
                first = date.fromisoformat(graph["clipPreparedOn"])
                if first > built.astimezone(zone).date():
                    raise ValueError("clip preparation cannot follow graph build")
                last = first + timedelta(days=clip_days - 1)
                if any(day < first or day > last for day in service_dates(graph["serviceDates"])):
                    raise ValueError("actual graph dates contradict configured clip")
            source_digests = graph["sourceDigests"]
            if set(source_digests) != feed_ids or any(not DIGEST.fullmatch(v) for v in source_digests.values()):
                raise ValueError("graph source artifact identity incomplete")
            known = {f["id"]: f["sha256"] for f in feed_rows}
            actual["sourceIdentity"] = ("unknown" if None in known.values() else
                                        "same_reviewed_sources" if known == source_digests else "different_reviewed_sources")
            actual["builtAt"] = built.isoformat()
        else:
            actual["sourceIdentity"] = "unknown"
        deployment = p.get("deploymentObservation")
        expected = expected_clip(deployment, zone, today, clip_days, now)
        witness = p.get("lastRouteObservation")
        if witness:
            observed(witness["observedAt"], now)
        risks = []
        for f in feed_rows:
            for label, state in (("source_window", f["window"]["status"]),
                                 ("source_freshness", f["freshnessStatus"]),
                                 ("source_metadata", f["metadata"]["status"])):
                if state not in ("within_observed_window", "within_age_limit", "unchanged"):
                    risks.append(f'{f["id"]}:{label}:{state}')
        for label, state in (("graph_window", actual["window"]["status"]),
                             ("graph_freshness", actual["freshnessStatus"]),
                             ("graph_source_identity", actual["sourceIdentity"])):
            if state not in ("within_observed_window", "within_age_limit", "same_reviewed_sources"):
                risks.append(f"{label}:{state}")
        if graph is None and expected["status"] in ("expected_expired", "expected_expires_soon"):
            risks.append("inferred_clip:" + expected["status"])
        output.append({"id": key, "timeZone": p["timeZone"], "localDate": today.isoformat(),
                       "sources": feed_rows, "graphPolicy": policy, "actualGraph": actual,
                       "deploymentObservation": deployment, "expectedClipOnly": expected,
                       "lastRouteObservation": witness, "reviewReasons": sorted(risks),
                       "reviewNeeded": bool(risks), "routeAvailability": "not_checked"})
    # Stable across UTC ticks and changing daysRemaining; comparing fingerprints
    # identifies changes in state, not an excuse for repeated notifications.
    state = {p["id"]: {"reviewReasons": p["reviewReasons"],
                       "engineReadiness": (p["lastRouteObservation"] or {}).get("engineReadiness"),
                       "lastRouteStatus": (p["lastRouteObservation"] or {}).get("status"),
                       "artifactVersions": {s["id"]: s["sha256"] for s in p["sources"]},
                       "graphVersion": p["actualGraph"]["sha256"],
                       "changedMetadata": {s["id"]: {k: (s["metadata"]["current"] or {}).get(k) for k in ("etag", "lastModified")}
                                           for s in p["sources"] if s["metadata"]["status"] == "changed"}}
             for p in output}
    fingerprint = sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
    return {"asOf": now.isoformat(), "mode": "offline_review_only", "warningDays": WARNING_DAYS,
            "liveRequests": 0, "downloads": 0, "builds": 0, "deployments": 0,
            "attentionFingerprint": fingerprint, "providers": output}


def read_registry(path):
    from pathlib import Path
    with path.open("rb") as stream:
        content = stream.read(MAX_METADATA_BYTES + 1)
    if len(content) > MAX_METADATA_BYTES:
        raise ValueError("lifecycle registry exceeds bounded metadata size")
    registry = json.loads(content)
    root = Path(__file__).resolve().parents[2]
    # Reject evidence citations pointing outside the repository or to missing
    # files. Existence is not proof of authenticity; a responsible maintainer
    # must review the versioned record before recording an artifact snapshot.
    for provider in registry["providers"]:
        records = [provider.get("graphSnapshot")]
        for feed in provider["feeds"]:
            records.extend([feed.get("snapshot"), feed.get("metadata", {}).get("previous"),
                            feed.get("metadata", {}).get("current")])
        for record in filter(lambda row: row is not None, records):
            evidence = (root / ref(record["proofRef"])).resolve()
            if not evidence.is_relative_to(root) or not evidence.is_file():
                raise ValueError("lifecycle proof reference does not exist inside repository")
    return registry


def markdown(report):
    rows = ["## Transit lifecycle review (no live requests or deployment)",
            f"Checked {report['asOf']}; early warning: {report['warningDays']} days.", "",
            "| Provider | Actual source windows | Actual graph window | Deployment-based expectation only | Review |",
            "| --- | --- | --- | --- | --- |"]
    for p in report["providers"]:
        def window(w):
            return (f"{w['firstServiceDate']}–{w['lastServiceDate']} ({w['status']})"
                    if w["firstServiceDate"] else "Unknown")
        source = "; ".join(f'{s["id"]}: {window(s["window"])}' for s in p["sources"])
        inferred = p["expectedClipOnly"]
        expected = f"{inferred['start']}–{inferred['end']} ({inferred['status']})" if inferred["start"] else "Unknown"
        rows.append(f"| {p['id']} | {source} | {window(p['actualGraph']['window'])} | {expected} | {'Needed' if p['reviewNeeded'] else 'No change needed'} |")
    rows.extend(["", "Windows are metadata evidence, not actual routes or realtime schedules. READY is not a build/feed timestamp.",
                 "No publisher requests, ZIP downloads, uploads, graph builds or deployments were performed.",
                 "State comparison key: `" + report["attentionFingerprint"] + "`."])
    return "\n".join(rows)
