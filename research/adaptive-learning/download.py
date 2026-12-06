import argparse
import hashlib
import json
import os
import urllib.request
from pathlib import Path


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    source = os.environ["ASSIST_DATA_URL"]
    target = Path(args.output)
    if target.exists():
        raise FileExistsError("Choose a new destination or use the existing dataset")
    target.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(source, timeout=60) as response, target.open("xb") as output:
        while block := response.read(1024 * 1024):
            output.write(block)
    with target.open(encoding="latin1") as downloaded:
        if '"order_id"' not in downloaded.readline():
            raise ValueError("Download is not the expected CSV; inspect the local file")
    metadata = {"url": source, "bytes": target.stat().st_size,
                "sha256": hashlib.sha256(target.read_bytes()).hexdigest()}
    target.with_suffix(".source.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
