"""Test script isolation and safe packaging in a disposable workspace."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import manage


class RepositoryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        scripts = root / "scripts"
        scripts.mkdir()
        settings = patch.multiple(manage, SCRIPTS=scripts, DIST=root / "dist")
        settings.start()
        self.addCleanup(settings.stop)
        manage.create("alpha", "Alpha", "https://example.com/*")

    def test_scaffold_guards(self):
        for invalid in ("../outside", ".", "/tmp/bad", "two words", "a/b"):
            with self.assertRaises(ValueError):
                manage.create(invalid, "Bad", "https://example.com/*")
        with self.assertRaises(FileExistsError):
            manage.create("alpha", "Duplicate", "https://example.com/*")
        self.assertEqual(manage.check("alpha"), "0.1.0")

    def test_release_tag(self):
        for invalid in ("alpha/v0.2.0", "beta/v0.1.0", "v0.1.0"):
            with self.assertRaises(ValueError):
                manage.build("alpha", invalid)
        self.assertFalse(manage.DIST.exists())

    def test_build_is_reproducible_and_isolated(self):
        manage.create("beta", "Beta", "https://example.org/*")
        (manage.SCRIPTS / "alpha" / "private.txt").write_text("not for release")
        manage.build("alpha", "alpha/v0.1.0")
        package = manage.DIST / "alpha" / "alpha.zip"
        first = package.read_bytes()
        manage.build("alpha")
        self.assertEqual(package.read_bytes(), first)
        self.assertFalse((manage.DIST / "beta").exists())
        with ZipFile(package) as archive:
            self.assertIsNone(archive.testzip())
            self.assertEqual(
                archive.namelist(), ["alpha.user.js", "README.md", "CHANGELOG.md"]
            )


if __name__ == "__main__":
    unittest.main()
