#!/usr/bin/env python3
"""Verify Luma deployment sources and failure handling without starting services."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SOURCE = "https://raw.githubusercontent.com/Songhonglei/luma-skill"
FIXTURE_IMAGES = ["--server-image", "registry.example.test/luma/skillhub-server",
                  "--web-image", "registry.example.test/luma/skillhub-web"]


class RuntimeSource(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.home = self.root / "runtime"
        self.calls = self.root / "calls.jsonl"
        tools = self.root / "tools"
        tools.mkdir()
        for name, body in {
            "curl": """
url = next(arg for arg in sys.argv if '://' in arg)
name = url.rsplit('/', 1)[1]
print_call({'url': url})
destination = Path(sys.argv[sys.argv.index('-o') + 1])
if name == os.getenv('TEST_FAILED_FILE'):
    destination.write_text('incomplete')
    sys.exit(22)
destination.write_bytes((Path(os.environ['TEST_SOURCE']) / name).read_bytes())
""",
            "docker": """
print_call({'docker': sys.argv[1:]})
if sys.argv[1:3] == ['network', 'inspect']:
    sys.exit(1)
""",
        }.items():
            path = tools / name
            path.write_text("""#!/usr/bin/env python3
import json
import os
from pathlib import Path
import sys

def print_call(value):
    with open(os.environ['TEST_CALLS'], 'a') as log:
        log.write(json.dumps(value) + '\\n')
""" + body)
            path.chmod(0o755)
        self.env = {key: value for key, value in os.environ.items() if not key.startswith("SKILLHUB_")}
        self.env.update(PATH=f"{tools}{os.pathsep}{os.environ['PATH']}",
                        TEST_SOURCE=str(ROOT), TEST_CALLS=str(self.calls))

    def run_runtime(self, *args, env=None, success=True):
        result = subprocess.run(
            ["sh", str(ROOT / "scripts/runtime.sh"), args[0], "--home", str(self.home), *args[1:]],
            env=self.env | (env or {}), text=True, capture_output=True, timeout=30,
        )
        self.assertEqual(result.returncode == 0, success, result.stderr)
        return result

    def events(self):
        return [json.loads(line) for line in self.calls.read_text().splitlines()] if self.calls.exists() else []

    def test_builds_checkout_before_starting_database_without_downloading_configs(self):
        self.run_runtime("up")
        events = self.events()
        self.assertFalse(any("url" in event for event in events))
        args = [event["docker"] for event in events]
        commands = [values[-3:] for values in args]
        self.assertLess(commands.index(["build", "server", "web"]), commands.index(["up", "-d", "postgres"]))
        self.assertIn(str(ROOT / "compose.luma.yml"), args[commands.index(["build", "server", "web"])])

    def test_mirror_reuses_one_luma_ref_for_core_and_optional_files(self):
        self.run_runtime("analytics-enable", "--upstream", "http://analytics.example.test", "--website-id", "8ed32d9e-b297-487b-be59-9b50ba6c8cd4",
                         "--ref", "pinned-commit", "--mirror-registry", "registry.example.test/luma")
        urls = {event["url"] for event in self.events() if "url" in event}
        self.assertTrue(urls)
        self.assertTrue(all(url.startswith(f"{SOURCE}/pinned-commit/skill-hub/") for url in urls))
        self.assertTrue(any(url.endswith("compose.release.analytics.yml") for url in urls))

    def test_standalone_source_requires_prebuilt_application_images(self):
        result = self.run_runtime("up", "--ref", "pinned-commit", success=False)
        self.assertIn("supply both Luma application image repositories", result.stderr)
        self.assertFalse(any(event.get("docker", [])[-3:] == ["up", "-d", "postgres"] for event in self.events()))
        self.run_runtime("up", "--ref", "pinned-commit", *FIXTURE_IMAGES)
        self.assertFalse(any(event.get("docker", [])[-3:] == ["build", "server", "web"] for event in self.events()))

    def test_failed_optional_download_keeps_previous_file(self):
        flags = ("analytics-enable", "--upstream", "http://analytics.example.test", "--website-id", "8ed32d9e-b297-487b-be59-9b50ba6c8cd4", "--ref", "pinned")
        self.run_runtime(*flags)
        config = self.home / "compose.release.analytics.yml"
        original = config.read_bytes()
        self.run_runtime(*flags, env={"TEST_FAILED_FILE": config.name}, success=False)
        self.assertEqual(config.read_bytes(), original)
        self.assertFalse(config.with_suffix(".yml.tmp").exists())


if __name__ == "__main__":
    unittest.main()
