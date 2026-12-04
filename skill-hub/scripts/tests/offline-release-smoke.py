"""Check the two package layouts, image identities and native Docker offline startup."""

import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile


def run(*command, cwd=None, capture=False):
    return subprocess.run(command, cwd=cwd, text=True, check=True, capture_output=capture).stdout


def check_bundle(archive_path, tag, arch, platform, start):
    with tempfile.TemporaryDirectory(prefix="skillhub-offline-smoke-") as directory:
        base = Path(directory)
        name = f"luma-skill-hub-{tag}-offline-{arch}"
        archive = archive_path / f"{name}.tar.gz"
        assert archive.stat().st_size < 2 * 1024**3, "GitHub Release asset limit"
        with tarfile.open(archive) as package:
            package.extractall(base, filter="data")
        target = base / name
        bundle = json.loads((target / "offline-images.json").read_text())
        assert bundle["architecture"] == arch and bundle["platform"] == platform
        images = list(bundle["images"].values())
        assert len(images) == 5
        with tarfile.open(target / "images.tar") as image_archive:
            index = json.load(image_archive.extractfile("index.json"))
            assert len(index["manifests"]) == len(images)
            for descriptor, image in zip(index["manifests"], images):
                assert descriptor["platform"]["os"] + "/" + descriptor["platform"]["architecture"] == platform
                assert descriptor["digest"] == image["reference"].split("@")[1]
            assert len(json.load(image_archive.extractfile("manifest.json"))) == len(images)
            k3s_index = json.load(image_archive.extractfile("k3s-index.json"))
            assert [(entry["annotations"]["io.containerd.image.name"], entry["digest"])
                    for entry in k3s_index["manifests"]] == [
                        (image["k3sReference"], image["k3sDigest"]) for image in images
                    ]
        # Load both architectures, but run the service stack only on its native architecture.
        run("docker", "image", "load", "-i", "images.tar", cwd=target)
        for image in images:
            row = run("docker", "image", "inspect", "--format", "{{.Id}} {{.Os}}/{{.Architecture}}",
                      image["localTag"], cwd=target, capture=True).strip().split()
            assert row[0] in (image["configDigest"], image["reference"].split("@")[1])
            assert row[1] == platform
        if start:
            install = "docs/skillhub/.vitepress/theme/install-local.sh"
            try:
                run("bash", install, "--prebuilt", "--offline", cwd=target)
                run("bash", install, "--resume", "--offline", cwd=target)
            finally:
                if (target / ".env.release").exists():
                    run("docker", "compose", "--env-file", ".env.release",
                        "-f", "compose.release.yml", "-f", "compose.pinned.yml",
                        "-f", "compose.offline.yml", "down", "-v", cwd=target)
        print(f"Verified {archive.name}, {archive.stat().st_size:,} bytes", flush=True)


if __name__ == "__main__":
    output, tag = Path(sys.argv[1]).resolve(), sys.argv[2]
    host = run("docker", "info", "--format", "{{.Architecture}}", capture=True).strip()
    native = {"x86_64": "amd64", "aarch64": "arm64"}.get(host, host)
    for public, docker in (("x86_64", "amd64"), ("arm64", "arm64")):
        check_bundle(output, tag, public, f"linux/{docker}", start=docker == native)
