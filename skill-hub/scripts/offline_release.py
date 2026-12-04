"""Stage one architecture's images in a Docker and containerd-compatible archive."""

import hashlib
import json
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile

PLATFORMS = {"x86_64": "amd64", "arm64": "arm64"}
SERVICES = {
    "server": "localhost/luma-skill-hub/skillhub-server",
    "web": "localhost/luma-skill-hub/skillhub-web",
    "skill-scanner": "ghcr.io/iflytek/skillhub-scanner",
    "postgres": "postgres",
    "redis": "redis",
}
MANIFEST_TYPES = {
    "application/vnd.oci.image.manifest.v1+json",
    "application/vnd.docker.distribution.manifest.v2+json",
}


def digest_path(digest):
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", digest):
        raise ValueError(f"Expected a SHA-256 digest, got {digest}")
    return Path("blobs", "sha256", digest.split(":")[1])


def verify_blob(path, descriptor):
    with path.open("rb") as content:
        actual = "sha256:" + hashlib.file_digest(content, "sha256").hexdigest()
    if actual != descriptor["digest"] or path.stat().st_size != descriptor["size"]:
        raise ValueError(f"Invalid blob for {descriptor['digest']}")


def collect_image(source, architecture, layout, service, index_digest):
    index, raw_index, source_digest = index_digest
    matches = [
        item for item in index["manifests"]
        if item.get("platform", {}).get("os") == "linux"
        and item.get("platform", {}).get("architecture") == architecture
    ]
    if len(matches) != 1 or matches[0]["mediaType"] not in MANIFEST_TYPES:
        raise ValueError(f"Expected one Linux {architecture} image for {source}")
    descriptor = matches[0]
    repository = source.split("@")[0]
    if ":" in repository.rsplit("/", 1)[-1]:
        repository = repository.rsplit(":", 1)[0]
    if "/" not in repository or "." not in repository.split("/", 1)[0]:
        repository = "docker.io/" + ("library/" if "/" not in repository else "") + repository
    pinned = f"{repository}@{descriptor['digest']}"
    alias = f"localhost/luma-skill-hub/offline-{service}:sha256-{descriptor['digest'].split(':')[1]}"
    with tempfile.TemporaryDirectory(dir=layout.parent) as directory:
        temporary = Path(directory)
        subprocess.run(["skopeo", "copy", "--retry-times", "3", "--preserve-digests",
                        f"docker://{pinned}", f"dir:{temporary}"], check=True)
        manifest_file = temporary / "manifest.json"
        verify_blob(manifest_file, descriptor)
        manifest = json.loads(manifest_file.read_text())
        config_path = temporary / digest_path(manifest["config"]["digest"]).name
        verify_blob(config_path, manifest["config"])
        config = json.loads(config_path.read_text())
        if config["os"] != "linux" or config["architecture"] != architecture:
            raise ValueError(f"Image config has the wrong platform: {pinned}")
        for blob in [manifest["config"], *manifest["layers"]]:
            path = digest_path(blob["digest"])
            target = layout / path
            if not target.exists():
                child = temporary / path.name
                verify_blob(child, blob)
                child.replace(target)
        manifest_file.replace(layout / digest_path(descriptor["digest"]))

    # Use Luma's published digests and the bundled dependencies' deployment names.
    # The loader checks every name against its captured index before and after import.
    source_reference = (f"{repository}@{source_digest}" if "@" in source
                        else f"{repository}:{source.rsplit(':', 1)[1]}")
    (layout / digest_path(source_digest)).write_bytes(raw_index)
    entry = {
        "source": source, "reference": pinned, "localTag": alias,
        "k3sReference": source_reference, "k3sDigest": source_digest,
        "configDigest": manifest["config"]["digest"],
    }
    oci = dict(descriptor, annotations={
        "io.containerd.image.name": alias, "org.opencontainers.image.ref.name": alias,
    })
    k3s = {"mediaType": index["mediaType"], "digest": source_digest, "size": len(raw_index),
           "annotations": {"io.containerd.image.name": source_reference,
                           "org.opencontainers.image.ref.name": source_reference}}
    docker = {"Config": str(digest_path(entry["configDigest"])), "RepoTags": [alias],
              "Layers": [str(digest_path(layer["digest"])) for layer in manifest["layers"]]}
    return entry, oci, k3s, docker


def fetch_source(ref):
    raw = subprocess.check_output(
        ["skopeo", "inspect", "--retry-times", "3", "--raw", f"docker://{ref}"]
    )
    digest = "sha256:" + hashlib.sha256(raw).hexdigest()
    if "@" in ref and ref.rsplit("@", 1)[1] != digest:
        raise ValueError(f"Registry returned a different index for {ref}")
    return json.loads(raw), raw, digest


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n")


def stage_offline(stage, script_dir, sources, indexes, external_arch):
    architecture = PLATFORMS[external_arch]
    with tempfile.TemporaryDirectory() as directory:
        layout = Path(directory) / "layout"
        (layout / "blobs" / "sha256").mkdir(parents=True)
        entries, oci_entries, k3s_entries, docker_entries = {}, [], [], []
        for service, source in sources.items():
            entry, oci, k3s, docker = collect_image(source, architecture, layout, service, indexes[source])
            entries[service] = entry
            oci_entries.append(oci)
            k3s_entries.append(k3s)
            docker_entries.append(docker)
        write_json(layout / "oci-layout", {"imageLayoutVersion": "1.0.0"})
        for filename, descriptors in (("index.json", oci_entries), ("k3s-index.json", k3s_entries)):
            write_json(layout / filename, {
                "schemaVersion": 2, "mediaType": "application/vnd.oci.image.index.v1+json",
                "manifests": descriptors,
            })
        write_json(layout / "manifest.json", docker_entries)
        with tarfile.open(stage / "images.tar", "w") as archive:
            for path in sorted(layout.iterdir()):
                archive.add(path, arcname=path.name)

    (stage / "load-offline-images.sh").write_bytes((script_dir / "load-offline-images.sh").read_bytes())
    write_json(stage / "offline-images.json", {
        "architecture": external_arch, "platform": f"linux/{architecture}", "images": entries,
    })
    compose = dict(entries, **{"storage-permissions": entries["server"]})
    (stage / "compose.offline.yml").write_text(
        "services:\n" + "".join(f"  {service}:\n    image: {image['localTag']}\n"
                              for service, image in compose.items()))

    overlay = stage / "deploy" / "k8s" / "overlays" / "preloaded" / "kustomization.yaml"
    with overlay.open("a") as kustomization:
        kustomization.write(
            "  - target:\n      kind: Deployment|StatefulSet\n    patch: |-\n"
            "      - op: add\n        path: /spec/template/spec/nodeSelector\n"
            f"        value: {{kubernetes.io/arch: {architecture}, kubernetes.io/os: linux}}\n"
            "images:\n"
        )
        for service, original in SERVICES.items():
            reference = entries[service]["k3sReference"].removeprefix("docker.io/library/")
            if "@" in reference:
                repository, value = reference.rsplit("@", 1)
                field = "digest"
            else:
                repository, value = reference.rsplit(":", 1)
                field = "newTag"
            kustomization.write(f"  - name: {original}\n    newName: {repository}\n    {field}: {value}\n")
