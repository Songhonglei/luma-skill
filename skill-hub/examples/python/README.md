# Luma Skill Hub Python client

A small Python client for a running [Luma Skill Hub registry](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/README.md). It can search, inspect, resolve, download and submit skill packages. The registry server and Web UI are deployed separately with Docker Compose.

## Install

Use Python 3.10 or later. Install from [PyPI](https://pypi.org/project/luma-skill-hub-client/).

```sh
python3 -m pip install --upgrade luma-skill-hub-client
```

To try the current source, run `python3 -m pip install .` from the `skill-hub/examples/python` directory. For either installation, configure your registry:

```sh
export SKILLHUB_URL=https://skills.example.com
```

Point `SKILLHUB_URL` to your instance's full base URL, including any deployment path prefix. Set `SKILLHUB_TOKEN` for authenticated calls to that URL. The base URL is read-only after construction. For each additional instance, create a separate `SkillHubClient` with that instance's `base_url` and `token`. Create tokens in the console with the capabilities your task requires.

```python
from skillhub_client import SkillHubClient

client = SkillHubClient()
results = client.search(keyword="notes", size=5)
if not results["items"]:
    raise SystemExit("No matching skills. Check the registry URL and search term.")
match = results["items"][0]
version = client.resolve(match["namespace"], match["slug"])["version"]
package = client.download(match["namespace"], match["slug"], version=version)
```

To download a historical version, pass its exact version to `resolve` and `download`. The HTTP exception includes the registry's error message when available. An interrupted download preserves any existing file at the destination.

Use a `skill:submit` token with permission to publish in the target space. Call `client.whoami()` to check the identity, then `client.publish("./my-skill.zip", "global")` on the same client. The result describes the submitted version and its current status. If the deployment requires review, have another authorized account approve it after scanning and verify `PUBLISHED` in the exact version's details. See the [example script](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/examples/python/example_usage.py).

With `0.1.2` and later, the default bearer session discards browser cookies. If you supply a custom `requests.Session`, give each client a dedicated session. With `0.1.1`, use a fresh client for submission after an authenticated read to avoid HTTP 403.

## Options for Luma Skill Hub v1.7.0 and later

Client 0.2.0 adds two optional keyword arguments. Omitting them keeps the previous request format.

- `client.search("notes", mode="keyword")` uses keyword search. Use `mode="auto"` only if your query may be sent to the site's configured semantic provider. Provider charges may apply. The response includes `discovery` metadata.
- `client.publish("./my-skill.zip", "global", changelog="Add CSV support")` includes release notes (up to 2,000 characters). Scanning and review rules still apply.

## Prepare a PyPI release

The distribution is `luma-skill-hub-client` and the import is `skillhub_client`. For a future release, build and validate a source distribution and wheel from this directory.

```sh
python3 -m pip install build twine
python3 -m build
python3 -m twine check --strict dist/*
```

Install the wheel in a fresh virtual environment and follow the [client acceptance guide](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/docs/client-acceptance.md) against isolated registries. Upload the tested distributions with a dedicated publisher for this project, then reinstall the published version from PyPI to verify it. [PyPI Trusted Publishing](https://docs.pypi.org/trusted-publishers/)

The client derives from the upstream Python example documented in the [source attribution](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/UPSTREAM.md). Its Apache-2.0 license is included in the source distribution and wheel.
