# CLI build and distribution

Build from the `skill-hub` directory using the Bun version in [package.json](package.json).

```sh
make cli-install lint-cli typecheck-cli test-cli build-cli
node cli/dist/index.js version
```

The package manifest retains the upstream npm identifier `@astron-team/skillhub` for compatibility. That public package is maintained by upstream. Luma packages the CLI separately in its [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases). Verify the matching `SHA256SUMS` entry, then run `npm install --global ./luma-skillhub-cli-<tag>.tgz` and check `skillhub version`. To install a source build, run `npm install --global "$PWD/cli"` from `skill-hub`, then set your own Registry with `--registry` or `SKILLHUB_REGISTRY`. Rebuild from the checked-out source to update.

Before a Luma npm release, choose a package name you control, set the repository and issue URLs in the manifest, and verify the built command, package contents and Apache-2.0 license. Publish credentials and release configuration belong to the separately authorized release.

See the [source attribution](../UPSTREAM.md) and the [Python client](../examples/python/README.md) for its separate PyPI preparation.
