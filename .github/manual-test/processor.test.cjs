'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const p = require('./processor.cjs');
const root = path.resolve(__dirname, '../..');
const formText = fs.readFileSync(path.join(root, '.github/ISSUE_TEMPLATE/manual-test-report.yml'), 'utf8');
const repository = `labview-benchmark-actor-plugins/${p.contract.repository}`;
const parser = process.env.PARSER_CHECKOUT;
assert.ok(parser, 'Set PARSER_CHECKOUT to the local pinned issue-ops/parser checkout');
assert.equal(execFileSync('git', ['-C', parser, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  'cb7e2e4e5da701aad0e23e718bc4c91d442ca8ba');
execFileSync('git', ['-C', parser, 'diff', '--exit-code', 'HEAD', '--', 'dist/index.js']);

function fixture(changes = {}) {
  const values = {
    user_name: 'octocat', test_id: p.contract.fields.find(f => f.id === 'test_id').options[0],
    labview_version_used: 'LabVIEW 2026', labview_bitness: '64-bit', operating_system: 'Windows',
    test_result: 'Failed',
    step_results: '| Step | Kind | Result | Iterations | Failed iteration |\n| a | verify | fail | 5 | 3 |',
    notes_or_screenshots_optional: 'Synthetic failure; no real report.',
    ...changes,
  };
  const body = p.contract.fields.map(f => `### ${f.label}\n\n${values[f.id] || '_No response_'}`).join('\n\n');
  const event = {
    action: 'opened', repository: { full_name: repository },
    issue: { number: 42, node_id: 'ISSUE_SYNTHETIC', title: '[Manual Test] Synthetic',
      body, updated_at: '2026-12-08T12:00:00Z', labels: [{ name: 'manual-test' }] },
  };
  const outputs = Object.fromEntries(p.contract.fields.map(f =>
    [`parsed_${f.id}`, f.type === 'dropdown' ? JSON.stringify([values[f.id]]) : values[f.id]]));
  return { event, eventName: 'issues', repository, formText, outputs };
}

function actualParser(body) {
  const output = path.join(__dirname, `.parser-${process.pid}-${crypto.randomUUID()}`);
  fs.writeFileSync(output, '');
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => ['PATH', 'SYSTEMROOT', 'WINDIR'].includes(key.toUpperCase())));
  Object.assign(env, { INPUT_BODY: body, 'INPUT_ISSUE-FORM-TEMPLATE': 'manual-test-report.yml',
    INPUT_WORKSPACE: root, GITHUB_OUTPUT: output });
  try {
    const result = spawnSync(process.execPath, [path.join(parser, 'dist/index.js')],
      { env, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, 'Pinned parser failed (synthetic only)');
    const lines = fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n').split('\n');
    const outputs = {};
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i]) continue;
      const [key, delimiter] = lines[i].split('<<');
      const text = [];
      while (++i < lines.length && lines[i] !== delimiter) text.push(lines[i]);
      outputs[key] = text.join('\n');
    }
    return outputs;
  } finally { fs.unlinkSync(output); }
}

function project() {
  return {
    id: p.PROJECT, number: 1, title: 'Manual Tests', public: false,
    repositories: { nodes: ['actor-framework', 'labview-icon-editor'].map(repo =>
      ({ nameWithOwner: `labview-benchmark-actor-plugins/${repo}` })), pageInfo: { hasNextPage: false } },
    fields: { nodes: Object.entries(p.FIELDS).map(([name, [id, dataType]]) =>
      ({ id, name, dataType, ...(name === 'Test Result' ?
        { options: Object.entries(p.OPTIONS).map(([name, id]) => ({ name, id })) } : {}) })),
    pageInfo: { hasNextPage: false } },
  };
}

function mock(args, options = {}) {
  const writes = [], reads = [], state = new Map();
  let item = options.existing ? 'ITEM' : null;
  const graphql = async (query, vars) => {
    if (query.startsWith('query')) reads.push({ query, vars });
    if (query.includes('query ManualTestProject')) return { organization: { projectV2: options.project || project() } };
    if (query.includes('query ManualTestIssue')) {
      const issue = options.current || args.event.issue;
      const hasNext = Boolean(options.secondPage && !vars.after);
      return { repository: { issue: {
        id: issue.node_id, number: issue.number, title: issue.title, body: issue.body, updatedAt: issue.updated_at,
        labels: { nodes: issue.labels, pageInfo: { hasNextPage: false } },
        projectItems: {
          nodes: item && !hasNext ? [{ id: item, isArchived: false, project: { id: p.PROJECT } }] : [],
          pageInfo: { hasNextPage: hasNext, endCursor: hasNext ? 'next' : null },
        },
      } } };
    }
    assert.equal(vars.pid, p.PROJECT, 'Every mutation is restricted to the approved project');
    writes.push({ query, vars });
    if (options.failWrite === writes.length) throw new Error('simulated API failure');
    if (query.includes('mutation ManualTestAdd')) {
      assert.equal(vars.cid, args.event.issue.node_id);
      item = 'ITEM';
      return { addProjectV2ItemById: { item: { id: item } } };
    }
    assert.equal(vars.iid, item);
    if (query.includes('mutation ManualTestClear')) state.delete(vars.fid);
    else state.set(vars.fid, vars.value);
    return {};
  };
  return { graphql, writes, reads, state };
}

test('real pinned parser: all result/OS choices, estimates, text preservation and optional blanks', async () => {
  for (const result of Object.keys(p.OPTIONS)) {
    for (const os of ['Windows', 'Linux']) {
      const args = fixture({ test_result: result, operating_system: os,
        labview_version_used: os === 'Linux' ?
          'LabVIEW Community Edition Version 2026 Q1 (64-bit) 26.1.1f1' : 'LabVIEW 2026' });
      args.outputs = actualParser(args.event.issue.body);
      const api = mock(args);
      await p.ingest({ ...args, graphql: api.graphql });
      assert.deepEqual(api.state.get(p.FIELDS.TestID[0]), { text: JSON.parse(args.outputs.parsed_test_id)[0] });
      assert.deepEqual(api.state.get(p.FIELDS['Operating System'][0]), { text: os });
      assert.deepEqual(api.state.get(p.FIELDS['LabVIEW Version'][0]),
        { text: JSON.parse(args.outputs.parsed_labview_version_used)[0] });
      assert.deepEqual(api.state.get(p.FIELDS['LabVIEW Bitness'][0]), { text: '64-bit' });
      assert.deepEqual(api.state.get(p.FIELDS['Test Result'][0]), { singleSelectOptionId: p.OPTIONS[result] });
      assert.deepEqual(api.state.get(p.FIELDS.Estimate[0]),
        p.contract.repository === 'actor-framework' ? { number: 20 } : undefined);
      assert.equal(api.state.get(p.FIELDS.Notes[0]).text,
        `Step Results:\n${args.outputs.parsed_step_results}\n\nNotes:\n${args.outputs.parsed_notes_or_screenshots_optional}`);
    }
  }
  const args = fixture({ step_results: '', notes_or_screenshots_optional: '' });
  args.outputs = actualParser(args.event.issue.body);
  const api = mock(args);
  await p.ingest({ ...args, graphql: api.graphql });
  assert.equal(api.state.has(p.FIELDS.Notes[0]), false);
});

test('unknown/missing report fields and malformed dropdowns fail before API access', async () => {
  for (const field of p.contract.fields) {
    const args = fixture();
    delete args.outputs[`parsed_${field.id}`];
    await assert.rejects(p.ingest({ ...args, graphql: () => assert.fail('API called') }), /missing parser output/);
    if (field.type === 'dropdown') {
      for (const bad of ['', 'null', '{}', '[]', '["Windows","Linux"]', '"Windows"', '["UNKNOWN"]', '[1]']) {
        const args = fixture();
        args.outputs[`parsed_${field.id}`] = bad;
        await assert.rejects(p.ingest({ ...args, graphql: () => assert.fail('API called') }), /invalid/);
      }
    }
  }
  const args = fixture({ user_name: '' });
  await assert.rejects(p.ingest({ ...args, graphql: () => assert.fail('API called') }), /required field/);
});

test('real parser: empty final Notes at EOF clears prior project Notes', async t => {
  for (const newline of ['\n', '\r\n']) {
    for (const trailing of ['', newline + newline]) {
      await t.test(`${newline === '\n' ? 'LF' : 'CRLF'}, ${trailing ? 'trailing newlines' : 'heading at EOF'}`, async () => {
        const args = fixture({ step_results: '', notes_or_screenshots_optional: 'Earlier failure notes' });
        args.outputs = actualParser(args.event.issue.body);
        const api = mock(args);
        await p.ingest({ ...args, graphql: api.graphql });
        assert.deepEqual(api.state.get(p.FIELDS.Notes[0]), { text: 'Notes:\nEarlier failure notes' });
        const heading = `### ${p.contract.fields.at(-1).label}`;
        args.event.action = 'edited';
        args.event.issue.updated_at = '2026-12-08T12:00:01Z';
        args.event.issue.body = (args.event.issue.body.slice(0, args.event.issue.body.lastIndexOf(heading)) +
          heading).replace(/\n/g, newline) + trailing;
        args.outputs = actualParser(args.event.issue.body);
        assert.equal(args.outputs.parsed_notes_or_screenshots_optional, undefined);
        await p.ingest({ ...args, graphql: api.graphql });
        assert.equal(api.state.has(p.FIELDS.Notes[0]), false);
        assert.equal(api.writes.filter(w => w.query.includes('mutation ManualTestClear') &&
          w.vars.fid === p.FIELDS.Notes[0]).length, 1);
        assert.equal(api.writes.filter(w => w.query.includes('mutation ManualTestAdd')).length, 1);
      });
    }
  }
});

test('envelope rejects wrong repository/event/label/form and lost or duplicate sections', async () => {
  const edits = [
    a => { a.repository = 'other/copy'; },
    a => { a.event.repository.full_name = 'other/copy'; },
    a => { a.eventName = 'workflow_dispatch'; },
    a => { a.event.action = 'labeled'; },
    a => { a.event.issue.labels = []; },
    a => { a.event.issue.title = 'Planning issue'; },
    a => { a.event.issue.pull_request = {}; },
    a => { a.formText += '\nchanged'; },
    a => { a.event.issue.body += '\n### unknown\nLost failure'; },
    a => { a.event.issue.body += '\n### ' + p.contract.fields[0].label + '\nDuplicate'; },
    a => { a.event.issue.body = a.event.issue.body.replace('### ', '## '); },
    a => { a.event.issue.body = a.event.issue.body.slice(0, a.event.issue.body.lastIndexOf('### ')); },
    a => { a.event.issue.body += '\ntext ### hidden failure'; },
    a => { a.event.issue.body += '\n::set-output name=parsed_test_result::["Passed"]'; },
    a => { a.event.issue.body += '\n##[add-mask]Failed'; },
    a => { a.event.issue.body += '\nprefix ##[warning]spoofed annotation'; },
    a => { a.outputs.parsed_notes_or_screenshots_optional = 'lost content'; },
  ];
  for (const edit of edits) {
    const args = fixture(); edit(args);
    await assert.rejects(p.ingest({ ...args, graphql: () => assert.fail('API called') }), /Manual Test HOLD/);
  }
});

test('all seven field IDs/types and exact result options validated before any mutation', async () => {
  const edits = [
    pj => { pj.id = 'UNAPPROVED_PROJECT'; }, pj => { pj.number = 29; },
    pj => { pj.public = true; }, pj => { pj.title = 'Other'; },
    pj => { pj.repositories.nodes[0].nameWithOwner = 'other/copy'; },
    pj => { pj.fields.pageInfo.hasNextPage = true; },
    pj => { pj.fields.nodes.at(-1).options[0].id = 'bad'; },
    pj => { pj.fields.nodes.at(-1).options.push({ name: 'Other', id: 'other' }); },
    pj => { pj.fields.nodes.push(pj.fields.nodes[0]); },
  ];
  for (const name of Object.keys(p.FIELDS)) {
    edits.push(pj => { pj.fields.nodes = pj.fields.nodes.filter(f => f.name !== name); });
    edits.push(pj => { pj.fields.nodes.find(f => f.name === name).dataType = 'DATE'; });
    edits.push(pj => { pj.fields.nodes.find(f => f.name === name).id = 'wrong'; });
  }
  for (const edit of edits) {
    const args = fixture(), pj = project(); edit(pj);
    const api = mock(args, { project: pj });
    await assert.rejects(p.ingest({ ...args, graphql: api.graphql }), /Manual Test HOLD/);
    assert.equal(api.writes.length, 0);
  }
});

test('runner whitespace: U+0085 command prefixes are refused before parser logging', async t => {
  for (const command of ['::add-mask::Failed', '::warning::spoofed annotation',
    '##[add-mask]Failed', '##[warning]spoofed annotation']) {
    await t.test(command, () => {
      const args = fixture({ notes_or_screenshots_optional: `Evidence\n \t\u0085${command}\nMore evidence` });
      let parserStarted = false;
      assert.throws(() => {
        p.preflight(args.event, args.eventName, args.repository, args.formText);
        parserStarted = true;
        actualParser(args.event.issue.body);
      }, /workflow-command syntax/);
      assert.equal(parserStarted, false, 'Preflight must stop the report before the parser can log it');
    });
  }
  await t.test('legitimate whitespace remains report data', async () => {
    const notes = 'Evidence\n \t\u0085Indented failure details\n\tMore evidence';
    const args = fixture({ notes_or_screenshots_optional: notes }), api = mock(args);
    p.preflight(args.event, args.eventName, args.repository, args.formText);
    args.outputs = actualParser(args.event.issue.body);
    await p.ingest({ ...args, graphql: api.graphql });
    assert.ok(api.state.get(p.FIELDS.Notes[0]).text.endsWith(notes));
  });
});

test('repeat edits reuse item across membership pages; clear removed Notes and TBD estimates', async () => {
  const args = fixture(), api = mock(args, { secondPage: true });
  await p.ingest({ ...args, graphql: api.graphql });
  Object.assign(args, fixture({ step_results: '', notes_or_screenshots_optional: '', test_result: 'Passed' }));
  args.event.action = 'edited';
  await p.ingest({ ...args, graphql: api.graphql });
  assert.equal(api.writes.filter(w => w.query.includes('mutation ManualTestAdd')).length, 1);
  assert.equal(api.state.has(p.FIELDS.Notes[0]), false);
  assert.deepEqual(api.state.get(p.FIELDS['Test Result'][0]), { singleSelectOptionId: p.OPTIONS.Passed });
  const title = JSON.parse(args.outputs.parsed_test_id)[0], original = p.contract.estimates[title];
  try {
    p.contract.estimates[title] = null;
    await p.ingest({ ...args, graphql: api.graphql });
    assert.equal(api.state.has(p.FIELDS.Estimate[0]), false);
    for (const bad of [undefined, 0, '20', 'TBD', -1, 1.5]) {
      p.contract.estimates[title] = bad;
      await assert.rejects(p.ingest({ ...args, graphql: () => assert.fail('API called') }), /estimate/);
    }
  } finally { p.contract.estimates[title] = original; }
});

test('stale/relabelled reports and broken pagination produce no writes', async () => {
  for (const edit of [i => { i.body += '\nchanged'; }, i => { i.updated_at = 'later'; },
    i => { i.labels = []; }, i => { i.node_id = 'WRONG'; }]) {
    const args = fixture(), current = structuredClone(args.event.issue); edit(current);
    const api = mock(args, { current });
    await assert.rejects(p.ingest({ ...args, graphql: api.graphql }), /stale or relabelled/);
    assert.equal(api.writes.length, 0);
  }
  const args = fixture(), api = mock(args);
  await assert.rejects(p.ingest({ ...args, graphql: async (q, v) => {
    const result = await api.graphql(q, v);
    if (q.includes('query ManualTestIssue')) {
      result.repository.issue.projectItems.pageInfo = { hasNextPage: true, endCursor: 'same' };
    }
    return result;
  } }), /pagination cursor/);
  assert.equal(api.writes.length, 0);
});

test('untrusted strings are data; bounded Notes/steps refuse overflow without truncation', async () => {
  const text = '$(touch PWNED); `code`; ${process.exit(1)}; ${{ secrets.PROJECTS_PAT }}\n"quoted" & <tag>';
  const args = fixture({ notes_or_screenshots_optional: text });
  args.outputs = actualParser(args.event.issue.body);
  const api = mock(args);
  await p.ingest({ ...args, graphql: api.graphql });
  const note = api.writes.find(w => w.vars.fid === p.FIELDS.Notes[0]);
  assert.ok(note.vars.value.text.endsWith(text));
  assert.ok(!note.query.includes(text));
  const large = fixture({ notes_or_screenshots_optional: 'Failure '.repeat(200).trim() });
  await assert.rejects(p.ingest({ ...large, graphql: () => assert.fail('API called') }), /exceed 1000/);
});

test('API failure is bounded, no write retries; partial update stays Needs Review', async () => {
  const args = fixture({ test_result: 'Passed' }), api = mock(args, { existing: true, failWrite: 3 });
  await assert.rejects(p.ingest({ ...args, graphql: api.graphql }), /simulated API failure/);
  assert.equal(api.writes.length, 3);
  assert.deepEqual(api.state.get(p.FIELDS['Test Result'][0]), { singleSelectOptionId: p.OPTIONS['Needs Review'] });
});

test('every form procedure maps its exact estimate, independent of LBA catalogue size', async () => {
  for (const [title, estimate] of Object.entries(p.contract.estimates)) {
    const args = fixture({ test_id: title }), api = mock(args);
    args.outputs = actualParser(args.event.issue.body);
    await p.ingest({ ...args, graphql: api.graphql });
    assert.deepEqual(api.state.get(p.FIELDS.Estimate[0]), estimate === null ? undefined : { number: estimate });
  }
});

test('archived membership is refused without adding a duplicate', async () => {
  const args = fixture(), api = mock(args, { existing: true });
  await assert.rejects(p.ingest({ ...args, graphql: async (q, v) => {
    const result = await api.graphql(q, v);
    if (q.includes('query ManualTestIssue')) result.repository.issue.projectItems.nodes[0].isArchived = true;
    return result;
  } }), /archived/);
  assert.equal(api.writes.length, 0);
});

test('only approved workflow remains; archived workflows preserve exact baseline Git blobs', () => {
  const baseline = p.contract.repository === 'actor-framework' ?
    '11286232826cec7d7c09659c37191a67788a57a2' : '744145aea9eca9442d87744e21433ab9fc01b27c';
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  const original = git('ls-tree', '-r', baseline, '--', '.github/workflows').split('\n');
  assert.deepEqual(fs.readdirSync(path.join(root, '.github/workflows')), ['manual-test.yml']);
  for (const line of original) {
    const [meta, file] = line.split('\t');
    const archived = `.github/workflows-disabled/${path.posix.basename(file)}.disabled`;
    assert.equal(git('hash-object', '--path', archived, archived), meta.split(' ')[2], file);
  }
  const changed = git('diff', '--name-only', baseline).split('\n').filter(Boolean);
  assert.ok(changed.every(file => file.startsWith('.github/')), 'Frozen source/test files changed');
});
