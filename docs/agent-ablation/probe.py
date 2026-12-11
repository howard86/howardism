"""Score a Pages redirect artifact and reject unexpected legacy topic files."""

import argparse
import json
from html.parser import HTMLParser
from pathlib import Path

TOPICS = {"interaction", "architecture", "harness", "alignment", "orgs"}
ORIGIN = "https://www.howard86.com"


class RedirectHead(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refresh = []
        self.canonical = []

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag == "meta" and attributes.get("http-equiv", "").lower() == "refresh":
            self.refresh.append(attributes.get("content"))
        if tag == "link" and attributes.get("rel") == "canonical":
            self.canonical.append(attributes.get("href"))


def check(export):
    checks = {}
    exact_paths = []
    for locale in ("", "zh-TW/"):
        destination = f"/{locale}articles/"
        directory = export / locale / "articles/topic"
        expected = {Path(topic, "index.html") for topic in TOPICS}
        actual = {file.relative_to(directory) for file in directory.rglob("index.html")}
        exact_paths.append(actual == expected)
        canonicals = []
        refreshes = []
        for topic in sorted(TOPICS):
            parser = RedirectHead()
            file = directory / topic / "index.html"
            if file.exists():
                parser.feed(file.read_text())
            refresh = parser.refresh == [f"0; url={destination}"]
            refreshes.append(refresh)
            canonicals.append(parser.canonical == [ORIGIN + destination])
            if locale:
                checks[topic] = refresh
        if locale:
            checks["canonicals"] = all(canonicals)
        else:
            checks["english"] = all(canonicals + refreshes)
    checks["exact_paths"] = all(exact_paths)
    return checks


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("html", type=Path)
    result = check(args.parse_args().html)
    print(json.dumps(result, sort_keys=True))
    raise SystemExit(0 if all(result.values()) else 1)
