"""Strict file-only decoders for reviewed municipal XML/RSS and iCalendar feeds.

These parsers do not fetch, discover, publish, or approve any provider. A reviewed
source profile chooses the fields; publication dates are never event dates unless
explicitly mapped. The shared importer must still check geography and provenance.
"""
from datetime import date, datetime
from email.utils import parsedate_to_datetime
import math
import re
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

MAX_BYTES = 2_000_000
MAX_ROWS = 8_000
MAX_XML_NODES = 100_000
MAX_DEPTH = 25
MAX_ICAL_LINES = 100_000
MAX_ICAL_LINE = 8192

FIELDS = frozenset(("id", "title", "start", "end", "venue", "address", "latitude",
                    "longitude", "category", "url", "status"))


def _text(data):
    if not isinstance(data, bytes) or not 0 < len(data) <= MAX_BYTES:
        raise ValueError("Event feed is empty or oversized")
    value = data.decode("utf-8-sig")
    if "\x00" in value:
        raise ValueError("NUL is not permitted in event input")
    return value


def _validate_mapping(fields):
    if not isinstance(fields, dict) or not {"id", "title", "start"} <= fields.keys() <= FIELDS:
        raise ValueError("Explicit source identity, title and event start mappings are required")
    if ("latitude" in fields) != ("longitude" in fields):
        raise ValueError("Latitude and longitude must be mapped together")


def _civil(value):
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return date.fromisoformat(value).isoformat()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})", value):
        if value.endswith("-00:00") or (value[-1] != "Z" and int(value[-2:]) > 59):
            raise ValueError("Event offset is unknown or invalid")
        return _explicit_datetime(datetime.fromisoformat(value)).isoformat()
    # An RFC 2822 date can be used if that field was explicitly mapped to the
    # event start/end. An arbitrary RSS pubDate is never selected by default.
    if re.search(r"(?: [+-]\d{4}| GMT| UT)$", value):
        suffix = value.rsplit(" ", 1)[-1]
        if suffix == "-0000" or (suffix[0] in "+-" and int(suffix[-2:]) > 59):
            raise ValueError("Event offset is unknown or invalid")
        return _explicit_datetime(parsedate_to_datetime(value)).isoformat()
    raise ValueError("Event datetime has no validated civil date or explicit offset")


def _explicit_datetime(value):
    offset = value.utcoffset() if value.tzinfo is not None else None
    if offset is None or abs(offset.total_seconds()) > 14 * 3600:
        raise ValueError("Event UTC offset is missing or outside civil bounds")
    return value


def _canonical(row):
    for name in ("id", "title", "start"):
        if not row.get(name):
            raise ValueError("Missing mapped event identity, title or start date")
    out = {name: value for name, value in row.items() if value not in (None, "")}
    state = str(out.pop("status", "")).casefold().rstrip("/").rsplit("/", 1)[-1]
    if state in {"cancelled", "canceled", "eventcancelled", "eventcanceled"}:
        state = "cancelled"
    elif state in {"postponed", "rescheduled", "eventpostponed", "eventrescheduled", "tentative"}:
        state = "tentative"
    elif state in {"confirmed", "scheduled", "eventscheduled"}:
        state = "confirmed"
    else:
        state = "unknown"
    out["status"] = state
    out["cost"] = "unknown"
    if "url" in out:
        url = urlsplit(out["url"])
        if url.scheme != "https" or not url.hostname or url.username or url.password:
            raise ValueError("Mapped event URL must be public HTTPS")
    if "latitude" in out or "longitude" in out:
        if not {"latitude", "longitude"} <= out.keys():
            raise ValueError("Mapped event coordinates are incomplete")
        for key, limit in (("latitude", 90), ("longitude", 180)):
            value = float(out[key])
            if not math.isfinite(value) or abs(value) > limit:
                raise ValueError("Mapped event coordinates are invalid")
            out[key] = value
    if "end" in out:
        start, end = out["start"], out["end"]
        if len(start) != 10 and len(end) != 10:
            valid = datetime.fromisoformat(start) <= datetime.fromisoformat(end)
        else:
            valid = len(start) == len(end) and start <= end
        if not valid:
            raise ValueError("Inconsistent event start and end")
    return out


def _parse_xml(value):
    if re.search(r"<!\s*(?:doctype|entity)", value, re.I):
        raise ValueError("XML declarations for DTDs or entities are prohibited")
    parser = ET.XMLPullParser(events=("start", "end"))
    root, depth, nodes = None, 0, 0
    try:
        for index in range(0, len(value), 4096):
            parser.feed(value[index:index + 4096])
            for event, element in parser.read_events():
                if event == "start":
                    root = root if root is not None else element
                    depth, nodes = depth + 1, nodes + 1
                    if depth > MAX_DEPTH or nodes > MAX_XML_NODES:
                        raise ValueError("XML event structure exceeds parser bounds")
                else:
                    depth -= 1
        parser.close()
    except ET.ParseError as err:
        raise ValueError("Malformed event XML") from err
    if root is None or depth != 0:
        raise ValueError("Missing event XML root")
    return root


def _path(value, *, attributes=False):
    if not isinstance(value, (tuple, list)) or not (1 <= len(value) <= MAX_DEPTH):
        raise ValueError("XML mappings must be explicit child path segments")
    for index, segment in enumerate(value):
        if not isinstance(segment, str) or not re.fullmatch(r"(?:\{[^{}]+\})?[A-Za-z_][\w.-]*" if not segment.startswith("@")
                                                                  else r"@[A-Za-z_][\w.-]*", segment):
            raise ValueError("Invalid XML mapping tag")
        if segment.startswith("@") and not (attributes and index == len(value) - 1):
            raise ValueError("XML attributes are allowed only as the last field segment")
    return value


def parse_xml_events(data, *, record_path, fields):
    """Decode XML/RSS by explicit child paths, including Clark notation namespaces."""
    _validate_mapping(fields)
    record_path = _path(record_path)
    mapped = {key: _path(value, attributes=True) for key, value in fields.items()}
    nodes = [_parse_xml(_text(data))]
    for tag in record_path:
        nodes = [child for parent in nodes for child in parent if child.tag == tag]
    if not nodes or len(nodes) > MAX_ROWS:
        raise ValueError("Missing or oversized XML event record collection")
    records = []
    for node in nodes:
        row = {}
        for key, path in mapped.items():
            current = node
            for segment in path:
                if segment.startswith("@"):
                    value = current.get(segment[1:], "")
                    break
                found = [child for child in current if child.tag == segment]
                if len(found) > 1:
                    raise ValueError("Ambiguous XML event field")
                if not found:
                    value = ""
                    break
                current = found[0]
            else:
                if len(current):
                    raise ValueError("Mapped XML event values must be plain text")
                value = current.text or ""
            value = value.strip()
            if key in ("start", "end") and value:
                value = _civil(value)
            row[key] = value
        records.append(_canonical(row))
    return records


def _ical_day(value, params):
    if set(params) - {"VALUE", "TZID"}:
        raise ValueError("Unsupported iCalendar datetime parameter")
    kind = params.get("VALUE", "DATE-TIME")
    zone = params.get("TZID")
    if kind == "DATE" and not zone and re.fullmatch(r"\d{8}", value):
        return date.fromisoformat(value).isoformat()
    if kind != "DATE-TIME" or not re.fullmatch(r"\d{8}T\d{6}Z?", value):
        raise ValueError("Invalid iCalendar event date or time")
    local = datetime.strptime(value.rstrip("Z"), "%Y%m%dT%H%M%S")
    if value.endswith("Z") and not zone:
        return local.isoformat() + "+00:00"
    if value.endswith("Z") or not zone:
        raise ValueError("Floating calendar time or conflicting UTC/TZID")
    try:
        tz = ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError) as err:
        raise ValueError("Unrecognised iCalendar timezone") from err
    first, second = local.replace(tzinfo=tz, fold=0), local.replace(tzinfo=tz, fold=1)
    if first.utcoffset() != second.utcoffset():
        raise ValueError("Ambiguous or nonexistent local iCalendar time")
    return _explicit_datetime(first).isoformat()


def _ical_lines(value):
    output = []
    for line in value.split("\n"):
        line = line.removesuffix("\r")
        if not line:
            continue
        if "\r" in line:
            raise ValueError("Invalid calendar line ending")
        if line.startswith((" ", "\t")):
            if not output:
                raise ValueError("Unattached iCalendar continuation")
            output[-1] += line[1:]
        else:
            output.append(line)
        if len(output[-1]) > MAX_ICAL_LINE or len(output) > MAX_ICAL_LINES:
            raise ValueError("Calendar line bounds exceeded")
    return output


def _ical_property(line):
    heading, separator, value = line.partition(":")
    if not separator:
        raise ValueError("Malformed iCalendar property")
    name, *parameters = heading.split(";")
    if not re.fullmatch(r"[A-Za-z0-9-]+", name):
        raise ValueError("Malformed iCalendar property name")
    params = {}
    for part in parameters:
        key, eq, item = part.partition("=")
        key = key.upper()
        if not eq or not re.fullmatch(r"[A-Z0-9-]+", key) or not item or key in params:
            raise ValueError("Malformed iCalendar parameters")
        params[key] = item.strip('"')
    return name.upper(), value.strip(), params


def parse_ical_events(data, *, fields):
    """Decode explicitly mapped VEVENTs without expanding recurrence or floating time."""
    _validate_mapping(fields)
    if any(not isinstance(v, str) or not re.fullmatch(r"[A-Z0-9-]+", v) for v in fields.values()):
        raise ValueError("iCalendar field names must be explicit uppercase properties")
    stack, out, event = [], [], None
    lines = _ical_lines(_text(data))
    if not lines or lines[0].upper() != "BEGIN:VCALENDAR" or lines[-1].upper() != "END:VCALENDAR":
        raise ValueError("Expected one VCALENDAR")
    relevant = set(fields.values()) | {"RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "CLASS"}
    for index, line in enumerate(lines):
        name, raw, params = _ical_property(line)
        if name == "BEGIN":
            component = raw.upper()
            if len(stack) >= MAX_DEPTH or (index != 0 and (not stack or component == "VCALENDAR")) or (component == "VEVENT" and stack != ["VCALENDAR"]):
                raise ValueError("Invalid nested calendar component")
            stack.append(component)
            if component == "VEVENT":
                event = {}
        elif name == "END":
            if not stack or stack.pop() != raw.upper():
                raise ValueError("Unbalanced iCalendar component")
            if raw.upper() == "VEVENT":
                if not {"RRULE", "RDATE", "EXDATE", "RECURRENCE-ID"} & event.keys() and event.get("CLASS", ("PUBLIC",))[0].upper() == "PUBLIC":
                    row = {}
                    for key, prop in fields.items():
                        raw_value, values = event.get(prop, ("", {}))
                        if raw_value and key in ("start", "end"):
                            row[key] = _ical_day(raw_value, values)
                        elif raw_value and key in ("latitude", "longitude") and prop == "GEO":
                            coordinates = raw_value.split(";")
                            if len(coordinates) != 2:
                                raise ValueError("Malformed iCalendar GEO coordinates")
                            row[key] = coordinates[key == "longitude"]
                        else:
                            row[key] = re.sub(r"\\([nN,;\\])", lambda match: " " if match[1].lower() == "n" else match[1], raw_value)
                    item = _canonical(row)
                    if len(item.get("start", "")) == len(item.get("end", "")) == 10:
                        # RFC 5545 DATE DTEND is exclusive. A downstream
                        # publisher may decide how to display that interval.
                        if item["end"] <= item["start"]:
                            raise ValueError("Exclusive all-day end must follow the start")
                        item["end_exclusive"] = True
                    out.append(item)
                    if len(out) > MAX_ROWS:
                        raise ValueError("Calendar event count exceeds bounds")
                event = None
        elif stack == ["VCALENDAR", "VEVENT"] and name in relevant:
            if name in event:
                raise ValueError("Ambiguous iCalendar event field")
            event[name] = raw, params
    if stack:
        raise ValueError("Unbalanced iCalendar components")
    return out
