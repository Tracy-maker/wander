"""Report review leads without crawling or enabling a source. No network I/O."""
import argparse
import json
from pathlib import Path
from event_source_registry import https_url, load_registry

REGIONS = ("Africa","Asia","Europe","North America","South America","Oceania")


def discover(leads, registry):
    if leads.get("version")!=1 or not isinstance(leads.get("leads"),list) or len(leads["leads"])>120:
        raise ValueError("Invalid review lead inventory")
    output={region:[] for region in REGIONS}
    for lead in leads["leads"]:
        if lead["region"] not in output:
            raise ValueError("Unknown geographical review region")
        https_url(lead["catalogue"])
        if lead["status"]=="reviewed-registry":
            approved=registry[lead["registryId"]]
            if https_url(lead["catalogue"]).hostname != https_url(approved["profile"]["metadata"]["dataset"]).hostname:
                raise ValueError("Discovery claims a different approved publisher")
        elif lead["status"] not in ("portal-only","candidate","existing-separate-adapter") or not lead.get("next"):
            raise ValueError("Unapproved lead requires concrete next evidence")
        output[lead["region"]].append(lead)
    return {"scope":"Review queue; not observed event coverage or authorization to fetch",
            "regions":output,"approvedProfiles":len(registry),"requestsMade":0}


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    path=Path(__file__).with_name("discovery-leads.json")
    result=discover(json.loads(path.read_text(encoding="utf-8")),load_registry())
    with args.output.open("x",encoding="utf-8") as sink:
        json.dump(result,sink,indent=2,ensure_ascii=False)
        sink.write("\n")
