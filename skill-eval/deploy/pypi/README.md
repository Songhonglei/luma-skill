# Luma Skill Eval

Self-host a Skill evaluation center with a built-in Worker and PostgreSQL. Compare revisions, inspect failed cases and review the evidence for each verdict.

## Start the workbench

Install Docker with Compose v2 and Python 3.11 or newer. In a fresh virtual environment run

```sh
python3 -m pip install open-skill-eval
open-skill-eval init eval-workbench
cd eval-workbench
docker compose up -d --wait
```

Open http://127.0.0.1:8765 and set the administrator password. The installer writes a Compose file with pinned center and Worker images and the required seccomp profile. Docker pulls the images on first launch. Use a separate Compose project name with `docker compose -p NAME` if you already run another instance.

Sign in on the built-in Worker with `docker compose exec worker codex login --device-auth`. Set the model in Settings. Connection checks, generation and evaluations call the model and may incur charges. Only run trusted Skills and scripts. Stop with `docker compose down` to retain data volumes.

## Optional standalone Worker

On macOS arm64 or Linux x86_64 with Python venv, pip, Node.js 22+ and npm, run

```sh
open-skill-eval install-worker eval-worker --install-codex
./eval-worker/start-worker --help
```

Use a new directory. Installation downloads pinned tools and dependencies. Follow the pairing instructions in Settings. Remote pairing requires HTTPS. Native Linux model evaluation remains unverified.

[Project guide](https://github.com/Songhonglei/luma-skill/tree/main/skill-eval) · [Release downloads](https://github.com/Songhonglei/luma-skill/releases)
