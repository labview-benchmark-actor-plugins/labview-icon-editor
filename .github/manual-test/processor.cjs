'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const contract = require('./contract.json');

const PROJECT = 'PVT_kwDOFCBWg84BvFMh';
const OWNER = 'labview-benchmark-actor-plugins';
const REPOS = ['actor-framework', 'labview-icon-editor'];
const OPTIONS = { Passed: 'e1c63f63', Failed: '55f7cce3', 'Needs Review': '7058f261' };
const FIELDS = {
  TestID: ['PVTF_lADOFCBWg84BvFMhzhtGx3o', 'TEXT'],
  'LabVIEW Version': ['PVTF_lADOFCBWg84BvFMhzhtGx3s', 'TEXT'],
  'LabVIEW Bitness': ['PVTF_lADOFCBWg84BvFMhzhtGx5k', 'TEXT'],
  'Operating System': ['PVTF_lADOFCBWg84BvFMhzhtGx5o', 'TEXT'],
  Notes: ['PVTF_lADOFCBWg84BvFMhzhtGx5s', 'TEXT'],
  Estimate: ['PVTF_lADOFCBWg84BvFMhzhtGx5w', 'NUMBER'],
  'Test Result': ['PVTSSF_lADOFCBWg84BvFMhzhtGx50', 'SINGLE_SELECT'],
};

function requireThat(condition, message) {
  if (!condition) throw new Error(`Manual Test HOLD: ${message}`);
}

function preflight(event, eventName, repository, formText) {
  requireThat(REPOS.includes(contract.repository) &&
    repository === `${OWNER}/${contract.repository}` &&
    event.repository?.full_name === repository, 'wrong repository; use the approved plugins copy.');
  requireThat(eventName === 'issues' && ['opened', 'edited', 'reopened'].includes(event.action),
    'unsupported event/action; use an opened, edited or reopened report issue.');
  const issue = event.issue;
  requireThat(issue && !issue.pull_request && Number.isSafeInteger(issue.number) && issue.number > 0 &&
    typeof issue.node_id === 'string' && issue.node_id.length > 0, 'missing issue identity.');
  requireThat(issue.labels?.some(label => label.name === 'manual-test') &&
    typeof issue.title === 'string' && issue.title.startsWith('[Manual Test]'),
  'not a labelled Manual Test Report; planning issues must not be ingested.');
  // Normalize checkout line endings, not report content.
  const hash = crypto.createHash('sha256').update(formText.replace(/\r\n/g, '\n')).digest('hex');
  requireThat(hash === contract.formSha256, 'form changed; regenerate and review contract.json first.');
  requireThat(typeof issue.body === 'string' && issue.body.length <= 60000,
    'missing/oversized report body (maximum 60000 UTF-16 code units).');
  const body = issue.body.replace(/\r\n/g, '\n').trim();
  // The runner's .NET TrimStart also removes U+0085, unlike JavaScript \s.
  requireThat(!/^[\s\u0085]*::/m.test(body) && !body.includes('##['),
    'workflow-command syntax is not supported in reports; encode it as quoted text before submitting.');
  const headings = [...body.matchAll(/^### ([^\n]+)(?:\n|$)/gm)];
  requireThat(headings.length === contract.fields.length && body.startsWith('### ') &&
    (body.match(/###/g) || []).length === headings.length,
  'use the current Manual Test Report form with all sections exactly once; remove embedded ###.');
  const sections = {};
  contract.fields.forEach((field, index) => {
    requireThat(headings[index][1] === field.label,
      `missing, duplicate or out-of-order section: ${field.id}; use the current form.`);
    const start = headings[index].index + headings[index][0].length;
    const value = body.slice(start, headings[index + 1]?.index ?? body.length).trim();
    sections[field.id] = value === '_No response_' ? '' : value;
  });
  return sections;
}

function mapReport(event, outputs, sections) {
  requireThat(outputs && typeof outputs === 'object' && !Array.isArray(outputs), 'invalid parser outputs.');
  requireThat(Object.keys(outputs).filter(key => key.startsWith('parsed_')).every(key =>
    contract.fields.some(field => key === `parsed_${field.id}`)), 'unexpected parser field.');
  const values = {};
  for (const field of contract.fields) {
    let output = outputs[`parsed_${field.id}`];
    // The pinned parser omits an optional textarea when its heading has no content.
    if (output === undefined && field.type === 'textarea' && !field.required && sections[field.id] === '') {
      output = '';
    }
    requireThat(typeof output === 'string', `missing parser output parsed_${field.id}; check the pinned parser.`);
    let value = output;
    if (field.type === 'dropdown') {
      try { value = JSON.parse(output); } catch { value = null; }
      requireThat(Array.isArray(value) && value.length === 1 && typeof value[0] === 'string' &&
        field.options.includes(value[0]), `invalid ${field.id}; select exactly one current form option.`);
      value = value[0];
    }
    requireThat(value === sections[field.id], `parser/body mismatch for ${field.id}; no content may be lost.`);
    requireThat(!field.required || value.trim().length > 0, `required field ${field.id} is empty.`);
    values[field.id] = value;
  }
  const estimate = contract.estimates[values.test_id];
  requireThat(estimate === null || (Number.isSafeInteger(estimate) && estimate > 0),
    'unknown test or estimate; repair the reviewed catalogue, never invent zero.');
  const notes = [
    values.step_results && `Step Results:\n${values.step_results}`,
    values.notes_or_screenshots_optional && `Notes:\n${values.notes_or_screenshots_optional}`,
  ].filter(Boolean).join('\n\n');
  requireThat(notes.length <= 1000,
    'combined Notes/Step Results exceed 1000 UTF-16 code units; no writes made. Keep full evidence on the issue and submit concise, explicit summaries/links in these sections; never remove failure details silently.');
  return {
    TestID: values.test_id,
    'LabVIEW Version': values.labview_version_used,
    'LabVIEW Bitness': values.labview_bitness,
    'Operating System': values.operating_system,
    Notes: notes,
    Estimate: estimate,
    'Test Result': values.test_result,
  };
}

function validateProject(project) {
  requireThat(project?.id === PROJECT && project.number === 1 && project.title === 'Manual Tests' &&
    project.public === false, 'wrong/missing project; verify private plugins Manual Tests #1 access.');
  requireThat(project.repositories && !project.repositories.pageInfo.hasNextPage &&
    project.repositories.nodes.length === 2 &&
    REPOS.every(repo => project.repositories.nodes.some(node => node.nameWithOwner === `${OWNER}/${repo}`)),
  'project links changed; only the two approved copies may be linked.');
  requireThat(project.fields && !project.fields.pageInfo.hasNextPage, 'field list incomplete; review project schema.');
  for (const [name, [id, dataType]] of Object.entries(FIELDS)) {
    const matches = project.fields.nodes.filter(field => field.name === name);
    requireThat(matches.length === 1 && matches[0].id === id && matches[0].dataType === dataType,
      `project field ${name} missing or changed; restore the approved ID/type, do not create replacements.`);
    if (name === 'Test Result') {
      const options = matches[0].options;
      requireThat(Array.isArray(options) && options.length === 3 &&
        Object.entries(OPTIONS).every(([n, i]) => options.some(option => option.name === n && option.id === i)),
      'Test Result options changed; restore the three approved names/IDs.');
    }
  }
}

const PROJECT_QUERY = `query ManualTestProject($owner:String!){
  organization(login:$owner){projectV2(number:1){
    id number title public
    repositories(first:100){nodes{nameWithOwner} pageInfo{hasNextPage}}
    fields(first:100){nodes{
      ... on ProjectV2FieldCommon{id name dataType}
      ... on ProjectV2SingleSelectField{options{id name}}
    } pageInfo{hasNextPage}}
  }}
}`;
const ISSUE_QUERY = `query ManualTestIssue($owner:String!,$repo:String!,$number:Int!,$after:String){
  repository(owner:$owner,name:$repo){issue(number:$number){
    id number title body updatedAt
    labels(first:100){nodes{name} pageInfo{hasNextPage}}
    projectItems(first:100,after:$after,includeArchived:true){
      nodes{id isArchived project{id}} pageInfo{hasNextPage endCursor}
    }
  }}
}`;
const ADD = `mutation ManualTestAdd($pid:ID!,$cid:ID!){
  addProjectV2ItemById(input:{projectId:$pid,contentId:$cid}){item{id}}
}`;
const UPDATE = `mutation ManualTestUpdate($pid:ID!,$iid:ID!,$fid:ID!,$value:ProjectV2FieldValue!){
  updateProjectV2ItemFieldValue(input:{projectId:$pid,itemId:$iid,fieldId:$fid,value:$value}){projectV2Item{id}}
}`;
const CLEAR = `mutation ManualTestClear($pid:ID!,$iid:ID!,$fid:ID!){
  clearProjectV2ItemFieldValue(input:{projectId:$pid,itemId:$iid,fieldId:$fid}){projectV2Item{id}}
}`;

async function ingest({ graphql, event, eventName, repository, formText, outputs }) {
  const sections = preflight(event, eventName, repository, formText);
  const mapped = mapReport(event, outputs, sections);
  const project = (await graphql(PROJECT_QUERY, { owner: OWNER })).organization?.projectV2;
  validateProject(project);
  let after = null;
  let itemId = null;
  const cursors = new Set();
  for (let page = 0; ; page++) {
    requireThat(page < 100, 'issue membership pagination exceeded 100 pages; investigate before retrying.');
    const current = (await graphql(ISSUE_QUERY, {
      owner: OWNER, repo: contract.repository, number: event.issue.number, after,
    })).repository?.issue;
    requireThat(current?.id === event.issue.node_id && current.number === event.issue.number &&
      current.title === event.issue.title && current.body === event.issue.body &&
      current.updatedAt === event.issue.updated_at && !current.labels.pageInfo.hasNextPage &&
      current.labels.nodes.some(label => label.name === 'manual-test'),
    'stale or relabelled report; rerun the latest issue edit, not an old event.');
    const items = current.projectItems;
    requireThat(items?.nodes && items.pageInfo, 'cannot read issue project memberships; verify PAT access.');
    for (const item of items.nodes.filter(node => node.project?.id === PROJECT)) {
      requireThat(!itemId, 'duplicate project membership; investigate without further writes.');
      requireThat(item.isArchived === false,
        'report item is archived; an operator must unarchive it before updating, never add a duplicate.');
      itemId = item.id;
    }
    if (!items.pageInfo.hasNextPage) break;
    after = items.pageInfo.endCursor;
    requireThat(typeof after === 'string' && after.length > 0 && !cursors.has(after),
      'invalid membership pagination cursor; no writes made.');
    cursors.add(after);
  }
  if (!itemId) {
    // GitHub returns the existing content item if an identical add already succeeded.
    itemId = (await graphql(ADD, { pid: PROJECT, cid: event.issue.node_id })).addProjectV2ItemById?.item?.id;
    requireThat(typeof itemId === 'string' && itemId.length > 0, 'project add returned no item ID.');
  }
  async function set(name, value) {
    const [fid, type] = FIELDS[name];
    const args = { pid: PROJECT, iid: itemId, fid };
    if (value === null || value === '') return graphql(CLEAR, args);
    args.value = type === 'NUMBER' ? { number: value } :
      type === 'SINGLE_SELECT' ? { singleSelectOptionId: OPTIONS[value] } : { text: value };
    return graphql(UPDATE, args);
  }
  // Projects has no multi-field transaction. Never leave a new "Passed" status on partial updates.
  await set('Test Result', 'Needs Review');
  for (const [name, value] of Object.entries(mapped)) {
    if (name !== 'Test Result') await set(name, value);
  }
  await set('Test Result', mapped['Test Result']);
  return itemId;
}

function inputs(env = process.env) {
  return {
    event: JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')),
    eventName: env.GITHUB_EVENT_NAME,
    repository: env.GITHUB_REPOSITORY,
    formText: fs.readFileSync(path.join(__dirname, '..', 'ISSUE_TEMPLATE', 'manual-test-report.yml'), 'utf8'),
  };
}

module.exports = { ingest, preflight, mapReport, validateProject, inputs, FIELDS, OPTIONS, PROJECT, contract };
if (require.main === module) {
  const args = inputs();
  preflight(args.event, args.eventName, args.repository, args.formText);
}
