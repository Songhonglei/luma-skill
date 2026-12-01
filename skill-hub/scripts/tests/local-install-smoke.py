"""Exercise the landing-page installer on a disposable Linux Docker runner."""
import hashlib
import http.cookiejar
import json
import os
from pathlib import Path
import shlex
import shutil
import socket
import stat
import subprocess
import tempfile
import urllib.request

project = Path(__file__).resolve().parents[2]
installer = Path("docs/skillhub/.vitepress/theme/install-local.sh")
repository = project.parent
installer_url = "https://github.com/Songhonglei/luma-skill.git"


def check_login(site, settings):
    cookies = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(cookies))
    with opener.open(site + "/api/v1/auth/providers", timeout=15) as response:
        assert response.status == 200
    csrf = next(cookie.value for cookie in cookies if cookie.name == "XSRF-TOKEN")
    payload = json.dumps(
        {"username": settings["BOOTSTRAP_ADMIN_USERNAME"], "password": settings["BOOTSTRAP_ADMIN_PASSWORD"]}
    ).encode()
    login = urllib.request.Request(
        site + "/api/v1/auth/local/login",
        data=payload,
        headers={"Content-Type": "application/json", "X-XSRF-TOKEN": csrf},
    )
    with opener.open(login, timeout=15) as response:
        assert json.load(response)["code"] == 0
    with opener.open(site + "/api/v1/auth/me", timeout=15) as response:
        assert json.load(response)["data"]["userId"] == settings["BOOTSTRAP_ADMIN_USER_ID"]


if os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
    raise SystemExit("Run on a disposable GitHub-hosted runner with exclusive access to the Docker daemon.")

with tempfile.TemporaryDirectory(prefix="luma-landing-smoke-") as raw:
    tmp = Path(raw)
    target = tmp / "luma-skill/skill-hub"
    env_file = target / ".env.release"
    docker = shutil.which("docker")
    assert docker
    # Use the exact checkout under test while keeping the pasted script intact.
    test_env = dict(
        os.environ, GIT_CONFIG_COUNT="1",
        GIT_CONFIG_KEY_0=f"url.{repository.as_uri()}.insteadOf", GIT_CONFIG_VALUE_0=installer_url,
        WEB_PORT="59001", API_PORT="59002", POSTGRES_BIND_ADDRESS="0.0.0.0",
        COMPOSE_PROJECT_NAME="unrelated-project", SKILLHUB_PUBLIC_BASE_URL="http://unexpected.invalid",
    )
    shim = tmp / "bin"
    shim.mkdir()
    (shim / "docker").write_text(
        "#!/bin/sh\n"
        "case \" $* \" in *' build server web '*) echo 'Injected build interruption' >&2; exit 31;; esac\n"
        f'exec {shlex.quote(docker)} "$@"\n'
    )
    (shim / "docker").chmod(0o755)
    failed = subprocess.run(
        ["bash"], input=(project / installer).read_text(), cwd=tmp,
        env=dict(test_env, PATH=f"{shim}:{test_env['PATH']}"),
        text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False,
    )
    assert failed.returncode == 31 and "stopped at build" in failed.stdout, failed.stdout
    assert "--resume" in failed.stdout and env_file.is_file()
    assert stat.S_IMODE(env_file.stat().st_mode) == 0o600
    original = hashlib.sha256(env_file.read_bytes()).hexdigest()
    settings = dict(line.split("=", 1) for line in env_file.read_text().splitlines() if line and not line.startswith("#"))
    assert settings["BOOTSTRAP_ADMIN_PASSWORD"] not in failed.stdout
    assert subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=target) == subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=repository
    )
    subprocess.run(["sh", "scripts/validate-release-config.sh", ".env.release"], cwd=target, check=True)

    def resume():
        result = subprocess.run(
            ["bash", str(installer), "--resume"], cwd=target, env=test_env,
            text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False,
        )
        print(result.stdout, flush=True)
        return result

    with socket.socket() as occupied:
        occupied.bind(("127.0.0.1", 18080))
        occupied.listen()
        print("Testing real startup with the Web port occupied.", flush=True)
        interrupted = resume()
        assert interrupted.returncode and "stopped at start" in interrupted.stdout
        assert any(message in interrupted.stdout.lower() for message in ("already in use", "port is already allocated"))
    assert hashlib.sha256(env_file.read_bytes()).hexdigest() == original
    subprocess.run(["bash", str(installer), "--ps"], cwd=target, env=test_env, check=True)

    print("Retrying the original project after releasing the occupied port.", flush=True)
    retried = resume()
    site = "http://127.0.0.1:18080"
    assert retried.returncode == 0 and f"Luma Skill Hub: {site}" in retried.stdout
    assert hashlib.sha256(env_file.read_bytes()).hexdigest() == original
    service_ports = {"web": "80", "server": "8080", "postgres": "5432", "redis": "6379"}
    expected = {"web": 18080, "server": 18081, "postgres": 15432, "redis": 16379}
    for service, port in service_ports.items():
        binding = subprocess.check_output([
            docker, "compose", "-p", settings["COMPOSE_PROJECT_NAME"], "--env-file", ".env.release",
            "-f", "compose.release.yml", "-f", "compose.luma.yml", "port", service, port,
        ], cwd=target, text=True).strip()
        assert binding == f"127.0.0.1:{expected[service]}", (service, binding)
    check_login(site, settings)
    print("Verified failed build, failed startup, unchanged configuration, loopback ports, and first administrator login.")
