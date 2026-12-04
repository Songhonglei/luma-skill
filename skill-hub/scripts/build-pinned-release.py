#!/usr/bin/env python3
"""Assemble a fixed-version Luma release kit from two published image digests."""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile

from offline_release import PLATFORMS, SERVICES, fetch_source, stage_offline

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
    parser.add_argument("--offline-arch", action="append", choices=PLATFORMS, default=[],
                        help="also build a complete one-platform offline archive (repeatable)")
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
        stage_kubernetes(stage, args.version)
        write_archive(stage, args.output_dir, name)
        if args.offline_arch:
            rendered = json.loads(subprocess.check_output(
                ["docker", "compose", "--env-file", ".env.release.example", "-f", "compose.release.yml",
                 "-f", "compose.pinned.yml", "config", "--format", "json"],
                cwd=stage, env={key: os.environ[key] for key in ("PATH", "HOME", "DOCKER_CONFIG")
                                if key in os.environ},
            ))["services"]
            sources = {service: rendered[service]["image"] for service in SERVICES}
            indexes = {source: fetch_source(source) for source in set(sources.values())}
            for architecture in dict.fromkeys(args.offline_arch):
                offline_stage = stage.parent / f"{stage.name}-{architecture}"
                try:
                    shutil.copytree(stage, offline_stage)
                    stage_offline(offline_stage, ROOT / "scripts", sources, indexes, architecture)
                    write_archive(offline_stage, args.output_dir, f"{name}-offline-{architecture}")
                finally:
                    if offline_stage.exists():
                        shutil.rmtree(offline_stage)


def stage_kubernetes(stage, version):
    source = ROOT / "deploy" / "k8s"
    target = stage / "deploy" / "k8s"
    files = [
        "base/kustomization.yaml", "base/configmap.yaml", "base/services.yaml",
        "base/backend-deployment.yaml", "base/frontend-deployment.yaml",
        "base/scanner-deployment.yaml", "base/ingress.yaml", "base/secret.yaml.example",
        "overlays/with-infra/kustomization.yaml", "overlays/with-infra/postgres-statefulset.yaml",
        "overlays/with-infra/redis-statefulset.yaml", "overlays/external/kustomization.yaml",
        "overlays/preloaded/kustomization.yaml", "README.md", "snapshot.sh", "preflight.sh",
    ]
    for name in files:
        destination = target / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / name, destination)
    config = target / "base" / "configmap.yaml"
    content, count = re.subn(r'(?m)^  service-version: .*$', f'  service-version: "{version}"', config.read_text())
    if count != 1:
        raise ValueError("Expected one Kustomize service-version setting")
    config.write_text(content)


def write_archive(stage, output, name):
    # Most image layers are already compressed. A fast outer gzip also keeps extraction portable.
    with tempfile.TemporaryDirectory(dir=output) as directory:
        archive_path = Path(directory) / (name + ".tar.gz")
        with tarfile.open(archive_path, "w:gz", compresslevel=1) as archive:
            archive.add(stage, arcname=name)
        archive_path.replace(output / archive_path.name)


if __name__ == "__main__":
    main()
