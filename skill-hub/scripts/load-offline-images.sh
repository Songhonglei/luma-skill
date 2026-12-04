#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 1 || ( $1 != docker && $1 != k3s ) ]]; then
  printf 'Usage: bash %s docker|k3s\n' "$0" >&2
  exit 2
fi
cd -- "$(dirname -- "$0")"

python3 - "$1" <<'PYTHON'
import json
import os
import platform
import subprocess
import sys
import tarfile

runtime = sys.argv[1]
with open("offline-images.json", encoding="utf-8") as stream:
    bundle = json.load(stream)
expected = bundle["platform"]
images = bundle["images"].values()


def run(*command, capture=False):
    return subprocess.run(command, text=True, check=True, capture_output=capture).stdout


try:
    if runtime == "docker":
        raw = run("docker", "info", "--format", "{{.OSType}}/{{.Architecture}}", capture=True).strip()
    else:
        raw = f"{platform.system().lower()}/{platform.machine()}"
    system, arch = raw.split("/", 1)
    actual = f"{system}/" + {"x86_64": "amd64", "aarch64": "arm64"}.get(arch, arch)
    if actual != expected:
        sys.exit(f"Bundle targets {expected} but {runtime} reports {actual}. Download the matching archive.")

    if runtime == "docker":
        run("docker", "image", "load", "-i", "images.tar")
        for image in images:
            imported = run("docker", "image", "inspect", "--format", "{{.Id}}", image["localTag"],
                           capture=True).strip()
            if imported not in (image["configDigest"], image["reference"].split("@")[1]):
                sys.exit(f"Unexpected Docker image identity for {image['localTag']}.")
    else:
        ctr = (("sudo", "-n") if os.geteuid() else ()) + ("k3s", "ctr", "-n", "k8s.io")
        def targets():
            listing = run(*ctr, "images", "ls", capture=True).splitlines()[1:]
            return {row.split()[0]: row.split()[2] for row in listing if row.strip()}

        current = targets()
        for image in images:
            ref = image["k3sReference"]
            if ref in current and current[ref] != image["k3sDigest"]:
                sys.exit(f"Existing image {ref} has a different digest. Resolve the cache conflict or use a clean node.")

        command = (*ctr, "images", "import", "--platform", expected, "-")
        # Supply the registry names and index descriptors Kubelet recognizes. The same blobs
        # back Docker's per-platform manifest and K3s's original multi-platform reference.
        with subprocess.Popen(command, stdin=subprocess.PIPE) as importer:
            with tarfile.open("images.tar", "r|") as source, tarfile.open(fileobj=importer.stdin, mode="w|") as target:
                for member in source:
                    if member.name in ("index.json", "manifest.json"):
                        continue
                    if member.name == "k3s-index.json":
                        member.name = "index.json"
                    target.addfile(member, source.extractfile(member) if member.isfile() else None)
            importer.stdin.close()
            if importer.wait() != 0:
                sys.exit(f"K3s could not import the {expected} archive.")
        imported = targets()
        for image in images:
            ref = image["k3sReference"]
            if imported.get(ref) != image["k3sDigest"]:
                sys.exit(f"Unexpected containerd image digest for {ref}.")
except (OSError, ValueError, tarfile.TarError, subprocess.CalledProcessError) as error:
    sys.exit(f"{runtime} image import stopped: {error}")
print(f"Verified {len(images)} offline images for {expected}.")
PYTHON
