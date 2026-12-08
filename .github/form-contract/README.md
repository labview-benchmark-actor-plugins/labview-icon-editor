# LBA 3.1 FORM contract

Local, synthetic evidence only. No workflow, LabVIEW execution, project mutation,
report issue, attachment or credential is needed. Keep repository Actions disabled.
This packet does not implement either repository's processor issue #2.

## Frozen scope

| Plugins copy | Source pin | Form procedures | LBA catalogue procedures |
|---|---|---|---|
| labview-icon-editor | `63cbb6ede12fd3f09ad20b295fd37ade3f24d8ce` | 8 prose + 25 reference = 33 | 33 |
| actor-framework | `0ba286364d9e4544d90c7ba0c134d0626fe90e1e` | 9, including RT-only `1713135` | 8, excluding `1713135` |

AF #1 explicitly requires retaining the RT-only procedure in the form, even
though LBA's catalogue excludes it. The operator's 8 December clarification is
**restore-form-only**: restore the ninth choice and its pinned reference/30-minute
estimate. The earlier claim that an operator packet superseded RT retention was
an incorrect interpretation, not a prior operator approval. The source procedure
remains untouched. Windows/Linux choices and every other shared field/option
remain unchanged; this does not add RT to LBA's catalogue or guided runner.
IE titles are filename stems. AF titles/estimates retain the pinned reference
table mapping (procedure identity is the filename, e.g. `1713129`; form option
is `Actor Creation`). Only test options and reference tables differ between the
two Manual Test Report forms. DRS finding forms are identical.

Tests compare each linked procedure's Git blob SHA-256 with the source pin,
check the complete pinned Markdown inventory, and prohibit source/workflow diffs.
These are Git object bytes, not Windows checkout line-ending conversions.
No source is fetched or synchronized from NI.

`config.yml` paths are a truthful inventory, not GitHub chooser configuration:
GitHub reads only `blank_issues_enabled` and `contact_links` there, and discovers
forms on the default branch. The chooser can only be accepted after a separately
authorized merge; these PRs are not merged by this packet.

## Shared private project

Read-only verified 2026-12-08: plugins org project #1, **Manual Tests**,
`PVT_kwDOFCBWg84BvFMh`. IDs are contract metadata, not credentials.

| Field | Type | Field ID | Parser output / mapping |
|---|---|---|---|
| TestID | TEXT | `PVTF_lADOFCBWg84BvFMhzhtGx3o` | `parsed_test_id`, array element 0 (form title, not numeric filename) |
| Estimate | NUMBER, minutes | `PVTF_lADOFCBWg84BvFMhzhtGx5w` | No form input/output; lookup reference row by exact selected title |
| LabVIEW Version | TEXT | `PVTF_lADOFCBWg84BvFMhzhtGx3s` | `parsed_labview_version_used`, array element 0 |
| LabVIEW Bitness | TEXT | `PVTF_lADOFCBWg84BvFMhzhtGx5k` | `parsed_labview_bitness`, array element 0 |
| Operating System | TEXT | `PVTF_lADOFCBWg84BvFMhzhtGx5o` | `parsed_operating_system`, array element 0 |
| Test Result | SINGLE_SELECT | `PVTSSF_lADOFCBWg84BvFMhzhtGx50` | `parsed_test_result`, array element 0, mapped to option ID |
| Notes | TEXT | `PVTF_lADOFCBWg84BvFMhzhtGx5s` | `parsed_notes_or_screenshots_optional`, text |

Result option IDs: Passed `e1c63f63`, Failed `55f7cce3`, Needs Review `7058f261`.
Step results use `parsed_step_results` (text, no project field).
Username uses `parsed_user_name` (public filing GitHub login; never OS username).

**Approved correction:** Estimate is NUMBER, not the earlier packet's TEXT.
Strip Markdown emphasis, then `20 Min` becomes numeric `20`. `TBD` means
**omit the Estimate update**, never text and never zero. All 33 IE rows remain
TBD until measured under IE #4; AF's nine estimates match the original pinned form.
Unknown/missing titles or malformed estimates must fail closed, not invent data
or create replacement project fields. The test helper is an assertion oracle,
not a processor implementation.

## Parser evidence

Use the real `issue-ops/parser` v5 bundle at
`cb7e2e4e5da701aad0e23e718bc4c91d442ca8ba` (Node 24).
The action emits `json` plus `parsed_<form id>`; dropdown outputs are JSON
arrays. Do not use the old v1 label-slug keys or treat an array as field text.

`synthetic-report.md` is an LBA #208-layout fixture, not a claim that the
not-yet-delivered renderer ran: one `### <exact form label>` per input,
one row per step, and a fingerprint footer. Its synthetic section/step IDs
are deliberately not represented as a real catalogue run.

Measured v5 outputs for the Windows fixture (both copies):

| Output | IE | AF |
|---|---|---|
| `parsed_test_id` | `["01 Initial Launch Test"]` | `["Actor Creation"]` |
| `parsed_labview_version_used` | `["LabVIEW 2026"]` | same |
| `parsed_labview_bitness` | `["64-bit"]` | same |
| `parsed_operating_system` | `["Windows"]` | same |
| `parsed_test_result` | `["Failed"]` | same |
| `parsed_user_name` | `octocat` | same |
| Estimate lookup (not parser output) | unset | number `20` |

The entire step table round-trips, including a loop recorded once with 5
iterations and failed iteration 3. Notes include the fingerprint footer.
The tests also exercise Linux with
`LabVIEW Community Edition Version 2026 Q1 (64-bit) 26.1.1f1`, all three
result choices, empty optional steps/notes, and every DRS field. They assert
the actual `GITHUB_OUTPUT` values, including arrays and multiline text.
Do not embed `###` within a field value: the parser treats it as a new section.
This does not validate project ingestion or the future renderer end-to-end.

## Reproduce locally

From the common parent of the two dedicated clones, using PowerShell:

```powershell
# Reuse an existing pinned parser checkout when available.
git clone https://github.com/issue-ops/parser.git .forms-validation\issue-ops-parser
git -C .forms-validation\issue-ops-parser checkout cb7e2e4e5da701aad0e23e718bc4c91d442ca8ba
python -c "import yaml"
# Only if the import fails:
python -m pip install --target .forms-validation\python -r plugins-ie-310-forms\.github\form-contract\requirements.txt
$env:PYTHONPATH = "$PWD\.forms-validation\python"
python plugins-ie-310-forms\.github\form-contract\test_contract.py --peer plugins-af-310-forms --parser .forms-validation\issue-ops-parser
python plugins-af-310-forms\.github\form-contract\test_contract.py --peer plugins-ie-310-forms --parser .forms-validation\issue-ops-parser
git -C plugins-ie-310-forms diff --check
git -C plugins-af-310-forms diff --check
```

Run each copy's own harness against its peer: four groups for IE and five for AF,
including AF's hand-filed RT parser regression. Both identify the copy by its
pinned reference links, not by form cardinality; no cross-repository runner
override is needed. The previously failing IE paired-config check remains active.
The harness checks the parser checkout SHA and bundle,
passes no credentials to it, and removes its local output file in `finally`.
No network operation occurs during the tests.
GitHub CI and native testing are **not run**, intentionally, under containment.
Processor credentials, activation, real report ingestion, default-branch chooser
acceptance and independent PR review remain separate work.
The previous exact-head no-CI exception does not cover these follow-up heads;
CI remains NOT RUN, not green, pending the release lead's explicit decision.
