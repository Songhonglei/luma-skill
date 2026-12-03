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
import sys
import tarfile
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

bundle = Path(sys.argv[1]).resolve(strict=True) if len(sys.argv) == 2 else None
with tempfile.TemporaryDirectory(prefix="luma-landing-smoke-") as raw:
    tmp = Path(raw)
    target = tmp / "luma-skill/skill-hub"
    if bundle:
        with tarfile.open(bundle) as archive:
            archive.extractall(tmp, filter="data")
        target = tmp / bundle.name.removesuffix(".tar.gz")
        release = json.loads((target / "release.json").read_text())
    overlay = "compose.pinned.yml" if bundle else "compose.luma.yml"
    stage = "pull" if bundle else "build"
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
        f"case \" $* \" in *' {stage} '*) echo 'Injected {stage} interruption' >&2; exit 31;; esac\n"
        f'exec {shlex.quote(docker)} "$@"\n'
    )
    (shim / "docker").chmod(0o755)
    failed = subprocess.run(
        ["bash", str(installer), "--prebuilt"] if bundle else ["bash"],
        input=None if bundle else (project / installer).read_text(), cwd=target if bundle else tmp,
        env=dict(test_env, PATH=f"{shim}:{test_env['PATH']}"),
        text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False,
    )
    assert failed.returncode == 31 and f"stopped at {stage}" in failed.stdout, failed.stdout
    assert "--resume" in failed.stdout and env_file.is_file()
    assert stat.S_IMODE(env_file.stat().st_mode) == 0o600
    original = hashlib.sha256(env_file.read_bytes()).hexdigest()
    settings = dict(line.split("=", 1) for line in env_file.read_text().splitlines() if line and not line.startswith("#"))
    assert settings["BOOTSTRAP_ADMIN_PASSWORD"] not in failed.stdout
    if bundle:
        assert settings["SKILLHUB_VERSION"] == release["version"]
        assert settings["SKILLHUB_SERVICE_VERSION"] == release["version"]
        assert release["revision"] == subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=repository, text=True).strip()
        config = json.loads(subprocess.check_output([
            docker, "compose", "--env-file", ".env.release",
            "-f", "compose.release.yml", "-f", overlay, "config", "--format", "json",
        ], cwd=target, text=True))
        for service, image in (("server", "server"), ("web", "web"), ("storage-permissions", "server")):
            assert config["services"][service]["image"] == release["images"][image]
            assert "build" not in config["services"][service]
    else:
        assert subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=target) == subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=repository
        )
        subprocess.run(["sh", "scripts/validate-release-config.sh", ".env.release"], cwd=target, check=True)

    def resume(env=test_env, *, offline=False):
        result = subprocess.run(
            ["bash", str(installer), "--resume", *(["--offline"] if offline else [])], cwd=target, env=env,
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

    # Exercise the arm64 observation even when this runner restores the port on the
    # ordinary up call. Only the visibility of the port is injected. Startup, the
    # forced Web recreation, and the subsequent HTTP check still use real Docker.
    recovered_web = tmp / "recovered-web"
    (shim / "docker").write_text(
        "#!/bin/sh\n"
        "case \" $* \" in\n"
        f"  *' port web 80 '*) [ -f {shlex.quote(str(recovered_web))} ] || exit 1;;\n"
        "  *' --no-deps --force-recreate --no-build --pull never '*' web ')\n"
        f'    {shlex.quote(docker)} "$@" || exit $?\n'
        f'    touch {shlex.quote(str(recovered_web))}; exit $?;;\n'
        "esac\n"
        f'exec {shlex.quote(docker)} "$@"\n'
    )
    print("Retrying the original project after releasing the occupied port.", flush=True)
    retried = resume(dict(test_env, PATH=f"{shim}:{test_env['PATH']}"))
    assert recovered_web.is_file()
    assert "Recreating Web once" in retried.stdout
    site = "http://127.0.0.1:18080"
    assert retried.returncode == 0 and f"Luma Skill Hub: {site}" in retried.stdout
    assert hashlib.sha256(env_file.read_bytes()).hexdigest() == original
    service_ports = {"web": "80", "server": "8080", "postgres": "5432", "redis": "6379"}
    expected = {"web": 18080, "server": 18081, "postgres": 15432, "redis": 16379}
    for service, port in service_ports.items():
        binding = subprocess.check_output([
            docker, "compose", "-p", settings["COMPOSE_PROJECT_NAME"], "--env-file", ".env.release",
            "-f", "compose.release.yml", "-f", overlay, "port", service, port,
        ], cwd=target, text=True).strip()
        assert binding == f"127.0.0.1:{expected[service]}", (service, binding)
    check_login(site, settings)
    print(f"Verified failed {stage}, failed startup, unchanged configuration, loopback ports, and first administrator login.")

    if bundle:
        # Simulate one absent image and ensure that preflight lists it without attempting a pull or startup.
        offline_env = dict(test_env, PATH=f"{shim}:{test_env['PATH']}")
        web_image = release["images"]["web"]
        (shim / "docker").write_text(
            "#!/bin/sh\n"
            f'if [ "$*" = {shlex.quote(f"image inspect {web_image}")} ]; then exit 1; fi\n'
            "case \"$*\" in 'image inspect '*) cat >/dev/null;; esac\n"
            "case \" $* \" in *' pull '*|*' up '*) exit 32;; esac\n"
            f'exec {shlex.quote(docker)} "$@"\n'
        )
        missing = resume(offline_env, offline=True)
        assert missing.returncode == 1 and "stopped at check-images" in missing.stdout
        assert f"Missing local image: {web_image}" in missing.stdout
        assert "--resume --offline" in missing.stdout
        assert "Luma Skill Hub:" not in missing.stdout
        assert hashlib.sha256(env_file.read_bytes()).hexdigest() == original

        (shim / "docker").write_text(
            "#!/bin/sh\n"
            "case \" $* \" in\n"
            "  *' up '*' --pull never '*) ;;\n"
            "  *' pull '*|*' up '*) exit 32;;\n"
            "esac\n"
            f'exec {shlex.quote(docker)} "$@"\n'
        )
        offline = resume(offline_env, offline=True)
        assert offline.returncode == 0 and f"Luma Skill Hub: {site}" in offline.stdout
        assert hashlib.sha256(env_file.read_bytes()).hexdigest() == original
        check_login(site, settings)
        print("Verified offline image diagnostics, no pull, original configuration, and administrator login.")
