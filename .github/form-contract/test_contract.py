"""Local-only FORM contract checks; never runs a workflow or contacts GitHub."""

import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import unittest
from urllib.parse import unquote
import uuid

import yaml

PARSER_SHA = "cb7e2e4e5da701aad0e23e718bc4c91d442ca8ba"
PINS = {
    "labview-icon-editor": ("63cbb6ede12fd3f09ad20b295fd37ade3f24d8ce", "Test/Manual Tests", 33),
    "actor-framework": ("0ba286364d9e4544d90c7ba0c134d0626fe90e1e", "Documentation/Test Plan", 9),
}
ROOT = Path(__file__).resolve().parents[2]
FORMS = Path(".github") / "ISSUE_TEMPLATE"
CONTRACT = Path(".github") / "form-contract"


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])


def load(root, name):
    return yaml.safe_load((root / FORMS / name).read_text(encoding="utf-8"))


def fields(form):
    return {item["id"]: item for item in form["body"] if "id" in item}


def rows(form):
    text = next(item["attributes"]["value"] for item in form["body"] if item["type"] == "markdown")
    return [tuple(cell.strip() for cell in line.strip("|").split("|"))
            for line in text.splitlines() if "[View](" in line]


def repository(form):
    link = rows(form)[0][2]
    return next(repo for repo in PINS if f"/{repo}/blob/" in link)


def minutes(cell):
    value = cell.strip().strip("*")
    if value == "TBD":
        return None
    if not re.fullmatch(r"[1-9]\d* Min", value):
        raise ValueError(f"Unknown estimate: {cell!r}")
    return int(value.split()[0])


def parse(root, template, body):
    output = root / CONTRACT / f".parser-output-{uuid.uuid4().hex}"
    output.touch()
    # Pass no credential-bearing environment to the local action bundle.
    env = {key: value for key, value in os.environ.items()
           if key.upper() in {"PATH", "SYSTEMROOT", "WINDIR"}}
    env.update({"INPUT_BODY": body, "INPUT_ISSUE-FORM-TEMPLATE": template,
                "INPUT_WORKSPACE": str(root), "GITHUB_OUTPUT": str(output)})
    try:
        result = subprocess.run(["node", str(PARSER / "dist" / "index.js")],
                                env=env, capture_output=True, text=True, encoding="utf-8", timeout=30)
        if result.returncode:
            raise AssertionError(result.stdout + result.stderr)
        lines = iter(output.read_text(encoding="utf-8").splitlines())
        values = {}
        for line in lines:
            key, delimiter = line.split("<<", 1)
            content = []
            for line in lines:
                if line == delimiter:
                    break
                content.append(line)
            values[key] = "\n".join(content)
        return values
    finally:
        output.unlink()


class FormContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        assert git(PARSER, "rev-parse", "HEAD").decode().strip() == PARSER_SHA
        git(PARSER, "diff", "--exit-code", PARSER_SHA, "--", "dist/index.js")
        cls.form = load(ROOT, "manual-test-report.yml")
        cls.repo = repository(cls.form)
        cls.pin, cls.procedures, cls.count = PINS[cls.repo]

    def test_paired_forms_and_config(self):
        left, right = copy.deepcopy(self.form), load(PEER, "manual-test-report.yml")
        for form in (left, right):
            fields(form)["test_id"]["attributes"]["options"] = []
            next(item for item in form["body"] if item["type"] == "markdown")["attributes"]["value"] = ""
        self.assertEqual(left, right, "Only test options/reference table may differ")
        self.assertEqual(load(ROOT, "drs-finding.yml"), load(PEER, "drs-finding.yml"))
        for root in (ROOT, PEER):
            config = load(root, "config.yml")
            for entry in config["issue_templates"]:
                self.assertEqual(Path(entry["path"]).suffix, ".yml")
                form = load(root, entry["path"])
                labels = form["labels"]
                labels = labels if isinstance(labels, list) else labels.split(",")
                self.assertEqual([label.casefold() for label in entry["labels"]],
                                 [label.strip().casefold() for label in labels])
                ids = [item["id"] for item in form["body"] if "id" in item]
                self.assertEqual(len(ids), len(set(ids)))
            for file in (root / FORMS).glob("*.yml"):
                text = file.read_text(encoding="utf-8")
                for url in re.findall(r"https://github\.com/[^)\s]+", text):
                    self.assertTrue(url.startswith("https://github.com/labview-benchmark-actor-plugins/"), url)
            docs = next(item["url"] for item in config["contact_links"] if "Docs" in item["name"])
            repo = repository(load(root, "manual-test-report.yml"))
            self.assertIn(f"/{repo}/blob/{PINS[repo][0]}/README.md", docs)

    def test_catalogue_links_estimates_and_frozen_source(self):
        entries = rows(self.form)
        self.assertEqual(len(entries), self.count)
        self.assertEqual([row[0] for row in entries], fields(self.form)["test_id"]["attributes"]["options"])
        paths = []
        for title, estimate, link in entries:
            prefix = f"[View](https://github.com/labview-benchmark-actor-plugins/{self.repo}/blob/{self.pin}/"
            self.assertTrue(link.startswith(prefix), link)
            path = unquote(link[len(prefix):-1])
            paths.append(path)
            original = git(ROOT, "show", f"{self.pin}:{path}")
            self.assertEqual(hashlib.sha256(original).digest(),
                             hashlib.sha256(git(ROOT, "show", f"HEAD:{path}")).digest())
            if self.repo == "labview-icon-editor":
                self.assertEqual(title, Path(path).stem)
                self.assertIsNone(minutes(estimate))
            else:
                self.assertIsInstance(minutes(estimate), int)
        inventory = git(ROOT, "ls-tree", "-r", "--name-only", self.pin, "--", self.procedures).decode().splitlines()
        expected = [path for path in inventory if path.endswith(".md")]
        self.assertEqual(sorted(paths), sorted(expected))
        if self.repo == "actor-framework":
            catalogue = [path for path in paths if not path.endswith("/1713135.md")]
            self.assertEqual(len(catalogue), 8, "LBA catalogue excludes RT; AF form retains it")
            baseline = rows(yaml.safe_load(git(ROOT, "show", f"{self.pin}:.github/ISSUE_TEMPLATE/manual-test-report.yml")))
            self.assertEqual([(title, estimate) for title, estimate, _ in entries],
                             [(title, estimate) for title, estimate, _ in baseline])
        changed = git(ROOT, "diff", "--name-only", self.pin).decode().splitlines()
        processor_paths = {
            f".github/manual-test/{name}" for name in
            ("README.md", "contract.json", "contract.py", "processor.cjs", "processor.test.cjs")
        } | {".github/workflows/manual-test.yml", ".github/workflows-disabled/README.md"}
        originals = git(ROOT, "ls-tree", "-r", "--name-only", self.pin, "--", ".github/workflows").decode().splitlines()
        for original in originals:
            archived = f".github/workflows-disabled/{Path(original).name}.disabled"
            if (ROOT / archived).is_file():
                self.assertEqual(git(ROOT, "hash-object", "--path", archived, archived).strip(),
                                 git(ROOT, "rev-parse", f"{self.pin}:{original}").strip())
                processor_paths.add(archived)
                if not (ROOT / original).exists():
                    processor_paths.add(original)
        self.assertTrue(all(path.startswith((".github/ISSUE_TEMPLATE/", ".github/form-contract/"))
                            or path in processor_paths for path in changed), changed)

    def test_real_v5_manual_report_outputs(self):
        body = (ROOT / CONTRACT / "synthetic-report.md").read_text(encoding="utf-8").strip()
        first = rows(self.form)[0]
        for version, os_name in (("LabVIEW 2026", "Windows"),
                                 ("LabVIEW Community Edition Version 2026 Q1 (64-bit) 26.1.1f1", "Linux")):
            for result in ("Passed", "Failed", "Needs Review"):
                with self.subTest(version=version, result=result):
                    report = body.replace("\nLabVIEW 2026\n", f"\n{version}\n").replace("\nWindows\n", f"\n{os_name}\n")
                    report = report.replace("\nFailed\n", f"\n{result}\n")
                    if result != "Failed":
                        report = report.replace("| fail | 5 | 3 |", "| pass | 5 | |")
                    if result == "Passed":
                        report = report.replace("| blocked |", "| pass |")
                    outputs = parse(ROOT, "manual-test-report.yml", report)
                    parsed = json.loads(outputs["json"])
                    expected = {"test_id": first[0], "labview_version_used": version,
                                "labview_bitness": "64-bit", "operating_system": os_name, "test_result": result}
                    for key, value in expected.items():
                        self.assertIn(value, fields(self.form)[key]["attributes"]["options"])
                        self.assertEqual(json.loads(outputs[f"parsed_{key}"]), [value])
                        self.assertEqual(parsed[key], [value])
                    self.assertEqual(outputs["parsed_user_name"], "octocat")
                    for key, label in (("step_results", "📊 Step Results"),
                                       ("notes_or_screenshots_optional", "📝 Notes or Screenshots (optional)")):
                        expected_text = report.split(f"### {label}\n\n")[1].split("\n\n### ")[0]
                        self.assertEqual(outputs[f"parsed_{key}"], expected_text)
                    self.assertNotIn("parsed_estimate", outputs)
                    estimate = minutes(next(row[1] for row in rows(self.form) if row[0] == parsed["test_id"][0]))
                    self.assertEqual(estimate, 20 if self.repo == "actor-framework" else None)
        for cell in ("", "0 Min", "unknown", "20 hours"):
            with self.assertRaises(ValueError):
                minutes(cell)
        # Manual reporters may leave the step section empty.
        empty = body.split("### 📊 Step Results")[0] + "### 📊 Step Results\n\n_No response_\n\n### 📝 Notes or Screenshots (optional)\n\n_No response_"
        parsed = json.loads(parse(ROOT, "manual-test-report.yml", empty)["json"])
        self.assertIn(parsed.get("step_results"), (None, ""))
        self.assertIn(parsed.get("notes_or_screenshots_optional"), (None, ""))

    def test_real_v5_drs_fields(self):
        form = load(ROOT, "drs-finding.yml")
        values = {"kind": "trace-check", "verdict": "warn", "description": "Synthetic finding",
                  "run_id": "synthetic-run", "relative_time_s": "12.4",
                  "absolute_time": "2026-12-08T12:00:12.400Z", "duration_s": "3.2",
                  "step_id": f"{self.repo}/synthetic/section/1",
                  "ni_test_id": "1713129" if self.repo == "actor-framework" else "1692477",
                  "labview": "LabVIEW 2026 64-bit", "os": "Windows", "commit": self.pin,
                  "evidence": "Synthetic redacted text only.", "lba_fingerprint": "LBA fingerprint: 0123456789abcdef"}
        self.assertEqual(set(values), set(fields(form)))
        body = "\n\n".join(f"### {item['attributes']['label']}\n\n{values[key] or '_No response_'}"
                           for key, item in fields(form).items())
        outputs = parse(ROOT, "drs-finding.yml", body)
        for key, value in values.items():
            if value:
                actual = json.loads(outputs[f"parsed_{key}"])[0] if key in ("kind", "verdict") else outputs[f"parsed_{key}"]
                self.assertEqual(actual, value)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--peer", required=True, type=Path)
    cli.add_argument("--parser", required=True, type=Path)
    args = cli.parse_args()
    PEER, PARSER = args.peer.resolve(), args.parser.resolve()
    unittest.main(argv=[__file__], verbosity=2)
