// turn.js · Example, not part of the core (adapted copy from the prototype).
//
// What is in here:
//   1. EXAMPLE_TURN          an invented turn with six steps (example content, nothing from real sessions)
//   2. turnToSourceEvent()   the translation turn -> Engine 2 source event (the missing piece)
//   3. buildState()          the Engine 2 chain up to the runtime state that compileView needs
//   4. decompose()           everything together: event, state, six views, mapping step -> fiber
//
// Everything that computes comes from src/ (kernel, runtime, SHA-256, allViews).
// This file touches no DOM; the check script (check.mjs) uses it.
// Pure and deterministic: no clock, no randomness, no network.

import { createEngine2Runtime, ALL_VIEW_PROFILES } from '../src/engine2_runtime.mjs';
import { allViews, viewSize } from '../src/document_chain.js';
import { sha256Hex } from '../src/sha256_sync.js';

/** The six steps of the chain, in fixed order. */
export const STEPS = Object.freeze([
  Object.freeze({ key: 'input', kind: 'INPUT', name: 'Input', origin: 'human' }),
  Object.freeze({ key: 'understood', kind: 'UNDERSTOOD', name: 'Understood', origin: 'system' }),
  Object.freeze({ key: 'path', kind: 'PATH', name: 'Path', origin: 'system' }),
  Object.freeze({ key: 'work', kind: 'WORK', name: 'Work', origin: 'system' }),
  Object.freeze({ key: 'output', kind: 'OUTPUT', name: 'Output', origin: 'system' }),
  Object.freeze({ key: 'receipt', kind: 'RECEIPT', name: 'Receipt', origin: 'system' }),
]);

/**
 * EXAMPLE. Invented content, no real conversation, no account, no history.
 * The time is an example time, not a measured one.
 */
export const EXAMPLE_TURN = Object.freeze({
  mark: 'EXAMPLE',
  id: 'example:turn-0001',
  place: 'Example conversation',
  observed_at: '2026-01-01T09:00:00+01:00',
  steps: Object.freeze({
    input: Object.freeze({
      speaker: 'Human',
      text: 'Here is my note from the planning meeting. Summarize the note and suggest three next steps. Please use simple sentences.',
    }),
    understood: Object.freeze({
      speaker: 'System',
      text: 'Task: summarize the note, suggest three next steps, simple sentences.',
    }),
    path: Object.freeze({
      speaker: 'System',
      text: 'Answer directly. No follow-up question, no tool.',
    }),
    work: Object.freeze({
      speaker: 'System',
      text: 'Note read. Four points found, three steps ordered by urgency. One round.',
    }),
    output: Object.freeze({
      speaker: 'System',
      text: 'The note records four points. The date for the presentation is fixed, the room is still open. Two slides are too long, one figure is still missing. First step: book the room. Second step: shorten the two slides. Third step: ask for the missing figure.',
    }),
    receipt: Object.freeze({
      speaker: 'System',
      text: 'Turn completed and recorded.',
    }),
  }),
  // Belongs to the turn but does NOT become a fiber. This shows what the loss footer can do.
  attachments: Object.freeze({
    attachment_note: Object.freeze({
      title: 'Note planning meeting',
      text: 'Presentation on Thursday. Room not booked yet. Slides 3 and 4 too long. Number of participants missing.',
    }),
    intermediate_states: Object.freeze(['Draft 1 discarded', 'Draft 2 adopted']),
  }),
});

function nn(number) {
  return String(number).padStart(2, '0');
}

/**
 * The translation turn -> source event.
 *
 * Cut used by this example: ONE turn = ONE source event, the six steps = six fibers.
 * Consequence: Engine 2 knows exactly one speaker and exactly one time per source event
 * (engine2_kernel.mjs: validateSourceEvent, spine). A turn has two speakers. The speaker
 * of each step is therefore stored in the fiber payload; the event's speaker field stays
 * UNBOUND and the reason is recorded in holds and uncertainty. Nothing is invented.
 */
export function turnToSourceEvent(turn) {
  const payload = {};
  for (const step of STEPS) {
    const content = turn.steps[step.key];
    payload[step.key] = {
      step: step.name,
      origin: step.origin,
      speaker: content.speaker,
      text: content.text,
    };
  }
  for (const key of Object.keys(turn.attachments || {})) {
    payload[key] = JSON.parse(JSON.stringify(turn.attachments[key]));
  }

  const event = {
    source_id: turn.id,
    source_digest: sha256Hex(JSON.stringify({ v: 'example.turn.v1', id: turn.id, payload })),
    speaker: 'UNBOUND',
    observed_at: turn.observed_at,
    verbatim_pointer: `EXAMPLE#${turn.id}`,
    payload,
    uncertainty: {
      example_content: true,
      interpreted: false,
      speaker: 'A turn has two speakers, the source event only one field. The speaker of each step is in the payload.',
      speaker_per_step: Object.fromEntries(STEPS.map((s) => [s.key, turn.steps[s.key].speaker])),
      time: 'One time per source event. This decomposition does not yield times per step.',
    },
    holds: ['HOLD_EXAMPLE_SPEAKER_PER_STEP_NOT_IN_KERNEL'],
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED',
  };

  const fiberProfile = {
    fibers: STEPS.map((step) => ({ kind: step.kind, payload_key: step.key })),
  };

  return { event, fiberProfile };
}

/**
 * The Engine 2 chain up to the runtime state. Built like corpusToState in
 * src/document_chain.js, only with chain steps instead of document sections.
 *
 * The kernel explicitly requires two inputs and does not infer them itself:
 *   relevance (0..1) and wanted (true/false) per seed. Rule of this example, for the example only:
 *   relevance = position in the chain (earlier = higher), wanted = input and output.
 */
export function buildState(event, fiberProfile, options = {}) {
  const rt = options.runtime || createEngine2Runtime();
  const wanted = options.wanted || ['input', 'output'];

  const split = rt.ingest(event, fiberProfile);

  const bindings = split.fibers.map((fiber, i) => ({
    binding_id: `binding_${nn(i + 1)}`,
    fiber_id: fiber.fiber_id,
    semantic_type: 'CHAIN_STEP',
    labels: [fiber.kind],
  }));
  const graph = rt.compileSemantics(split, bindings);

  const slots = split.fibers.map((fiber, i) => ({
    id: `slot_${nn(i + 1)}`,
    kind: 'CHAIN_STEP_SLOT',
    kernel: { node_id: fiber.fiber_id },
    state: 'OPEN',
    relations: [],
    ports: [],
    view_profiles: [...ALL_VIEW_PROFILES],
    generators: [],
    operator_candidates: [],
    latent_children: [],
    active_frontier: [],
    source_refs: [fiber.fiber_id],
    provenance: { source: event.source_id, example_content: true },
    uncertainty: ['Example content'],
    preservation_profile: 'SOURCE_PRESERVING',
    residual_loss: {},
    authority: null,
    holds: [],
    return_contract: { return: 'read only' },
  }));
  const registry = rt.registerHolons(graph, slots);

  const count = slots.length;
  const possible = rt.generatePossibilities(registry, {
    generator_id: 'gen_example_turn',
    max_candidates: count,
    seeds: slots.map((slot, i) => ({
      seed_id: `seed_${nn(i + 1)}`,
      slot_id: slot.id,
      relevance: count > 1 ? (count - i) / count : 1,
      wanted: wanted.includes(split.fibers[i].payload_key),
    })),
    operators: [{ operator_id: 'show', enabled: true, weight: 1 }],
  });
  const frontierLimit = Math.max(1, Math.min(wanted.length || 1, possible.candidates.length));
  const frontier = rt.selectFrontier(possible.candidates, frontierLimit);

  return { split, graph, registry, frontier, possible, bindings };
}

/**
 * Everything together for one turn.
 * @returns {{event, fiberProfile, state, views, mapping, profiles, runtime}}
 */
export function decompose(turn = EXAMPLE_TURN) {
  const rt = createEngine2Runtime();
  const { event, fiberProfile } = turnToSourceEvent(turn);
  const state = buildState(event, fiberProfile, { runtime: rt });
  const views = allViews(state, { runtime: rt });
  const mapping = state.split.fibers.map((fiber, i) => ({
    index: i,
    step: fiber.payload_key,
    kind: fiber.kind,
    fiber_id: fiber.fiber_id,
    binding_id: state.bindings[i].binding_id,
    slot_id: state.registry.slots[i].id,
  }));
  return { event, fiberProfile, state, views, mapping, profiles: [...ALL_VIEW_PROFILES], runtime: rt.metadata };
}

export { ALL_VIEW_PROFILES, viewSize };

// ---------------------------------------------------------------------------
// Mapping step -> locations in a rendered view
// ---------------------------------------------------------------------------
// Uses only what the renderers themselves write onto their elements (classes and data fields)
// and what is in the Engine 2 view (identifiers, sequence numbers). No text comparison.
// Walks children / classList / dataset and needs no document.

function collect(root, className, hits = []) {
  for (const child of Array.from(root.children || [])) {
    if (child.classList && child.classList.contains(className)) hits.push(child);
    collect(child, className, hits);
  }
  return hits;
}

export function findLocations(root, profile, view, entry) {
  const v = (view && view.view) || {};
  const withField = (className, field, value) => (value === undefined || value === null
    ? []
    : collect(root, className).filter((k) => k.dataset && k.dataset[field] === String(value)));

  if (profile === 'STATE_TREE') return withField('state-tree__child', 'id', entry.fiber_id);
  if (profile === 'BUBBLE_STREAM') {
    const bubble = (v.bubbles || []).find((b) => b.id === entry.fiber_id);
    return withField('view__bubble', 'sequence', bubble && bubble.sequence);
  }
  if (profile === 'COMIC') {
    const panel = (v.panels || []).find((p) => p.source_ref === entry.fiber_id);
    return withField('view__panel', 'panel', panel && panel.panel);
  }
  if (profile === 'TIMELINE') {
    const event = (v.events || []).find((e) => e.source_ref === entry.fiber_id);
    return withField('view__event', 'sequence', event && event.sequence);
  }
  if (profile === 'SLOT_LANDSCAPE') {
    const slot = (v.slots || []).find((s) => s.id === entry.slot_id);
    return withField('view__slot', 'position', slot && slot.position);
  }
  if (profile === 'ATTRACTOR_MAP') {
    // The entries of this view carry no data field. Mapping via the position in the list:
    // the renderer draws selected and residuals in the order of the view.
    const hits = [];
    for (const [className, list] of [['view__column--selected', v.selected], ['view__column--residual', v.residuals]]) {
      const column = collect(root, className)[0];
      if (!column) continue;
      const rows = collect(column, 'view__entry');
      (list || []).forEach((candidate, i) => {
        if (candidate && candidate.slot_id === entry.slot_id && rows[i]) hits.push(rows[i]);
      });
    }
    return hits;
  }
  return [];
}
