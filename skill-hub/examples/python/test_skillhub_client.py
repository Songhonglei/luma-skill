from email.message import Message
import os
import unittest
from unittest.mock import Mock, patch

import requests
from requests.cookies import MockRequest, MockResponse

from skillhub_client import SkillHubClient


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


if __name__ == "__main__":
    unittest.main()
