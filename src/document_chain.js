// Document chain: from a real, structured project document to the six views of Engine 2.
//
// What happens here, in one sentence: a corpus (produced by an external corpus-building tool,
// not included in this package, from a set of bound source files) becomes a valid Engine 2
// source event, is sent through the whole chain - split, semantic graph, slot registry,
// possibilities, frontier - and at the end all six loss-aware views stand with content.
//
// Two rules this package holds to and that this module does not break:
//   1. NOTHING is interpreted. Cuts are made at headings. What a heading says
//      is taken over, not construed.
//   2. Whatever is omitted is counted and reported. A view is never the source.
//
// Pure and deterministic: no clock, no randomness. Same input, same output.
//
// Expected corpus shape (as delivered by the external tool):
//   { area, title, cut_rule, parts: [{ file, role, sha256, path,
//       sections: [{ heading, level, chars, excerpt, complete }] }] }

import { createEngine2Runtime, ALL_VIEW_PROFILES } from './engine2_runtime.mjs';
import { sha256Hex } from './sha256_sync.js';

// Engine 2 allows at most 16 fibers per split (validateFiberProfile).
export const MAX_FIBERS = 16;
// And at most 64 candidates in the possibility space (createEngine2Runtime).
export const MAX_CANDIDATES = 64;

function shorten(text, length = 60) {
  return String(text).replace(/\s+/g, ' ').trim().slice(0, length);
}

// Fiber kinds must be unique. Identical headings get a number appended
// instead of one of them disappearing.
function makeUnique(names) {
  const seen = new Map();
  return names.map((name) => {
    const base = name || 'untitled';
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

/**
 * All sections of a corpus flattened in sequence, with the origin of each section.
 */
export function flattenSections(corpus) {
  const flat = [];
  for (const part of corpus.parts || []) {
    for (const section of part.sections || []) {
      flat.push({
        file: part.file,
        role: part.role,
        source_sha256: part.sha256,
        ...section,
      });
    }
  }
  return flat;
}

/**
 * Build a valid Engine 2 source event from a corpus.
 * The fiber kind carries the REAL heading - so the state tree and the timeline
 * show real names and not placeholders.
 */
export function corpusToEvent(corpus, options = {}) {
  const all = flattenSections(corpus);
  if (all.length === 0) {
    throw new Error(`Corpus ${corpus.area || '?'} has no sections.`);
  }
  const limit = Math.max(1, Math.min(MAX_FIBERS, options.maxFibers || MAX_FIBERS));
  const selected = all.slice(0, limit);
  const remaining = all.slice(limit);

  const kinds = makeUnique(selected.map((s) => shorten(s.heading)));
  const payload = {};
  selected.forEach((s, i) => {
    payload[`section_${String(i + 1).padStart(2, '0')}`] = {
      heading: s.heading,
      level: s.level,
      file: s.file,
      role: s.role,
      chars: s.chars,
      excerpt: s.excerpt,
      complete: s.complete,
    };
  });
  // The unselected ones still go into the payload: only then does the loss receipt count them.
  remaining.forEach((s, i) => {
    payload[`remaining_${String(i + 1).padStart(3, '0')}`] = {
      heading: s.heading,
      file: s.file,
    };
  });

  const digestBasis = JSON.stringify({
    area: corpus.area,
    parts: (corpus.parts || []).map((p) => ({ file: p.file, sha256: p.sha256 })),
  });

  const event = {
    source_id: `corpus:${corpus.area || 'none'}`,
    source_digest: sha256Hex(digestBasis),
    speaker: options.speaker || 'Project corpus',
    // No invented date. If none is known, that is what it says, and the timeline shows it.
    observed_at: options.observedAt || 'UNBOUND',
    verbatim_pointer: (corpus.parts || []).map((p) => p.path).join(' | ') || 'UNBOUND',
    payload,
    uncertainty: {
      cut: corpus.cut_rule || 'at headings',
      interpreted: false,
      excerpt_chars: 400,
      sections_total: all.length,
      sections_as_fiber: selected.length,
    },
    holds: remaining.length > 0
      ? [`HOLD_FIBER_LIMIT: ${remaining.length} of ${all.length} sections lie outside the fiber limit ${limit}`]
      : [],
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED',
  };

  const fiberProfile = {
    fibers: selected.map((s, i) => ({
      kind: kinds[i],
      payload_key: `section_${String(i + 1).padStart(2, '0')}`,
    })),
  };

  return { event, fiberProfile, selected, remaining, all };
}

/**
 * The whole chain. The result is the runtime state that compileView needs for ALL six profiles.
 * Without graph, registry and frontier, views stay empty - that is why everything runs here.
 */
export function corpusToState(corpus, options = {}) {
  const rt = options.runtime || createEngine2Runtime();
  const { event, fiberProfile, selected, remaining, all } = corpusToEvent(corpus, options);

  const split = rt.ingest(event, fiberProfile);

  // Semantic binding: each fiber is explicitly bound as what it is - a section.
  // semantic_inference_performed therefore stays false: bound, not inferred.
  const bindings = split.fibers.map((fiber, i) => ({
    binding_id: `binding_${String(i + 1).padStart(2, '0')}`,
    fiber_id: fiber.fiber_id,
    semantic_type: 'SECTION',
    labels: [fiber.kind, selected[i] ? selected[i].file : 'unknown file'],
  }));
  const graph = rt.compileSemantics(split, bindings);

  // Slots: at most nine, so the slot landscape shows three full lanes.
  const slotCount = Math.max(1, Math.min(9, split.fibers.length));
  const slots = split.fibers.slice(0, slotCount).map((fiber, i) => ({
    id: `slot_${String(i + 1).padStart(2, '0')}`,
    kind: 'SECTION_SLOT',
    kernel: { node_id: fiber.fiber_id },
    state: 'OPEN',
    relations: [],
    ports: [],
    view_profiles: ['STATE_TREE', 'SLOT_LANDSCAPE'],
    generators: [],
    operator_candidates: [],
    latent_children: [],
    active_frontier: [],
    source_refs: [fiber.fiber_id],
    provenance: {
      corpus: corpus.area,
      file: selected[i] ? selected[i].file : null,
      source_sha256: selected[i] ? selected[i].source_sha256 : null,
    },
    uncertainty: ['heading and excerpt only, no full text'],
    preservation_profile: 'SOURCE_PRESERVING',
    residual_loss: { excerpt_chars: 400 },
    authority: null,
    holds: [],
    return_contract: { return: 'read only' },
  }));
  const registry = rt.registerHolons(graph, slots);

  // Possibilities and frontier: the order in the document is the only ranking the
  // data supports. Earlier sections get higher relevance - that is an ordering,
  // not an assessment, and it is stated as such in the result.
  const possible = rt.generatePossibilities(registry, {
    generator_id: `gen_${corpus.area || 'none'}`,
    max_candidates: Math.min(MAX_CANDIDATES, Math.max(1, slotCount * 2)),
    seeds: slots.map((slot, i) => ({
      seed_id: `seed_${String(i + 1).padStart(2, '0')}`,
      slot_id: slot.id,
      relevance: slotCount > 1 ? (slotCount - i) / slotCount : 1,
      wanted: i < Math.min(4, slotCount),
    })),
    operators: [{ operator_id: 'show', enabled: true, weight: 1 }],
  });
  const frontierLimit = Math.max(1, Math.min(5, possible.candidates.length));
  const frontier = rt.selectFrontier(possible.candidates, frontierLimit);

  return {
    split,
    graph,
    registry,
    frontier,
    provenance: {
      area: corpus.area,
      title: corpus.title,
      files: (corpus.parts || []).map((p) => ({ file: p.file, sha256: p.sha256, role: p.role })),
      sections_total: all.length,
      sections_shown: selected.length,
      sections_outside: remaining.length,
      ranking: 'document order, not an assessment',
    },
  };
}

/**
 * All six views at once. Each comes with its loss receipt.
 * If a view fails, the reason is recorded instead of a crash.
 */
export function allViews(state, options = {}) {
  const rt = options.runtime || createEngine2Runtime();
  const result = {};
  for (const profile of ALL_VIEW_PROFILES) {
    try {
      result[profile] = { ok: true, view: rt.compileView(state, profile) };
    } catch (error) {
      result[profile] = { ok: false, reason: error.message };
    }
  }
  return result;
}

/**
 * How many entries a view actually shows. For the balance and for the footer.
 */
export function viewSize(view) {
  const v = (view && view.view) || {};
  const lists = [v.children, v.chapters, v.events, v.bubbles, v.panels, v.slots, v.nodes, v.selected];
  for (const list of lists) {
    if (Array.isArray(list)) return list.length;
  }
  return 0;
}

export { ALL_VIEW_PROFILES };
