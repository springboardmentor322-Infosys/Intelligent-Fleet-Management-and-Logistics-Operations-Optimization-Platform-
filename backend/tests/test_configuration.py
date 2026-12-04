import os
import unittest
from unittest.mock import patch

from app.config import DEFAULT_CORS_ORIGINS, get_cors_origins


class ConfigurationTests(unittest.TestCase):
    def test_cors_origins_default_to_existing_local_frontend_addresses(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(get_cors_origins(), list(DEFAULT_CORS_ORIGINS))

    def test_cors_origins_read_environment_and_normalize_entries(self):
        with patch.dict(
            os.environ,
            {"CORS_ORIGINS": " https://fleet.example, https://fleet.example/ "},
            clear=True,
        ):
            self.assertEqual(get_cors_origins(), ["https://fleet.example"])

    def test_cors_origins_reject_wildcards_and_non_origin_urls(self):
        for value in ("*", "https://fleet.example/app"):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    get_cors_origins(value)


if __name__ == "__main__":
    unittest.main()
