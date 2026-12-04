#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 && ( $# != 3 || $2 != --local-images ) ]]; then
  printf 'Usage: bash %s CONTEXT [--local-images OFFLINE_IMAGES_JSON]\n' "$0" >&2
  exit 2
fi
[[ -n $1 ]] || { printf 'Provide an explicit kubectl context.\n' >&2; exit 2; }

python3 - "$1" "${3:-}" <<'PYTHON'
import json
import os
import platform
import subprocess
import sys
import time

context, image_file = sys.argv[1:]
kube = ("kubectl", "--context", context, "--request-timeout=10s")


def read(*command):
    result = subprocess.run(command, text=True, stdout=subprocess.PIPE, check=True)
    return result.stdout


def get(kind):
    return json.loads(read(*kube, "get", kind, "-o", "json"))["items"]


def ready(node):
    return any(condition["type"] == "Ready" and condition["status"] == "True"
               for condition in node["status"].get("conditions", []))


stage = "nodes"
try:
    print("Checking node registration and readiness (up to 120 seconds).", flush=True)
    deadline = time.monotonic() + 120
    while True:
        nodes = get("nodes")
        schedulable = [node for node in nodes if not node["spec"].get("unschedulable", False)]
        eligible = [node for node in schedulable if ready(node)]
        if eligible:
            break
        if time.monotonic() >= deadline:
            names = ", ".join(node["metadata"]["name"] for node in schedulable)
            sys.exit("Preflight nodes failed: " + (f"not Ready: {names}" if names else "no schedulable node registered"))
        time.sleep(2)
    supported = {"linux/amd64", "linux/arm64"}
    node_platforms = {
        node["metadata"]["name"]: "{operatingSystem}/{architecture}".format(**node["status"]["nodeInfo"])
        for node in eligible
    }
    for name, node_platform in node_platforms.items():
        if node_platform not in supported:
            sys.exit(f"Preflight nodes failed: {name} uses unsupported platform {node_platform}")
        print(f"Ready: {name} ({node_platform})")

    stage = "storage"
    defaults = [
        item["metadata"] for item in get("storageclasses")
        if any(item["metadata"].get("annotations", {}).get(key) == "true" for key in (
            "storageclass.kubernetes.io/is-default-class", "storageclass.beta.kubernetes.io/is-default-class"))
    ]
    if not defaults:
        sys.exit("Preflight storage failed: configure a default StorageClass for the built-in PVCs.")
    defaults.sort(key=lambda item: (item.get("creationTimestamp", ""), item["name"]), reverse=True)
    names = ", ".join(item["name"] for item in defaults)
    print(f"Default StorageClass: {names}")

    if image_file:
        stage = "images"
        with open(image_file, encoding="utf-8") as stream:
            bundle = json.load(stream)
        expected = bundle["platform"]
        arch = {"x86_64": "amd64", "aarch64": "arm64"}.get(platform.machine(), platform.machine())
        if len(nodes) != 1 or list(node_platforms.values()) != [expected] or f"{platform.system().lower()}/{arch}" != expected:
            sys.exit(f"Preflight images failed: run on the single K3s node for {expected}.")
        k3s = (("sudo", "-n") if os.geteuid() else ()) + ("k3s",)
        name = next(iter(node_platforms))
        uid = read(*k3s, "kubectl", "--request-timeout=10s", "get", "node", name,
                   "-o", "jsonpath={.metadata.uid}").strip()
        if not uid or uid != nodes[0]["metadata"]["uid"]:
            sys.exit("Preflight images failed: kubectl context and local K3s select different nodes.")
        records = read(*k3s, "ctr", "-n", "k8s.io", "images", "ls").splitlines()[1:]
        cache = {line.split()[0]: line.split()[2] for line in records if line.strip()}
        missing = []
        for image in bundle["images"].values():
            ref = image["k3sReference"]
            if cache.get(ref) == image["k3sDigest"]:
                inspected = subprocess.run((*k3s, "crictl", "inspecti", ref), text=True, capture_output=True)
                if inspected.returncode == 0 and json.loads(inspected.stdout)["status"]["id"] == image["configDigest"]:
                    continue
            missing.append(ref)
        if missing:
            for ref in missing:
                print(f"Missing or unreadable local image: {ref}", file=sys.stderr)
            sys.exit("Preflight images failed: run bash load-offline-images.sh k3s from the verified package.")
        print(f"Verified {len(bundle['images'])} exact offline image references.")
except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
    sys.exit(f"Preflight {stage} failed: {error}")
print("Preflight passed.")
PYTHON
