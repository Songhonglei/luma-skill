from email.message import Message
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import requests
from requests.cookies import MockRequest, MockResponse

from skillhub_client import SkillHubClient


class ReleaseOptionsTest(unittest.TestCase):
    def setUp(self):
        self.session = Mock()
        self.client = SkillHubClient("https://skills.example.com", session=self.session)

    def test_search_mode_is_opt_in(self):
        self.client.search("notes", "team", 1, 5)
        self.assertEqual(self.session.get.call_args.kwargs["params"],
                         {"q": "notes", "namespace": "team", "page": 1, "size": 5})
        for mode in ("keyword", "auto"):
            self.client.search("notes", mode=mode)
            self.assertEqual(self.session.get.call_args.kwargs["params"]["mode"], mode)
        with self.assertRaises(ValueError):
            self.client.search("notes", mode="invalid")
        self.assertEqual(self.session.get.call_count, 3)

    def test_optional_release_notes(self):
        with TemporaryDirectory() as directory:
            package = Path(directory) / "skill.zip"
            package.write_bytes(b"fixture")
            for notes in (None, " ", "  更新说明  "):
                self.client.publish(str(package), "global", visibility="PRIVATE", changelog=notes)
                expected = {"visibility": "PRIVATE"}
                if notes and notes.strip():
                    expected["changelog"] = "更新说明"
                self.assertEqual(self.session.post.call_args.kwargs["data"], expected)


class RegistryCredentialsTest(unittest.TestCase):
    def search_request(self, environment, **client_options):
        session = Mock()
        with patch.dict(os.environ, environment, clear=True):
            SkillHubClient(session=session, **client_options).search()
        url = session.get.call_args.args[0]
        headers = session.get.call_args.kwargs["headers"]
        return url, headers

    def test_environment_token_is_used_for_its_registry(self):
        url = "https://skills.example.com/primary"
        environment = {"SKILLHUB_URL": url + "/", "SKILLHUB_TOKEN": "fixture-token"}
        for options in ({}, {"base_url": url}):
            with self.subTest(options=options):
                self.assertEqual(
                    self.search_request(environment, **options),
                    (url + "/api/web/skills", {"Authorization": "Bearer fixture-token"}),
                )

    def test_environment_token_is_excluded_for_other_registries(self):
        environment = {
            "SKILLHUB_URL": "https://skills.example.com/primary",
            "SKILLHUB_TOKEN": "fixture-token",
        }
        for url in ("https://other.example.com", "https://skills.example.com/secondary"):
            with self.subTest(url=url):
                self.assertEqual(
                    self.search_request(environment, base_url=url),
                    (url + "/api/web/skills", {}),
                )

    def test_environment_token_requires_a_configured_registry(self):
        url = "https://skills.example.com"
        self.assertEqual(
            self.search_request({"SKILLHUB_TOKEN": "fixture-token"}, base_url=url),
            (url + "/api/web/skills", {}),
        )

    def test_explicit_token_takes_precedence(self):
        url = "https://other.example.com"
        self.assertEqual(
            self.search_request(
                {"SKILLHUB_URL": "https://skills.example.com", "SKILLHUB_TOKEN": "fixture-token"},
                base_url=url,
                token="explicit-token",
            ),
            (url + "/api/web/skills", {"Authorization": "Bearer explicit-token"}),
        )

    def test_authenticated_client_cannot_be_repointed(self):
        for new_url in ("https://other.example.com", "https://skills.example.com/secondary"):
            with self.subTest(new_url=new_url):
                session = Mock()
                url = "https://skills.example.com/primary"
                client = SkillHubClient(url, token="fixture-token", session=session)
                with self.assertRaises(AttributeError):
                    client.base_url = new_url
                self.assertEqual(client.base_url, url)
                session.get.assert_not_called()

    def test_only_default_bearer_session_rejects_browser_cookies(self):
        url = "https://skills.example.com"
        request = MockRequest(requests.Request("GET", url).prepare())
        headers = Message()
        headers["Set-Cookie"] = "SESSION=fixture-session; Path=/; Secure"
        with patch.dict(os.environ, {}, clear=True):
            clients = (
                (SkillHubClient(url, token="fixture-token"), False),
                (SkillHubClient(url), True),
                (SkillHubClient(url, token="fixture-token", session=requests.Session()), True),
            )
        for client, persists_cookie in clients:
            with self.subTest(persists_cookie=persists_cookie):
                client.session.cookies.extract_cookies(MockResponse(headers), request)
                prepared = client.session.prepare_request(requests.Request("POST", url))
                self.assertEqual("Cookie" in prepared.headers, persists_cookie)


class DownloadTest(unittest.TestCase):
    def setUp(self):
        self.session = Mock()
        self.client = SkillHubClient("https://skills.example.com", session=self.session)
        self.response = requests.Response()
        self.response.url = self.client.base_url
        self.response._content = b""
        self.response._content_consumed = True
        self.session.get.return_value = self.response

    def test_missing_version_exposes_server_error_for_resolve_and_download(self):
        self.response.status_code = 400
        self.response.headers["Content-Type"] = "application/json"
        message = "Version not found: 9.9.9"
        self.response._content = json.dumps({"code": 400, "msg": message}).encode()
        with TemporaryDirectory() as directory:
            target = Path(directory) / "skill.zip"
            for call in (
                lambda: self.client.resolve("global", "skill", "9.9.9"),
                lambda: self.client.download("global", "skill", "9.9.9", target),
            ):
                with self.assertRaisesRegex(requests.HTTPError, message) as raised:
                    call()
                self.assertEqual(raised.exception.response.status_code, 400)
                self.assertEqual(raised.exception.response.json()["msg"], message)
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_invalid_json_preserves_http_error(self):
        self.response.status_code = 502
        self.response.headers["Content-Type"] = "application/json"
        self.response._content = b"invalid JSON"
        with self.assertRaisesRegex(requests.HTTPError, "502"):
            self.client.resolve("global", "skill")

    def test_interrupted_download_preserves_original_and_removes_partial_file(self):
        self.response.status_code = 200

        def interrupted_stream(chunk_size):
            yield b"partial bytes"
            raise requests.exceptions.ChunkedEncodingError("connection dropped")

        with TemporaryDirectory() as directory:
            target = Path(directory) / "skill.zip"
            target.write_bytes(b"original package")
            with patch.object(self.response, "iter_content", interrupted_stream):
                with self.assertRaises(requests.exceptions.ChunkedEncodingError):
                    self.client.download("global", "skill", dest=target)
            self.assertEqual(target.read_bytes(), b"original package")
            self.assertEqual(list(Path(directory).iterdir()), [target])

    def test_successful_download_replaces_original(self):
        self.response.status_code = 200
        self.response._content = b"replacement package"
        with TemporaryDirectory() as directory:
            target = Path(directory) / "skill.zip"
            target.write_bytes(b"original package")
            self.assertEqual(self.client.download("global", "skill", dest=target), target)
            self.assertEqual(target.read_bytes(), b"replacement package")
            self.assertEqual(list(Path(directory).iterdir()), [target])


if __name__ == "__main__":
    unittest.main()
