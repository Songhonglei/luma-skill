"""Set up Luma Skill Eval in a new directory."""

import argparse
import platform
import shutil
import subprocess
import sys
import tempfile
import zipfile
from importlib.metadata import version
from pathlib import Path

ROOT = Path(__file__).parent
VERSION = version("open-skill-eval")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", action="version", version=VERSION)
    commands = parser.add_subparsers(required=True, dest="command")
    init = commands.add_parser("init", help="Write the pinned Docker Compose deployment")
    init.add_argument("directory", type=Path, help="New deployment directory")
    worker = commands.add_parser("install-worker", help="Install a standalone Worker with private tools")
    worker.add_argument("directory", type=Path, help="New Worker application directory")
    worker.add_argument("--install-codex", action="store_true", help="Install private Codex CLI via npm")
    args = parser.parse_args()
    target = args.directory.expanduser().absolute()
    if target.exists() or target.is_symlink():
        parser.error("Choose a new directory. Existing files will not be overwritten.")
    if args.command == "init":
        try:
            shutil.copytree(ROOT / "compose", target)
        except OSError as exc:
            parser.error(str(exc))
        print(f"Created {target}. In that directory, run docker compose up -d --wait")
        return
    systems = {("Darwin", "arm64"): "macos-arm64", ("Linux", "x86_64"): "linux-x86_64"}
    system = systems.get((platform.system(), platform.machine()))
    if not system:
        parser.error("Standalone Workers require macOS arm64 or Linux x86_64.")
    with tempfile.TemporaryDirectory() as temp:
        with zipfile.ZipFile(ROOT / f"open-skill-eval-worker-{VERSION}-{system}.zip") as archive:
            archive.extractall(temp)
        cmd = [sys.executable, str(Path(temp) / "deploy/install_worker.py"), "--directory", str(target)]
        if args.install_codex:
            cmd.append("--install-codex")
        return subprocess.run(cmd).returncode
