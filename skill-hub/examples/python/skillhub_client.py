"""Python client for a self-hosted Luma Skill Hub registry."""

from __future__ import annotations

from http.cookiejar import DefaultCookiePolicy
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any, Dict, Optional

import requests


class SkillHubError(RuntimeError):
    """Raised when the API returns a non-zero business code."""

    def __init__(self, code: Any, message: str, request_id: Optional[str] = None):
        self.code = code
        self.request_id = request_id
        super().__init__(f"SkillHub API error {code}: {message}"
                         + (f" (requestId={request_id})" if request_id else ""))


class SkillHubClient:
    """Thin wrapper over the SkillHub REST API.

    Args:
        base_url: Registry base URL, e.g. ``https://skill.example.com``.
        token: Optional API token for authenticated calls (Bearer).
        timeout: Per-request timeout in seconds.
        session: Optional pre-configured ``requests.Session``.
    """

    def __init__(
        self,
        base_url: Optional[str] = None,
        token: Optional[str] = None,
        timeout: int = 30,
        session: Optional[requests.Session] = None,
    ):
        configured_url = (os.environ.get("SKILLHUB_URL") or "").strip().rstrip("/")
        base_url = (base_url or configured_url).strip().rstrip("/")
        if not base_url:
            raise ValueError(
                "base_url is required (pass it explicitly or set SKILLHUB_URL)"
            )
        self._base_url = base_url
        self.token = token
        if not self.token and self.base_url == configured_url:
            self.token = os.environ.get("SKILLHUB_TOKEN")
        self.timeout = timeout
        self.session = session if session is not None else requests.Session()
        if session is None and self.token:
            # Keep bearer requests stateless even when the registry issues a browser session.
            self.session.cookies.set_policy(DefaultCookiePolicy(allowed_domains=()))

    @property
    def base_url(self) -> str:
        """The registry bound to this client. Create another client to change it."""
        return self._base_url

    # -- internals -------------------------------------------------------

    def _headers(self, extra: Optional[Dict[str, str]] = None) -> Dict[str, str]:
        headers: Dict[str, str] = {}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        if extra:
            headers.update(extra)
        return headers

    def _url(self, path: str) -> str:
        return f"{self.base_url}{path}"

    @staticmethod
    def _raise_for_status(resp: requests.Response) -> None:
        try:
            resp.raise_for_status()
        except requests.HTTPError as error:
            if "json" in resp.headers.get("Content-Type", "").lower():
                try:
                    payload = resp.json()
                except (ValueError, requests.RequestException):
                    payload = None
                message = payload.get("msg") if isinstance(payload, dict) else None
                if isinstance(message, str) and message.strip():
                    error.args = (f"HTTP {resp.status_code}: {message.strip()}",)
            raise

    def _unwrap(self, resp: requests.Response) -> Any:
        """Return the payload, unwrapping the ``{code,msg,data}`` envelope.

        Native ``/api/v1`` endpoints wrap responses in a unified envelope,
        while the CLI-compat endpoints return the object directly. This
        handles both.
        """
        self._raise_for_status(resp)
        payload = resp.json()
        if isinstance(payload, dict) and "code" in payload and "data" in payload:
            if payload.get("code") not in (0, None):
                raise SkillHubError(
                    payload.get("code"), payload.get("msg", ""), payload.get("requestId")
                )
            return payload["data"]
        return payload

    # -- public API ------------------------------------------------------

    def search(
        self,
        keyword: Optional[str] = None,
        namespace: Optional[str] = None,
        page: int = 0,
        size: int = 20,
        *,
        mode: Optional[str] = None,
    ) -> Any:
        """Search visible skills. On v1.7+, auto may use the site's semantic provider."""
        if mode not in (None, "keyword", "auto"):
            raise ValueError("mode must be 'keyword', 'auto', or None")
        params = {"q": keyword, "namespace": namespace, "page": page, "size": size, "mode": mode}
        params = {k: v for k, v in params.items() if v is not None}
        return self._unwrap(
            self.session.get(
                self._url("/api/web/skills"),
                params=params,
                headers=self._headers(),
                timeout=self.timeout,
            )
        )

    def get_skill(self, namespace: str, slug: str) -> Any:
        """Fetch a single skill's detail."""
        return self._unwrap(
            self.session.get(
                self._url(f"/api/v1/skills/{namespace}/{slug}"),
                headers=self._headers(),
                timeout=self.timeout,
            )
        )

    def list_versions(self, namespace: str, slug: str) -> Any:
        """List all versions of a skill."""
        return self._unwrap(
            self.session.get(
                self._url(f"/api/v1/skills/{namespace}/{slug}/versions"),
                headers=self._headers(),
                timeout=self.timeout,
            )
        )

    def resolve(
        self,
        namespace: str,
        slug: str,
        version: Optional[str] = None,
        tag: Optional[str] = None,
    ) -> Any:
        """Resolve a version constraint / tag to a concrete version."""
        params = {"version": version, "tag": tag}
        params = {k: v for k, v in params.items() if v is not None}
        return self._unwrap(
            self.session.get(
                self._url(f"/api/v1/skills/{namespace}/{slug}/resolve"),
                params=params,
                headers=self._headers(),
                timeout=self.timeout,
            )
        )

    def download(
        self,
        namespace: str,
        slug: str,
        version: Optional[str] = None,
        dest: Optional[str] = None,
    ) -> str:
        """Download a skill package (zip). Returns the written file path.

        If ``version`` is omitted the ``latest`` package is downloaded. If
        ``dest`` is omitted a file named ``{slug}-{version}.zip`` (or
        ``{slug}.zip``) is written to the current directory.
        The destination is replaced only after the download completes.
        """
        if version:
            path = f"/api/v1/skills/{namespace}/{slug}/versions/{version}/download"
        else:
            path = f"/api/v1/skills/{namespace}/{slug}/download"
        if dest is None:
            dest = f"{slug}-{version}.zip" if version else f"{slug}.zip"
        destination = Path(dest)
        with self.session.get(
            self._url(path), headers=self._headers(), timeout=self.timeout, stream=True
        ) as resp:
            self._raise_for_status(resp)
            temporary = None
            try:
                with NamedTemporaryFile(dir=destination.parent, suffix=".part", delete=False) as fh:
                    temporary = Path(fh.name)
                    for chunk in resp.iter_content(chunk_size=8192):
                        if chunk:
                            fh.write(chunk)
                os.replace(temporary, destination)
            finally:
                if temporary is not None:
                    temporary.unlink(missing_ok=True)
        return dest

    # -- authenticated API ----------------------------------------------

    def whoami(self) -> Any:
        """Return the authenticated principal (requires a token)."""
        return self._unwrap(
            self.session.get(
                self._url("/api/cli/v1/auth/whoami"),
                headers=self._headers(),
                timeout=self.timeout,
            )
        )

    def publish(
        self, zip_path: str, namespace: str, request_id: Optional[str] = None, *,
        visibility: str = "PUBLIC",
        changelog: Optional[str] = None,
    ) -> Any:
        """Submit a ZIP to the registry and return the current submission state.

        The request ID correlates logs. Follow the registry’s scanning and
        review workflow to determine when the version is available.
        """
        extra = {"X-Request-Id": request_id} if request_id else None
        with open(zip_path, "rb") as fh:
            files = {"file": (os.path.basename(zip_path), fh, "application/zip")}
            data = {"visibility": visibility}
            if changelog and changelog.strip():
                data["changelog"] = changelog.strip()
            return self._unwrap(
                self.session.post(
                    self._url(f"/api/cli/v1/skills/{namespace}/publish"),
                    files=files,
                    data=data,
                    headers=self._headers(extra),
                    timeout=self.timeout,
                )
            )

    def star(self, namespace: str, slug: str) -> Any:
        """Star a skill. Requires a token."""
        skill_id = self.get_skill(namespace, slug)["id"]
        return self._unwrap(
            self.session.put(
                self._url(f"/api/v1/skills/{skill_id}/star"),
                headers=self._headers(),
                timeout=self.timeout,
            )
        )

    def rate(self, namespace: str, slug: str, score: int) -> Any:
        """Rate a skill from 1 to 5. Requires a token."""
        if not 1 <= score <= 5:
            raise ValueError("score must be between 1 and 5")
        skill_id = self.get_skill(namespace, slug)["id"]
        return self._unwrap(
            self.session.put(
                self._url(f"/api/v1/skills/{skill_id}/rating"),
                json={"score": score},
                headers=self._headers(),
                timeout=self.timeout,
            )
        )
