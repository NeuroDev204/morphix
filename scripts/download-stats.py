#!/usr/bin/env python3
"""Summarize Morphix GitHub Releases download counts by version and OS."""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

WINDOWS_ASSET = "MorphixSetup.exe"
LINUX_ASSET = "morphix-x86_64-linux.tar.gz"
DEFAULT_REPO = "NeuroDev204/morphix"


def _safe_count(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        return 0
    return max(0, value)


def summarize_releases(releases: list[dict]) -> dict:
    """Count Windows (.exe) and Linux (.tar.gz) downloads for non-draft releases."""
    rows: list[dict] = []
    total_win = 0
    total_linux = 0

    for rel in releases:
        if rel.get("draft"):
            continue
        win = 0
        linux = 0
        for asset in rel.get("assets") or []:
            name = asset.get("name")
            if name == WINDOWS_ASSET:
                win += _safe_count(asset.get("download_count"))
            elif name == LINUX_ASSET:
                linux += _safe_count(asset.get("download_count"))
        row_total = win + linux
        rows.append(
            {
                "tag": str(rel.get("tag_name") or "unknown"),
                "windows": win,
                "linux": linux,
                "total": row_total,
            }
        )
        total_win += win
        total_linux += linux

    return {
        "releases": rows,
        "totals": {
            "windows": total_win,
            "linux": total_linux,
            "total": total_win + total_linux,
        },
    }


def format_table(summary: dict) -> str:
    """Format release download counts as an aligned plain-text table."""
    rows = summary.get("releases") or []
    totals = summary.get("totals") or {"windows": 0, "linux": 0, "total": 0}
    tag_width = max([len("Release"), len("TOTAL"), *(len(r["tag"]) for r in rows)])
    header = f"{'Release':<{tag_width}}  {'Windows':>8}  {'Linux':>8}  {'Total':>8}"
    sep = "-" * len(header)
    lines = [header, sep]
    for r in rows:
        lines.append(
            f"{r['tag']:<{tag_width}}  {r['windows']:>8}  {r['linux']:>8}  {r['total']:>8}"
        )
    lines.append(sep)
    lines.append(
        f"{'TOTAL':<{tag_width}}  {totals['windows']:>8}  {totals['linux']:>8}  {totals['total']:>8}"
    )
    return "\n".join(lines)


def fetch_releases(repo: str = DEFAULT_REPO, token: str | None = None) -> list[dict]:
    """Fetch releases JSON list from GitHub API."""
    url = f"https://api.github.com/repos/{repo}/releases?per_page=100"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "morphix-stats",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if not isinstance(data, list):
        raise ValueError("Unexpected GitHub API payload: expected list of releases")
    return data


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Show Morphix GitHub release download stats.")
    parser.add_argument("--repo", default=DEFAULT_REPO, help=f"GitHub owner/repo (default: {DEFAULT_REPO})")
    parser.add_argument("--json", action="store_true", help="Output raw JSON summary")
    args = parser.parse_args(argv)

    token = os.environ.get("GITHUB_TOKEN") or None
    try:
        releases = fetch_releases(repo=args.repo, token=token)
    except urllib.error.HTTPError as exc:
        print(f"GitHub API HTTP error {exc.code}: {exc.reason}", file=sys.stderr)
        return 1
    except (urllib.error.URLError, ValueError, json.JSONDecodeError) as exc:
        print(f"Failed to fetch release stats: {exc}", file=sys.stderr)
        return 1

    summary = summarize_releases(releases)
    if args.json:
        print(json.dumps(summary, indent=2))
    else:
        print(format_table(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
