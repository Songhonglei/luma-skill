"""Build a pinned Compose kit and Python installer from the Worker allowlist."""

import argparse
import re
import shutil
import subprocess
import tempfile
import tomllib
from pathlib import Path

import yaml
from build_worker import build

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "deploy/pypi"
REGISTRY = "ghcr.io/songhonglei/luma-skill/skill-eval-"


def prepare(output: Path, center: str, worker: str):
    project = tomllib.loads((TEMPLATE / "pyproject.toml").read_text())["project"]
    source = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]
    if any(project[key] != source[key] for key in ("name", "version")):
        raise SystemExit("Installer and application versions must match")
    version = project["version"]
    images = {"center": center, "worker": worker}
    if not all(re.fullmatch(r"sha256:[0-9a-f]{64}", digest) for digest in images.values()):
        raise SystemExit("Provide both image index digests")
    spec = yaml.safe_load((ROOT / "compose.yaml").read_text())
    for name, role in (("api", "center"), ("init", "center"), ("backup", "center"), ("worker", "worker")):
        service = spec["services"][name]
        if service["image"] != f"open-skill-eval-{role}:{version}-local":
            raise SystemExit(f"Unexpected image for {name}")
        service.pop("build", None)
        service["image"] = f"{REGISTRY}{role}@{images[role]}"
    output.mkdir(parents=True, exist_ok=False)
    build(output)
    with tempfile.TemporaryDirectory() as temp:
        base = Path(temp)
        package = base / "src/open_skill_eval"
        kit = package / "compose"
        (kit / "deploy").mkdir(parents=True)
        (kit / "compose.yaml").write_text(yaml.safe_dump(spec, sort_keys=False))
        for filename in ("worker-seccomp.json", "worker-seccomp.SOURCE.json"):
            shutil.copyfile(ROOT / "deploy" / filename, kit / "deploy" / filename)
        for filename in ("LICENSE", "THIRD-PARTY-NOTICES.md"):
            shutil.copyfile(ROOT / filename, base / filename)
            shutil.copyfile(ROOT / filename, kit / filename)
        (base / "licenses").mkdir()
        for path in (ROOT / "licenses").glob("*.txt"):
            shutil.copyfile(path, base / "licenses" / path.name)
        shutil.copytree(base / "licenses", kit / "licenses")
        for system in ("macos-arm64", "linux-x86_64"):
            name = f"open-skill-eval-worker-{version}-{system}.zip"
            shutil.copyfile(output / name, package / name)
        shutil.make_archive(str(output / f"open-skill-eval-compose-{version}"), "zip", kit)
        shutil.copyfile(TEMPLATE / "cli.py", package / "__init__.py")
        for filename in ("README.md", "pyproject.toml"):
            shutil.copyfile(TEMPLATE / filename, base / filename)
        subprocess.run(["uv", "build", str(base), "--out-dir", str(output), "--no-create-gitignore"], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--center", required=True, help="Center index digest")
    parser.add_argument("--worker", required=True, help="Worker index digest")
    parser.add_argument("--output", required=True, type=Path, help="New output directory")
    options = parser.parse_args()
    prepare(options.output.resolve(), options.center, options.worker)
