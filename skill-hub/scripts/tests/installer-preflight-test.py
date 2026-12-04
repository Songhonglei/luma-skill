"""Test early failure and retry instructions without touching any Docker daemon."""

import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile

installer = Path(__file__).resolve().parents[2] / "docs/skillhub/.vitepress/theme/install-local.sh"
with tempfile.TemporaryDirectory(prefix="luma-preflight-test-") as directory:
    root = Path(directory)
    for marker in ("compose.release.yml", "compose.pinned.yml", ".env.release.example"):
        (root / marker).touch()
    shim = root / "docker"
    shim.write_text("""#!/usr/bin/env python3
import json
from pathlib import Path
import sys
import time

args = sys.argv[1:]
with open("calls", "a") as handle:
    handle.write(" ".join(args) + "\\n")
if "info" in args or "version" in args:
    pass
elif "context" in args:
    print("unix:///var/run/docker.sock")
elif "config" in args:
    print(Path("resolved.json").read_text())
elif "image" in args and "inspect" in args:
    if args[-1] == "registry.example/skillhub-server:fixture":
        sys.exit(1)
elif "pull" in args:
    while True:
        print("waiting on the same layer", flush=True)
        time.sleep(0.05)
else:
    sys.exit(f"Unexpected Docker call: {args}")
""")
    shim.chmod(0o755)
    env = dict(os.environ, PATH=f"{root}:{os.environ['PATH']}", LUMA_PULL_IDLE_TIMEOUT="1")
    env.pop("DOCKER_CONTEXT", None)
    env.pop("DOCKER_HOST", None)

    def install(*args):
        return subprocess.run(["bash", str(installer), *args], cwd=root, env=env,
                              capture_output=True, text=True, check=False, timeout=30)

    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        busy_port = listener.getsockname()[1]
        services = {
            "server": {"image": "registry.example/skillhub-server:fixture", "ports": []},
            "storage-permissions": {"image": "registry.example/skillhub-server:fixture"},
            "web": {"image": "registry.example/web:fixture", "ports": [],
                    "environment": {"SKILLHUB_PUBLIC_BASE_URL": f"http://127.0.0.1:{busy_port}"}},
            "postgres": {"image": "postgres:fixture", "ports": []},
            "redis": {"image": "redis:fixture", "ports": []},
            "github-sync": {"image": "registry.example/never:fixture", "profiles": ["github-sync"]},
        }
        probes = [socket.socket() for _ in range(3)]
        for probe in probes:
            probe.bind(("127.0.0.1", 0))
        ports = [busy_port] + [probe.getsockname()[1] for probe in probes]
        for probe in probes:
            probe.close()
        for name, port in zip(("web", "server", "postgres", "redis"), ports):
            services[name]["ports"] = [{"host_ip": "127.0.0.1", "published": port}]
        (root / "resolved.json").write_text(json.dumps({"services": services}))
        conflict = install("--prebuilt")
        assert conflict.returncode == 1 and "stopped at check-ports" in conflict.stderr, conflict.stderr
        assert f"web: cannot bind 127.0.0.1:{busy_port}" in conflict.stderr
        assert " pull " not in (root / "calls").read_text()

    settings = (root / ".env.release").read_bytes()
    offline = install("--resume", "--offline")
    assert offline.returncode == 1 and "stopped at check-images" in offline.stderr, offline.stderr
    assert offline.stderr.count("Missing local image:") == 1
    assert "(services: server,storage-permissions)" in offline.stderr
    assert "registry.example/never" not in (root / "calls").read_text()

    stalled = install("--resume")
    assert stalled.returncode == 124 and "stopped at pull" in stalled.stderr, stalled.stderr
    assert "No new image pull progress for 1 seconds" in stalled.stderr
    assert "Image pull failed: registry.example/skillhub-server:fixture" in stalled.stderr
    assert (root / ".env.release").read_bytes() == settings
    assert " up " not in (root / "calls").read_text()
print("Verified real port conflict, deduplicated offline checks, and repeat-output pull timeout.")
