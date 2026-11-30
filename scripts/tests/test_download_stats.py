import importlib.util
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location(
    "download_stats", Path(__file__).resolve().parents[1] / "download-stats.py"
)
download_stats = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(download_stats)


class TestDownloadStats(unittest.TestCase):
    def test_summarize_counts_only_real_installers_and_skips_drafts(self):
        releases = [
            {
                "tag_name": "v0.1.7",
                "draft": False,
                "assets": [
                    {"name": "MorphixSetup.exe", "download_count": 40},
                    {"name": "MorphixSetup.exe.sha256", "download_count": 12},
                    {"name": "morphix-x86_64-linux.tar.gz", "download_count": 15},
                    {"name": "morphix-x86_64-linux.tar.gz.sha256", "download_count": 5},
                    {"name": "install.sh", "download_count": 30},
                ],
            },
            {
                "tag_name": "v0.1.8-draft",
                "draft": True,
                "assets": [{"name": "MorphixSetup.exe", "download_count": 99}],
            },
        ]
        summary = download_stats.summarize_releases(releases)
        self.assertEqual(
            summary["releases"],
            [{"tag": "v0.1.7", "windows": 40, "linux": 15, "total": 55}],
        )
        self.assertEqual(summary["totals"], {"windows": 40, "linux": 15, "total": 55})

    def test_summarize_handles_missing_assets_and_invalid_counts(self):
        releases = [
            {"tag_name": "v0.1.6", "draft": False},
            {
                "tag_name": "v0.1.5",
                "draft": False,
                "assets": [
                    {"name": "MorphixSetup.exe", "download_count": -3},
                    {"name": "morphix-x86_64-linux.tar.gz", "download_count": None},
                ],
            },
        ]
        summary = download_stats.summarize_releases(releases)
        self.assertEqual(summary["totals"], {"windows": 0, "linux": 0, "total": 0})

    def test_format_table_includes_tags_and_total_row(self):
        summary = {
            "releases": [{"tag": "v0.1.7", "windows": 40, "linux": 15, "total": 55}],
            "totals": {"windows": 40, "linux": 15, "total": 55},
        }
        out = download_stats.format_table(summary)
        self.assertIn("v0.1.7", out)
        self.assertIn("40", out)
        self.assertIn("15", out)
        self.assertIn("55", out)
        self.assertIn("TOTAL", out)


if __name__ == "__main__":
    unittest.main()
