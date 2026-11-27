// check.mjs · Check script (not part of the core). Adapted from the prototype's check script:
// section A now checks against SHA256SUMS; the section about the source repository was dropped.
// Usage:  node check.mjs      (Node 22 or newer; installs nothing, no network)
//
// Checks:
//   A  src/ matches SHA256SUMS (files unchanged)
//   B  kernel and runtime decompose the example turn, deterministically (second run identical)
//   C  exactly six view profiles; each projection yields a result with loss receipt, without source wording
//   D  each of the six renderers draws (against a tiny DOM stand-in), with loss footer
//   E  each of the six steps finds its locations in every view
//   F  kernel holds apply (wrong profile, authority set, payload key missing, speaker missing)
// Exits with code 0 if nothing is MISSING; otherwise 1.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));

let missing = 0;
const line = (text) => console.log(text);
function check(ok, text) {
  if (!ok) missing += 1;
  line(`${ok ? 'OK      ' : 'MISSING '} ${text}`);
}
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// ---------------------------------------------------------------- tiny DOM stand-in
// Only what the renderers actually call: createElement, classList.add, dataset, setAttribute,
// appendChild, textContent.
class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.ownText = '';
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => classes.add(n)),
      contains: (n) => classes.has(n),
      values: () => [...classes],
    };
  }
  set className(value) { String(value).split(' ').filter(Boolean).forEach((n) => this.classList.add(n)); }
  get className() { return this.classList.values().join(' '); }
  set textContent(value) { this.ownText = String(value); this.children = []; }
  get textContent() { return [this.ownText, ...this.children.map((k) => k.textContent)].filter(Boolean).join(' '); }
  appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith('data-')) {
      const field = name.slice(5).replace(/-([a-z])/g, (_, b) => b.toUpperCase());
      this.dataset[field] = String(value);
    }
  }
  getAttribute(name) { return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null; }
}
globalThis.document = { createElement: (tag) => new FakeNode(tag) };

function count(node) {
  return 1 + node.children.reduce((sum, child) => sum + count(child), 0);
}
function find(node, className, hits = []) {
  for (const child of node.children) {
    if (child.classList.contains(className)) hits.push(child);
    find(child, className, hits);
  }
  return hits;
}

// ---------------------------------------------------------------- load modules
const { EXAMPLE_TURN, STEPS, decompose, turnToSourceEvent, findLocations, viewSize } = await import('./example/turn.js');
const runtime = await import('./src/engine2_runtime.mjs');
const RENDERERS = {};
for (const name of ['state_tree', 'slot_landscape', 'bubble_stream', 'comic', 'timeline', 'attractor_map']) {
  const module = await import(`./src/renderers/${name}.js`);
  RENDERERS[module.profile] = module;
}

line(`# Check · node ${process.version}`);

// ---------------------------------------------------------------- A  checksums
line('\n## A · src/ against SHA256SUMS');
const sums = readFileSync(path.join(HERE, 'SHA256SUMS'), 'utf8').split('\n').filter(Boolean);
check(sums.length === 12, `SHA256SUMS lists ${sums.length} files`);
for (const entry of sums) {
  const [expected, file] = entry.trim().split(/\s+\*?/);
  const actual = sha(path.join(HERE, file));
  check(actual === expected, `${file} ${actual.slice(0, 16)}… ${actual === expected ? 'equal' : 'NOT EQUAL, expected ' + expected.slice(0, 16)}`);
}

// ---------------------------------------------------------------- B  decomposition
line('\n## B · Decomposition of the example turn');
const result = decompose(EXAMPLE_TURN);
const { event, state, views, mapping } = result;
const split = state.split;
line(`Runtime: ${result.runtime.runtime_id} · ${result.runtime.component_coverage} · ${result.runtime.view_coverage}`);
line(`Source event: source_id=${event.source_id} speaker=${event.speaker} observed_at=${event.observed_at}`);
check(split.schema_version === 'sxa.engine2-source-split.v1', `Split ${split.split_id} · schema ${split.schema_version}`);
check(split.fibers.length === 6, `Fibers: ${split.fibers.length} (${split.fibers.map((f) => f.kind).join(' · ')})`);
check(split.loss_receipt.omitted_count === 2,
  `Loss receipt of the split: selected=${split.loss_receipt.selected_payload_keys.length} omitted=${split.loss_receipt.omitted_count} (${split.loss_receipt.omitted_payload_keys.join(',')}) exact_inverse_claimed=${split.loss_receipt.exact_inverse_claimed}`);
check(state.graph.nodes.length === 13 && state.graph.edges.length === 12,
  `Graph ${state.graph.graph_id}: ${state.graph.nodes.length} nodes, ${state.graph.edges.length} edges, ${state.graph.hyperedges.length} hyperedges, semantic_inference_performed=${state.graph.semantic_inference_performed}`);
check(state.registry.slot_count === 6, `Slot registry ${state.registry.registry_id}: ${state.registry.slot_count} slots`);
check(state.frontier.frontier.length === 2,
  `Frontier: ${state.frontier.frontier.length} selected, ${state.frontier.residuals.length} residual · rule ${state.frontier.selection_rule}`);
const twice = JSON.stringify(decompose(EXAMPLE_TURN).views) === JSON.stringify(views);
check(twice, 'Second run yields the same six views (deterministic, no randomness, no clock)');

// ---------------------------------------------------------------- C  six projections
line('\n## C · Six projections');
check(runtime.ALL_VIEW_PROFILES.length === 6 && !runtime.ALL_VIEW_PROFILES.includes('THEORY_HOLON_MAP') && !runtime.ALL_VIEW_PROFILES.includes('BOOK_TREE'),
  `View profiles: ${runtime.ALL_VIEW_PROFILES.join(' · ')}`);
const wording = [
  ...STEPS.map((s) => EXAMPLE_TURN.steps[s.key].text),
  EXAMPLE_TURN.attachments.attachment_note.text,
];
for (const profile of runtime.ALL_VIEW_PROFILES) {
  const entry = views[profile];
  if (!entry || !entry.ok) {
    check(false, `${profile}: HOLD ${entry ? entry.reason : 'no entry'}`);
    continue;
  }
  const v = entry.view;
  const noWording = !wording.some((sentence) => JSON.stringify(v).includes(sentence));
  check(v.profile === profile && v.schema_version === 'sxa.engine2-loss-aware-view.v2' && noWording,
    `${profile.padEnd(17)} size ${String(viewSize(v)).padStart(2)} · source_payload_included=${v.loss_receipt.source_payload_included} · canonical_state=${v.canonical_state}`);
}

// ---------------------------------------------------------------- D  six renderers
line('\n## D · Six renderers against the DOM stand-in');
const rendered = {};
for (const profile of runtime.ALL_VIEW_PROFILES) {
  const module = RENDERERS[profile];
  try {
    const root = module.render(views[profile].view);
    rendered[profile] = root;
    const footer = find(root, 'loss-footer');
    const noWording = !wording.some((sentence) => root.textContent.includes(sentence));
    check(footer.length === 1 && noWording && root.classList.contains('view'),
      `${profile.padEnd(17)} "${module.title}" ${String(count(root)).padStart(3)} elements · loss footer: ${footer.length === 1 ? 'yes' : 'NO'} · source wording in picture: ${noWording ? 'no' : 'YES'}`);
  } catch (error) {
    check(false, `${profile}: renderer aborts: ${error.message}`);
  }
}

// ---------------------------------------------------------------- E  step -> locations
line('\n## E · Mapping step -> locations per view (number of elements found)');
for (const profile of runtime.ALL_VIEW_PROFILES) {
  if (!rendered[profile]) continue;
  const numbers = mapping.map((entry) => findLocations(rendered[profile], profile, views[profile].view, entry).length);
  check(numbers.every((n) => n >= 1), `${profile.padEnd(17)} ${numbers.join(' ')}`);
}

// ---------------------------------------------------------------- F  holds
line('\n## F · Kernel holds');
function holds(name, expected, run) {
  try {
    run();
    check(false, `${name}: no hold`);
  } catch (error) {
    check(error.code === expected, `${name}: ${error.code}`);
  }
}
const rt = runtime.createEngine2Runtime();
holds('unknown view profile', 'HOLD_ENGINE2_VIEW_PROFILE_NOT_IMPLEMENTED', () => rt.compileView(state, 'STAGE'));
holds('removed view THEORY_HOLON_MAP', 'HOLD_ENGINE2_VIEW_PROFILE_NOT_IMPLEMENTED', () => rt.compileView(state, 'THEORY_HOLON_MAP'));
holds('removed view BOOK_TREE', 'HOLD_ENGINE2_VIEW_PROFILE_NOT_IMPLEMENTED', () => rt.compileView(state, 'BOOK_TREE'));
holds('source event with authority', 'HOLD_ENGINE2_AUTHORITY_OR_D4_PROMOTION', () => {
  const { event: e, fiberProfile } = turnToSourceEvent(EXAMPLE_TURN);
  rt.ingest({ ...e, authority: 'example-authority' }, fiberProfile);
});
holds('fiber without payload key', 'HOLD_ENGINE2_FIBER_PAYLOAD_MISSING', () => {
  const { event: e, fiberProfile } = turnToSourceEvent(EXAMPLE_TURN);
  const without = { ...e, payload: { ...e.payload } };
  delete without.payload.receipt;
  rt.ingest(without, fiberProfile);
});
holds('source event without speaker field', 'HOLD_ENGINE2_SOURCE_FIELD', () => {
  const { event: e, fiberProfile } = turnToSourceEvent(EXAMPLE_TURN);
  rt.ingest({ ...e, speaker: '' }, fiberProfile);
});

line(`\n## Result: ${missing === 0 ? 'nothing missing' : missing + ' item(s) MISSING'}`);
process.exit(missing === 0 ? 0 : 1);
