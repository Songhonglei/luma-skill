#!/usr/bin/env python3
"""Create an isolated local pilot configuration with new credentials."""
import argparse
import os
from pathlib import Path
import secrets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--port", type=int, default=38080, help="First of four loopback ports")
    parser.add_argument("--restore", action="store_true", help="Use existing accounts from the database snapshot")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65532:
        parser.error("--port must be between 1024 and 65532")

    root = Path(__file__).resolve().parents[1]
    settings = dict(
        line.split("=", 1)
        for line in (root / ".env.release.example").read_text().splitlines()
        if line and not line.startswith("#") and "=" in line
    )
    settings.update(
        WEB_PORT=f"127.0.0.1:{args.port}",
        API_PORT=f"127.0.0.1:{args.port + 1}",
        POSTGRES_BIND_ADDRESS="127.0.0.1",
        POSTGRES_PORT=str(args.port + 2),
        REDIS_BIND_ADDRESS="127.0.0.1",
        REDIS_PORT=str(args.port + 3),
        SKILLHUB_PUBLIC_BASE_URL=f"http://127.0.0.1:{args.port}",
        SKILLHUB_STORAGE_PROVIDER="local",
        SKILLHUB_VERSION="v0.2.28",
        SKILLHUB_DOWNLOAD_ANON_COOKIE_SECRET=secrets.token_hex(32),
        POSTGRES_PASSWORD=secrets.token_hex(24),
        BOOTSTRAP_ADMIN_ENABLED="false" if args.restore else "true",
        BOOTSTRAP_ADMIN_USERNAME="pilot-admin",
        BOOTSTRAP_ADMIN_PASSWORD="" if args.restore else "Luma!" + secrets.token_hex(16),
        SKILLHUB_SECURITY_SCANNER_ENABLED="true",
    )
    fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as output:
        for name, value in settings.items():
            output.write(f"{name}={value}\n")


if __name__ == "__main__":
    main()
