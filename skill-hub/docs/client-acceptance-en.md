# Client setup and acceptance

[简体中文](client-acceptance.md) · **English**

Start with an accessible Luma instance and a public test skill. Publish at least two versions with different contents. Record the skill coordinate, the current and historical versions, and the SHA-256 of every file in each version's ZIP. Use a separate private skill to check permissions. Use dedicated installation directories, configuration, and test credentials.

| Client | Setup | What to verify |
| --- | --- | --- |
| Luma CLI | [CLI guide](skillhub/en/guide/cli.md) | Save the instance URL and confirm a new process can search. Install an exact historical version and check the inventory and files. |
| Python | [Python client](../examples/python/README.md) | Install the release in an isolated virtual environment. Search, resolve, and download an exact version. Verify anonymous denial and token isolation between instances. |
| ClawHub CLI | [OpenClaw integration](openclaw-integration-en.md) | Set the instance explicitly. Search, inspect, and install the current version. Use Luma CLI for historical versions. |
| DeepSeek Harness | [DSH integration](dsh-integration-en.md) · [plugin build](../plugins/dsh/README.md) | Use a plugin built from Luma in an isolated profile. Verify the disconnected default, saved settings, host restart, and actual installation. |

## Luma CLI

For the `v1.5.2` baseline, download `luma-skillhub-cli-v1.5.2.tgz` from the [release](https://github.com/Songhonglei/luma-skill/releases/tag/v1.5.2) and verify and install it using the [fixed-version guide](fixed-release-en.md). This archive contains CLI `0.3.3`. Use the matching bundle when testing a different release. Replace the example instance, skill, and version below with your own values.

CLI `0.3.4` and later show `--version` in `skillhub install --help`. For `0.3.3`, run `skillhub help install`. Check the inventory after installation and compare the files with the ZIP for the target version.

```sh
skillhub version --json
skillhub onboard --registry https://skills.example.com/hub --json
skillhub search example-skill --json
skillhub install @global/example-skill --version 1.0.0 --dir ./luma-check --json
skillhub list --dir ./luma-check --json
```

Run the last three commands in new processes. Check the version and path reported by `list`, and compare the files with the historical ZIP. In a separate empty directory, try an exact version that does not exist. Verify a nonzero exit and an empty directory. In automation, set `SKILLHUB_TOKEN` alongside the matching `SKILLHUB_REGISTRY`. With several instances, verify the effective identity on each and confirm that a switch never reuses the previous instance's credential.

For CLI `0.3.5` and later, install another copy under `./luma-check-backup`. Verify that relative and absolute filters return only the selected directory. Edit a test file and check for `modified`, then move the entry file aside and check for `missing`. A legacy install without a file baseline should report `unverified`. Check that the inventory and unrelated directories are intact. Install at both project and user scope in the intended Agent and verify that it discovers and uses the skill.

## Python

Install the candidate wheel or a specific PyPI version in an isolated virtual environment. Check the distribution name `luma-skill-hub-client` and the import name `skillhub_client`. Use the [Python client example](../examples/python/README.md) with an exact historical version and verify the downloaded ZIP's SHA-256. Try resolving and downloading a nonexistent exact version. The exception should include the server's error, and the download should write no file. Verify that a private skill is readable by its owner and denied to anonymous callers and calls without that instance's credential.

Create one client per instance. Set `SKILLHUB_URL` to the full base URL, including any path prefix, and use `SKILLHUB_TOKEN` only with that URL. Verify that the second instance denies private skill access before supplying its token, then use its own token and read the skill back. To test submission, use an account with `skill:submit` and the required space permissions. Call `whoami()` and submit on the same client. If review is required, have another authorized account approve it, then check that the exact version has status `PUBLISHED`. In version `0.1.1`, reusing the client can return HTTP 403. Use a fresh client to submit with that version.

## ClawHub CLI

Run `search`, `inspect`, and `install` without `--version` using `npx clawhub@0.23.3`. Pass `--registry` on each invocation and install into a temporary working directory. Compare local files with the current version's ZIP. Inspecting or installing with `--version` can return HTTP 401. Direct lookups with a read-only credential can also return HTTP 404. Use Luma CLI for exact historical versions, and Luma CLI or the Web UI to publish.

## DeepSeek Harness

Independent testing used host Web `0.2.1-rc.3` and plugin `0.6.4` built from Luma source. Follow the [plugin instructions](../plugins/dsh/README.md) to build and install the local archive into an isolated profile with a dedicated workspace. Select **Continue** on the first preview. Press Esc if the model onboarding prompt appears.

1. Open **Plugins → @astron-team/skillhub-dsh → SkillHub Settings → Skill Source**. Verify that it is disconnected by default. Add the Luma base URL and save.
2. Leave the screen and reopen settings to verify the URL. Fully exit the host, reopen it with the same profile, and verify the URL again.
3. Search for the public test skill in **Skill Center**. Open it and choose **Install → This project only → Install to this project**. Check the version and installation record in **My Skills**, then compare the files with the ZIP downloaded from the registry.

Also run the anonymous registry probe to check search, resolution, documentation, and archive fingerprints. Anonymous denial of security review endpoints is expected.

## Record results

Record client version and source, Luma build, operating system, read and write paths, exit codes, and sanitized output. Report each check as passed, failed, blocked, or skipped. Track DSH plugin loading, registry probes, actual installation, and model execution individually. Clean up the credentials and resources created for the test.
