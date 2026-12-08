# Coupled Manual Test processors — review packet, NOT activation

Implements processor issue #2 on each plugins copy, sharing **only** private
`labview-benchmark-actor-plugins` project #1 (`PVT_kwDOFCBWg84BvFMh`).
Related: AF #3 and `svelderrainruiz/labview-benchmark-actor#202`.
Issues remain open for runtime/native acceptance. This PR authorizes no merge,
repository setting/secret change, report submission, project mutation or activation.

## Mapping and refusal rules

The two `processor.cjs` implementations and tests are identical. Only the
repository gate and generated form contract differ. `contract.py` reuses the
existing form helper to derive IDs, labels, options and estimates directly from
the merged form/reference table. The runtime verifies its normalized SHA-256;
any future form change requires regenerating and reviewing `contract.json`.
No LabVIEW source, procedure, test or source pin is changed.

Read `parsed_<form_id>` from the pinned v5 parser, never the obsolete v1 keys:

| Project field | Actual form ID / mapping |
|---|---|
| TestID (TEXT) | `test_id`, exactly one dropdown value |
| LabVIEW Version (TEXT) | `labview_version_used`, exactly one dropdown value |
| LabVIEW Bitness (TEXT) | `labview_bitness`, exactly one dropdown value |
| Operating System (TEXT) | `operating_system`, exactly one dropdown value |
| Test Result (SINGLE_SELECT) | `test_result`: Passed / Failed / Needs Review |
| Estimate (NUMBER) | Exact selected title's reference-table minutes; `20 Min` → `20` |
| Notes (TEXT) | Complete `step_results` and `notes_or_screenshots_optional`, labelled |

`user_name` is validated but is not a project field. Result is the reporter's
selected result, not a claim that this processor executes or verifies LabVIEW.
The exact seven project field IDs/types and three option IDs are enforced in
code against a live schema read; no fields/options/projects are created.
The linked repository set must be exactly IE + AF, with a private project.
TBD means unset: explicitly clear an existing Estimate, never zero or text.
Empty optional sections clear old Notes, so edits cannot retain stale failures.
An empty final Notes heading at EOF is valid with LF or CRLF line endings,
with or without trailing newlines. The pinned parser omits that output; it is
normalized to empty only for an optional textarea whose exact heading is present
and whose raw section is empty. Missing/unknown headings or nonempty lost outputs
still fail before project writes.

The manual form and LBA execution catalogue are distinct. IE has 33 form options.
AF's restored RT-only procedure 1713135 is valid for manual form reporting;
the LBA execution catalogue still excludes RT and remains eight. The processor
accepts all current form options and derives their estimates, not a hardcoded
eight-procedure list. Form changes land through the separate forms PR.

The approved forms-only K48 integration is now included without rewriting
processor history: IE main `0d9cd753574c07cf0d1e6c95df81ec7bb89e0747` (PR #7)
and AF main `2d04e0a9037dd35f022ed1a833c28b13ffa3e5ab` (PR #5).
AF's restored `REQUIRES RT - Testing on RT Targets` maps to numeric **30** minutes.
K48 does not approve processor CI waiver, merge, activation, ref retirement or
project writes. Every form choice is exercised through the real pinned parser
and mocked writer, including the RT option; neither RT nor LabVIEW is executed.

Only exact-repository issue events `opened`, `edited`, `reopened` with the
`manual-test` label and `[Manual Test]` title reach the job. Planning issues skip.
Preflight and the writer independently check the envelope. Malformed reports
fail explicitly before project access/writes: missing/extra/duplicate headings,
embedded `###`, unknown options, scalar/multiple dropdowns, parser/body mismatch,
missing required values, unknown estimates, or changed schema. Use the current
form and correct the named field before editing/reopening the report.
Lines beginning with workflow-command syntax `::` after runner-compatible
whitespace (including .NET's U+0085), and legacy command marker `##[` anywhere,
are refused before the parser logs them; quote/encode such text. Legitimate
whitespace and ordinary shell/expression strings remain data.

**No silent truncation:** combined Notes and Step Results, including headings,
must fit a conservative **1,000 UTF-16 code-unit bound**. Otherwise ingestion
fails with no mutations. Preserve full evidence in the issue and explicitly
replace those sections with concise summaries/links retaining important failures,
or seek a separately reviewed storage design. Nothing is sliced or silently
dropped. `_No response_` is the form's empty marker. The pinned parser logs public
report content; never submit secrets or unredacted workstation details.

Issue-scoped concurrency serializes writes without cancellation. The current
issue identity/body/title/update timestamp/label is checked before writes.
Stale queued events fail; rerun the latest edit, not an old event. Membership
lookup paginates issue project memberships (including archived items), rather
than scanning the first 100 project items. It is bounded to 100 pages and rejects
broken cursors/duplicate memberships. Archived items require operator unarchive.
Existing items are updated; content-ID adds are idempotent on GitHub.
No automatic write retries or issue/comment mutations occur.

Projects has no multi-field transaction. Set result to Needs Review first,
update/clear six fields, then publish the selected result. At most one add and
eight field mutations occur. An API failure may leave partial fields, but cannot
publish a new Passed result after a failed field update. A concurrent human edit
after the freshness read is reconciled by its subsequent serialized event.
Inspect partial state and rerun the latest valid event; never retry blindly.

## Containment and safe ordering (future operator procedure)

**Current state: repository Actions DISABLED on both copies. Hosted CI NOT RUN.**
The forms-only CI exception does **not** authorize these processor PRs, their
merge, CI waiver, activation or credential changes.
Review warnings about unverified hosted CI, live PAT access and all-ref activation
audits remain separate merge/activation approval boundaries. A clean code review
or synthetic test pass does not waive them. This PR performs no activation or
live project writes.

Initial read on 2026-12-08 found one registered `dynamic/agents/copilot-pull-request-reviewer`
workflow and one successful *review* run per copy (IE run `48067633941`, AF
`48067635445`). These are not hosted processor CI or native acceptance. No inherited
workflow/processor run was observed. Review requests may add dynamic review runs
while repository containment remains disabled; account for them separately.

1. **Review under containment.** The paired forms corrections above are integrated;
   regenerate the contract, rerun local tests, and record exact processor heads.
   Obtain independent and Copilot reviews of those exact heads.
   The release lead must obtain a narrowly scoped decision on how to satisfy
   required CI while contained: either an explicit exception for these exact
   reviewed heads/local evidence or a separately approved containment-preserving
   CI mechanism. Never label NOT RUN green. No merge is authorized here.
2. **Before any authorized merge or activation**, publish the agreed ordering in
   both processor issues; inventory Actions permissions, default branches, all
   remote branch/tag refs, workflow IDs/paths/states and run counts by path.
   This PR is the proposed ordering, not a claim that issue comments were posted.
3. **Only after explicit merge approval, while Actions remain disabled**, land
   each processor PR. This atomically replaces the executable workflow tree with
   exactly `.github/workflows/manual-test.yml`. All 9 IE and all 12 AF inherited
   files (including AF's unsafe original processor) move byte-for-byte to
   `.github/workflows-disabled/<original-name>.disabled`. They are outside the
   workflow discovery directory **and** have non-YAML extensions. Do not rely on
   dispatch-only triggers or racing `disable` against repository activation.
4. **Audit every runnable ref before activation**, tracked by
   [LBA #220](https://github.com/svelderrainruiz/labview-benchmark-actor/issues/220).
   Verify remote default-branch trees and archive hashes against the reviewed
   heads. Old `agent/310-forms`
   branches exist in both copies, along with IE `agent/310-ie-form-contract-parity`
   and AF `agent/310-af-restore-rt-form`; their inherited workflows are still unsafe.
   A later push to an old branch could run its own workflow.
   Activation stays HOLD until an operator separately authorizes retiring those
   remote branches (and any other unsafe refs) or lands equivalent inerting on
   every retained runnable branch. Do not edit the agents' dirty local worktrees,
   rewrite frozen tags, or assume default-branch cleanup protects other refs.
   Inventory tags too; never create/push an unsafe historical ref after activation.
   Confirm every registered non-approved workflow is disabled (disable by ID if
   registered), including dynamic reviewer workflows (IE `445531745`, AF
   `445531751` at the preparation read). If a service workflow cannot be disabled
   through a supported API, activation remains HOLD for operator resolution; do
   not presume an exception to the only-one-active policy. No setting changes
   are made by this packet.
5. **Separate explicit activation approval is required.** Only after both copies'
   preceding gates pass may repository Actions be enabled and the single approved
   processor be registered/enabled. Verify IDs/paths/active states and zero new
   non-approved runs. If registration needs an issue event, first ensure the sole
   discoverable workflow is approved and use only a separately confirmed report.
   Missing registration is not permission to restore inherited files. Do not
   blanket-enable an unsafe copy. Re-inventory states/runs after activation.
6. **Runtime permission and native acceptance remain future work.** `PROJECTS_PAT`
   was provisioned by the operator; no value was read, printed or copied here.
   Runtime org Projects read/write and selected-copy Issues read are unproven.
   Never substitute the personal CLI OAuth token or expand permissions on failure.
   Preview and explicitly confirm one real report per copy, then verify both reach
   this SAME project with seven correct fields, one item per issue, numeric/unset
   Estimate, faithful failure details and stable item ID after an edit. Record
   non-sensitive issue/item/run receipts. Confirm no planning issue is ingested.
   Real LabVIEW execution and chooser verification are separate native gates.
7. **Rollback:** first disable repository Actions (and the registered processor)
   under operator authority, stop any in-flight processor run, and verify no new
   writes/runs. Inspect partial project state; corrective data changes require
   separate approval. Revert/fix code only while contained. Never revert this PR
   with Actions enabled: that restores inherited triggers and the old AF writer.
   Keep archived originals inert through rollback; reactivation requires the
   same complete audit, exact-head review and approval sequence.

## Local reproduction (synthetic only)

Use the existing pinned parser checkout and PyYAML from the forms validation.
From the shared workspace, PowerShell:

```powershell
$env:PYTHONPATH = "$PWD\.forms-validation\python"
$env:PARSER_CHECKOUT = "$PWD\.forms-validation\issue-ops-parser"
python plugins-ie-310-processor\.github\manual-test\contract.py --check
python plugins-af-310-processor\.github\manual-test\contract.py --check
python plugins-ie-310-processor\.github\form-contract\test_contract.py --peer plugins-af-310-processor --parser .forms-validation\issue-ops-parser
python plugins-af-310-processor\.github\form-contract\test_contract.py --peer plugins-ie-310-processor --parser .forms-validation\issue-ops-parser
node --test plugins-ie-310-processor\.github\manual-test\processor.test.cjs plugins-af-310-processor\.github\manual-test\processor.test.cjs
.\.processor-validation\actionlint\actionlint.exe plugins-ie-310-processor\.github\workflows\manual-test.yml plugins-af-310-processor\.github\workflows\manual-test.yml
git -C plugins-ie-310-processor diff --check
git -C plugins-af-310-processor diff --check
```

Only if missing: restore PyYAML using `.github/form-contract/requirements.txt`;
use `issue-ops/parser` checkout `cb7e2e4e5da701aad0e23e718bc4c91d442ca8ba`.
Tests check that checkout/bundle, pass no credentials to it, and delete local
output files. All project calls are mocked; tests never write to GitHub.
Actionlint v1.7.7 was downloaded only after the missing-tool failure and verified
against its release checksum. No new runtime package installation is needed.
The repo-local form contract suites also run in full. Their scope guard adds only
the five named processor files, the approved workflow, archive README and exact
byte-preserved archives/removals of inherited workflows. It still rejects any
frozen LabVIEW source/procedure change and retains all original procedure blob
and inventory assertions. No LabVIEW test is relaxed or skipped.
