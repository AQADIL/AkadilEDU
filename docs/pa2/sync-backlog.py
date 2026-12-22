"""Preview or append PA2 refinements to existing YouTrack issues."""
import argparse
import json
import os
import re
from pathlib import Path
from urllib.request import Request, urlopen

BASE = "https://akadiledu-diploma.youtrack.cloud"
MARKER = "## Assignment 2 design refinement"
parser = argparse.ArgumentParser()
parser.add_argument("--apply", action="store_true")
args = parser.parse_args()
token = os.environ.get("YOUTRACK_TOKEN")
if args.apply and not token:
    raise SystemExit("Set YOUTRACK_TOKEN in the environment before applying.")

items = json.loads(Path(__file__).with_name("backlog.json").read_text())
grouped = {}
for item in items:
    for number in re.findall(r"\d+", item["issues"]):
        grouped.setdefault("AEDU-" + number, []).append(item)

def request(issue, body=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = Request(BASE + "/api/issues/" + issue + "?fields=idReadable,summary,description",
                  data=None if body is None else json.dumps(body).encode(), headers=headers,
                  method="GET" if body is None else "POST")
    with urlopen(req, timeout=20) as response:
        return json.load(response)

for issue, entries in sorted(grouped.items()):
    current = request(issue)
    lines = [MARKER, "Planning estimates for the individual course project."]
    for item in entries:
        lines.append(f'- {item["id"]} · {item["priority"]} · {item["hours"]} h · '
                     f'{item["owner"]} · {item["requirements"]} · dependencies: '
                     f'{item["dependencies"]}. {item["acceptance"]}')
    block = "\n".join(lines)
    original = current.get("description") or ""
    if MARKER in original:
        print(issue, "already has a refinement; review manually")
        continue
    print(issue, current["summary"], "\n", block)
    if args.apply:
        request(issue, {"description": original + "\n\n" + block})
        print("Updated", issue)
