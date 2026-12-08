"""Generate the reviewed runtime contract from the merged form; no network."""

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("form_contract", ROOT / ".github/form-contract/test_contract.py")
forms = importlib.util.module_from_spec(spec)
spec.loader.exec_module(forms)


def build():
    form = forms.load(ROOT, "manual-test-report.yml")
    rows = forms.rows(form)
    options = forms.fields(form)["test_id"]["attributes"]["options"]
    assert [row[0] for row in rows] == options and len(options) == len(set(options))
    text = (ROOT / ".github/ISSUE_TEMPLATE/manual-test-report.yml").read_text(encoding="utf-8")
    return {
        "repository": next(repo for repo in forms.PINS
                           if f"/{repo}/blob/" in rows[0][2]),
        "formSha256": hashlib.sha256(text.encode()).hexdigest(),
        "fields": [
            {"id": field["id"], "type": field["type"], "label": field["attributes"]["label"],
             "required": field.get("validations", {}).get("required", False),
             **({"options": field["attributes"]["options"]} if field["type"] == "dropdown" else {})}
            for field in form["body"] if "id" in field
        ],
        "estimates": {title: forms.minutes(estimate) for title, estimate, _ in rows},
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    target = Path(__file__).with_name("contract.json")
    data = json.dumps(build(), ensure_ascii=False, indent=2) + "\n"
    if args.check:
        assert target.read_text(encoding="utf-8") == data, "Regenerate and review contract.json"
    else:
        target.write_text(data, encoding="utf-8", newline="\n")
