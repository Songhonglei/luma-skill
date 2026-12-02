#!/usr/bin/env python3
"""Assemble a fixed-version Luma release kit from two published image digests."""

import argparse
import json
from pathlib import Path
import re
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
INSTALLER = Path("docs/skillhub/.vitepress/theme/install-local.sh")
VERSION = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?")
REVISION = re.compile(r"[a-f0-9]{40}")


def image_reference(service, value):
    prefix = f"ghcr.io/songhonglei/luma-skill/skillhub-{service}@sha256:"
    if not re.fullmatch(re.escape(prefix) + r"[a-f0-9]{64}", value):
        raise ValueError(f"{service} must use the Luma image repository and a SHA-256 digest")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--server-image", required=True)
    parser.add_argument("--web-image", required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    if not VERSION.fullmatch(args.version) or not REVISION.fullmatch(args.revision):
        parser.error("provide a vMAJOR.MINOR.PATCH release tag and a full commit SHA")

    try:
        images = {service: image_reference(service, getattr(args, service + "_image"))
                  for service in ("server", "web")}
    except ValueError as error:
        parser.error(str(error))

    name = f"luma-skill-hub-{args.version}"
    args.output_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as directory:
        stage = Path(directory)
        (stage / INSTALLER).parent.mkdir(parents=True)
        (stage / INSTALLER).write_bytes((ROOT / INSTALLER).read_bytes())
        (stage / "compose.release.yml").write_bytes((ROOT / "compose.release.yml").read_bytes())
        template = (ROOT / ".env.release.example").read_text()
        for key, default in (("SKILLHUB_VERSION", "local"), ("SKILLHUB_SERVICE_VERSION", "unknown")):
            entry = f"{key}={default}\n"
            assert template.count(entry) == 1
            template = template.replace(entry, f"{key}={args.version}\n")
        (stage / ".env.release.example").write_text(template)
        (stage / "compose.pinned.yml").write_text(
            "services:\n"
            f"  server:\n    image: {images['server']}\n"
            f"  storage-permissions:\n    image: {images['server']}\n"
            f"  web:\n    image: {images['web']}\n")
        (stage / "release.json").write_text(json.dumps(
            {"version": args.version, "revision": args.revision, "images": images},
            indent=2) + "\n")
        with tarfile.open(args.output_dir / f"{name}.tar.gz", "w:gz") as archive:
            archive.add(stage, arcname=name)


if __name__ == "__main__":
    main()
