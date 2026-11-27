'use strict';

import { sha256Hex } from './sha256_sync.js';

const DEFAULT_FIBERS = Object.freeze([
  {kind: 'KERNEL', payload_key: 'kernel'},
  {kind: 'RELATION', payload_key: 'relations'},
  {kind: 'DYNAMICS', payload_key: 'dynamics'},
  {kind: 'GOVERNANCE', payload_key: 'governance'},
  {kind: 'REPRESENTATION', payload_key: 'representation'}
]);

const IMPLEMENTED_VIEW_PROFILES = Object.freeze([
  'STATE_TREE', 'BUBBLE_STREAM'
]);

function hold(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code);
  error.code = code;
  throw error;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function stableDigest(value) {
  return sha256Hex(JSON.stringify(value));
}

function requireString(value, code, field) {
  if (typeof value !== 'string' || value.trim() === '') hold(code, field);
}

function validateSourceEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) hold('HOLD_ENGINE2_SOURCE_SHAPE');
  ['source_id', 'source_digest', 'speaker', 'observed_at', 'verbatim_pointer']
    .forEach((field) => requireString(event[field], 'HOLD_ENGINE2_SOURCE_FIELD', field));
  if (!/^[a-f0-9]{64}$/i.test(event.source_digest)) hold('HOLD_ENGINE2_SOURCE_DIGEST');
  if (!event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)) {
    hold('HOLD_ENGINE2_SOURCE_PAYLOAD');
  }
  if (!Object.hasOwn(event, 'uncertainty') || !Array.isArray(event.holds)) {
    hold('HOLD_ENGINE2_SOURCE_BOUNDARY_FIELDS');
  }
  if (event.authority !== null || event.external_effects !== 0 || event.d4 !== 'NOT_REACHED') {
    hold('HOLD_ENGINE2_AUTHORITY_OR_D4_PROMOTION');
  }
  return true;
}

function validateFiberProfile(profile = {}) {
  const fibers = profile.fibers || DEFAULT_FIBERS;
  if (!Array.isArray(fibers) || fibers.length < 1 || fibers.length > 16) {
    hold('HOLD_ENGINE2_FIBER_PROFILE_CARDINALITY');
  }
  const keys = new Set();
  const kinds = new Set();
  fibers.forEach((fiber) => {
    requireString(fiber.kind, 'HOLD_ENGINE2_FIBER_KIND', 'kind');
    requireString(fiber.payload_key, 'HOLD_ENGINE2_FIBER_PAYLOAD_KEY', 'payload_key');
    if (keys.has(fiber.payload_key) || kinds.has(fiber.kind)) hold('HOLD_ENGINE2_FIBER_PROFILE_DUPLICATE');
    keys.add(fiber.payload_key);
    kinds.add(fiber.kind);
  });
  return fibers;
}

function splitSourceEvent(event, profile = {}) {
  validateSourceEvent(event);
  const fibers = validateFiberProfile(profile);
  const original = JSON.stringify(event);
  const selectedKeys = fibers.map((fiber) => fiber.payload_key);
  const missing = selectedKeys.filter((key) => !Object.hasOwn(event.payload, key));
  if (missing.length) hold('HOLD_ENGINE2_FIBER_PAYLOAD_MISSING', missing.join(','));

  const spine = {
    source_id: event.source_id,
    source_digest: event.source_digest,
    speaker: event.speaker,
    observed_at: event.observed_at,
    verbatim_pointer: event.verbatim_pointer,
    uncertainty: clone(event.uncertainty),
    holds: clone(event.holds),
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
  const typedFibers = fibers.map((fiber, index) => ({
    fiber_id: `${event.source_id}::${String(index + 1).padStart(2, '0')}::${fiber.kind}`,
    kind: fiber.kind,
    payload_key: fiber.payload_key,
    payload: clone(event.payload[fiber.payload_key]),
    provenance_spine: event.source_id,
    source_digest: event.source_digest,
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  }));
  const omittedKeys = Object.keys(event.payload).filter((key) => !selectedKeys.includes(key)).sort();
  const result = {
    schema_version: 'sxa.engine2-source-split.v1',
    split_id: `ENGINE2-SPLIT-${stableDigest({source: event.source_digest, selectedKeys}).slice(0, 16)}`,
    status: 'LOCAL_COMPONENT_EVIDENCE',
    spine,
    fibers: typedFibers,
    loss_receipt: {
      exact_inverse_claimed: false,
      selected_payload_keys: [...selectedKeys],
      omitted_payload_keys: omittedKeys,
      omitted_count: omittedKeys.length,
      interpretation_added: false
    },
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
  if (JSON.stringify(event) !== original) hold('HOLD_ENGINE2_SOURCE_MUTATION');
  return result;
}

function selectFiniteFrontier(candidates, limit) {
  if (!Array.isArray(candidates) || candidates.length < 1) hold('HOLD_ENGINE2_POTENTIAL_EMPTY');
  if (!Number.isInteger(limit) || limit < 1 || limit > candidates.length) {
    hold('HOLD_ENGINE2_FRONTIER_LIMIT');
  }
  const ids = new Set();
  const normalized = candidates.map((candidate) => {
    requireString(candidate.id, 'HOLD_ENGINE2_CANDIDATE_ID', 'id');
    if (ids.has(candidate.id)) hold('HOLD_ENGINE2_CANDIDATE_DUPLICATE', candidate.id);
    ids.add(candidate.id);
    if (typeof candidate.relevance !== 'number' || !Number.isFinite(candidate.relevance) ||
        candidate.relevance < 0 || candidate.relevance > 1) hold('HOLD_ENGINE2_RELEVANCE_RANGE', candidate.id);
    if (typeof candidate.wanted !== 'boolean') hold('HOLD_ENGINE2_WANTED_FIELD', candidate.id);
    return clone(candidate);
  });
  const ordered = normalized.sort((left, right) =>
    Number(right.wanted) - Number(left.wanted) ||
    right.relevance - left.relevance ||
    left.id.localeCompare(right.id));
  return {
    schema_version: 'sxa.engine2-frontier-selection.v1',
    status: 'LOCAL_COMPONENT_EVIDENCE',
    potential_size: ordered.length,
    frontier_limit: limit,
    frontier: ordered.slice(0, limit),
    residuals: ordered.slice(limit),
    selection_rule: 'WANTED_DESC__EXPLICIT_RELEVANCE_DESC__ID_ASC',
    semantic_inference_performed: false,
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function gateLocalFixture(frontierResult, decision) {
  if (!frontierResult || !Array.isArray(frontierResult.frontier)) hold('HOLD_ENGINE2_FRONTIER_SHAPE');
  if (!decision || typeof decision !== 'object') hold('HOLD_ENGINE2_HUMAN_DECISION');
  requireString(decision.decision_id, 'HOLD_ENGINE2_HUMAN_DECISION', 'decision_id');
  if (decision.authority !== null || decision.external_effects !== 0 || decision.d4 !== 'NOT_REACHED') {
    hold('HOLD_ENGINE2_AUTHORITY_OR_D4_PROMOTION');
  }
  if (decision.verdict === 'REJECT') {
    return {
      status: 'HOLD_HUMAN_REJECTED_LOCAL_FIXTURE',
      decision_id: decision.decision_id,
      authorized_ids: [],
      authority: null,
      external_effects: 0,
      d4: 'NOT_REACHED'
    };
  }
  if (decision.verdict !== 'APPROVE_LOCAL_FIXTURE') hold('HOLD_ENGINE2_HUMAN_GO');
  if (!Array.isArray(decision.selected_ids) || decision.selected_ids.length < 1) {
    hold('HOLD_ENGINE2_HUMAN_SELECTION');
  }
  const frontierIds = new Set(frontierResult.frontier.map((item) => item.id));
  if (decision.selected_ids.some((id) => !frontierIds.has(id))) hold('HOLD_ENGINE2_SELECTION_OUTSIDE_FRONTIER');
  return {
    schema_version: 'sxa.engine2-local-fixture-gate.v1',
    status: 'AUTHORIZED_LOCAL_FIXTURE_ONLY',
    decision_id: decision.decision_id,
    authorized_ids: [...decision.selected_ids],
    forbidden: ['EXTERNAL_EFFECT', 'PROMPT_EXECUTION', 'ROUTING', 'SOURCE_MUTATION', 'D4_PROMOTION'],
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function projectView(splitResult, profile) {
  if (!splitResult || !Array.isArray(splitResult.fibers) || !splitResult.spine) {
    hold('HOLD_ENGINE2_SPLIT_RESULT_SHAPE');
  }
  if (!IMPLEMENTED_VIEW_PROFILES.includes(profile)) hold('HOLD_ENGINE2_VIEW_PROFILE_NOT_IMPLEMENTED', profile);
  const fibers = clone(splitResult.fibers);
  let view;
  if (profile === 'STATE_TREE') {
    view = {root: splitResult.spine.source_id, children: fibers.map((fiber) => ({id: fiber.fiber_id, kind: fiber.kind}))};
  } else {
    view = {stream_source: splitResult.spine.source_id, bubbles: fibers.map((fiber, index) => ({sequence: index + 1, id: fiber.fiber_id, speaker: splitResult.spine.speaker, kind: fiber.kind}))};
  }
  return {
    schema_version: 'sxa.engine2-loss-aware-view.v1',
    status: 'LOCAL_COMPONENT_EVIDENCE',
    profile,
    canonical_state: false,
    source_digest: splitResult.spine.source_digest,
    view,
    loss_receipt: {
      exact_inverse_claimed: false,
      source_payload_included: false,
      source_order_preserved: true,
      inherited_split_loss: clone(splitResult.loss_receipt)
    },
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function proposeReweave(baseState, validatedReturn) {
  if (!baseState || typeof baseState !== 'object' || !Array.isArray(baseState.proposed_deltas)) {
    hold('HOLD_ENGINE2_BASE_STATE');
  }
  if (!validatedReturn || !['PASS', 'PASS_WITH_HOLDS'].includes(validatedReturn.validation_result)) {
    hold('HOLD_ENGINE2_VALIDATED_RETURN');
  }
  if (validatedReturn.source_digest !== baseState.source_digest) hold('HOLD_ENGINE2_REWEAVE_SOURCE_DRIFT');
  if (validatedReturn.authority !== null || validatedReturn.external_effects !== 0 || validatedReturn.d4 !== 'NOT_REACHED') {
    hold('HOLD_ENGINE2_AUTHORITY_OR_D4_PROMOTION');
  }
  const next = clone(baseState);
  next.proposed_deltas.push({
    proposal_id: validatedReturn.proposal_id,
    source_digest: validatedReturn.source_digest,
    delta: clone(validatedReturn.delta),
    receipt_id: validatedReturn.receipt_id,
    status: 'PROPOSAL_ONLY_NOT_COMMITTED'
  });
  next.authority = null;
  next.external_effects = 0;
  next.d4 = 'NOT_REACHED';
  return next;
}

export {
  DEFAULT_FIBERS,
  IMPLEMENTED_VIEW_PROFILES,
  validateSourceEvent,
  splitSourceEvent,
  selectFiniteFrontier,
  gateLocalFixture,
  projectView,
  proposeReweave
};
