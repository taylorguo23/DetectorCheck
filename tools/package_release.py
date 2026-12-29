"""Build the self-contained application ZIP from an explicit public file list."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def digest(content):
    return hashlib.sha256(content).hexdigest()


def bundle():
    subprocess.run(["node", "tools/build.js"], cwd=ROOT, check=True)
    subprocess.run([
        sys.executable, "tools/search_demo.py", "--csv", "dist/search-scores.csv",
        "--html", "dist/search-experiment.html",
    ], cwd=ROOT, check=True)
    js = """
        const {examples}=require('./tools/examples');
        const {U}=require('./src/base');
        const {VERSION}=require('./src/engine');
        process.stdout.write(JSON.stringify({examples:examples(),units:U,version:VERSION}));
    """
    generated = json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))
    static = [
        "START-HERE.txt", "LICENSE", "docs/methods.md", "docs/inputs.md", "docs/preview.md",
    ]
    public = {name: (ROOT / name).read_bytes() for name in static}
    for name in ("search-scores.csv", "search-experiment.html"):
        public["docs/" + name] = (ROOT / "dist" / name).read_bytes()
    public["docs/preview.md"] = public["docs/preview.md"].replace(b"(../dist/search-", b"(search-")
    public["DetectorCheck.html"] = (ROOT / "dist/DetectorCheck.html").read_bytes()
    public["VERSION.txt"] = ("DetectorCheck " + generated["version"] + "\n").encode()
    for name, body in generated["examples"].items():
        if Path(name).name != name or not name.endswith((".json", ".csv")):
            raise ValueError("Unexpected fixture name")
        public["examples/" + name] = body.encode("utf-8")

    lines = ["# Unit choices", "", "Use the exact symbols in each row.", ""]
    for kind, choices in generated["units"].items():
        lines.append("- **" + kind + "**  " + ", ".join(choices))
    public["docs/units.md"] = ("\n".join(lines) + "\n").encode("utf-8")
    note = public["docs/inputs.md"].decode("utf-8")
    note = note.replace("[base.js](../src/base.js)", "[the unit list](units.md)")
    public["docs/inputs.md"] = note.encode("utf-8")
    public["SHA256SUMS.txt"] = "".join(
        f"{digest(public[key])}  {key}\n" for key in sorted(public)
    ).encode("utf-8")
    output = ROOT / "dist/DetectorCheck-offline.zip"
    with zipfile.ZipFile(output, "w") as z:
        for name, data in public.items():
            item = zipfile.ZipInfo("DetectorCheck/" + name, (2026, 1, 1, 0, 0, 0))
            item.external_attr = 0o100644 << 16
            z.writestr(item, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(output) as z:
        for name, data in public.items():
            if z.read("DetectorCheck/" + name) != data:
                raise ValueError("Mismatched archive member " + name)
    print(output.name, digest(output.read_bytes()))


if __name__ == "__main__":
    bundle()
