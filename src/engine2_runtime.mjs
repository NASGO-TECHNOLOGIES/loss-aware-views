'use strict';

import { sha256Hex } from './sha256_sync.js';
import * as V1 from './engine2_kernel.mjs';
import * as NATIVE from './engine2_native_hypergraph.mjs';
const compileNativeHypergraph = NATIVE.compileNativeHypergraph;

const ALL_COMPONENTS = Object.freeze([
  'EVENT_INGESTOR',
  'SEMANTIC_COMPILER',
  'HOLON_SLOT_REGISTRY',
  'POSSIBILITY_GENERATOR',
  'FRONTIER_SELECTOR',
  'ACTUALIZATION_GATE',
  'VIEW_COMPILER',
  'PROMPT_COMPILER',
  'EXECUTION_ROUTER',
  'RECEIPT_INTEGRATOR',
  'META_OBSERVER'
]);

const ALL_VIEW_PROFILES = Object.freeze([
  'STATE_TREE',
  'SLOT_LANDSCAPE',
  'BUBBLE_STREAM',
  'COMIC',
  'TIMELINE',
  'ATTRACTOR_MAP'
]);

const PROMPT_MODES = Object.freeze(['NO_FRAME', 'FRAME_ATTACHED', 'FRAME_REENTRY']);
const SLOT_REQUIRED_FIELDS = Object.freeze([
  'id', 'kind', 'kernel', 'state', 'relations', 'ports', 'view_profiles',
  'generators', 'operator_candidates', 'latent_children', 'active_frontier',
  'source_refs', 'provenance', 'uncertainty', 'preservation_profile',
  'residual_loss', 'authority', 'holds', 'return_contract'
]);

function hold(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code);
  error.code = code;
  throw error;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function digest(value) {
  return sha256Hex(JSON.stringify(value));
}

function requireString(value, code, field) {
  if (typeof value !== 'string' || value.trim() === '') hold(code, field);
}

function requireLocalBoundary(value, code = 'HOLD_ENGINE2_AUTHORITY_OR_D4_PROMOTION') {
  if (!value || value.authority !== null || value.external_effects !== 0 || value.d4 !== 'NOT_REACHED') {
    hold(code);
  }
}

function compileSemanticGraph(splitResult, bindings) {
  if (!splitResult || !splitResult.spine || !Array.isArray(splitResult.fibers)) {
    hold('HOLD_ENGINE2_SPLIT_RESULT_SHAPE');
  }
  requireLocalBoundary(splitResult);
  if (!Array.isArray(bindings)) hold('HOLD_ENGINE2_SEMANTIC_BINDINGS');

  const fiberIds = new Set(splitResult.fibers.map((fiber) => fiber.fiber_id));
  const bindingIds = new Set();
  const normalized = bindings.map((binding) => {
    requireString(binding.binding_id, 'HOLD_ENGINE2_SEMANTIC_BINDING_FIELD', 'binding_id');
    requireString(binding.fiber_id, 'HOLD_ENGINE2_SEMANTIC_BINDING_FIELD', 'fiber_id');
    requireString(binding.semantic_type, 'HOLD_ENGINE2_SEMANTIC_BINDING_FIELD', 'semantic_type');
    if (bindingIds.has(binding.binding_id)) hold('HOLD_ENGINE2_SEMANTIC_BINDING_DUPLICATE', binding.binding_id);
    if (!fiberIds.has(binding.fiber_id)) hold('HOLD_ENGINE2_SEMANTIC_BINDING_UNKNOWN_FIBER', binding.fiber_id);
    if (!Array.isArray(binding.labels) || binding.labels.some((label) => typeof label !== 'string')) {
      hold('HOLD_ENGINE2_SEMANTIC_LABELS', binding.binding_id);
    }
    bindingIds.add(binding.binding_id);
    return clone(binding);
  });

  const nodes = [
    {id: splitResult.spine.source_id, type: 'SOURCE_EVENT', source_digest: splitResult.spine.source_digest},
    ...splitResult.fibers.map((fiber) => ({
      id: fiber.fiber_id,
      type: 'FIBER',
      fiber_kind: fiber.kind,
      source_digest: fiber.source_digest
    })),
    ...normalized.map((binding) => ({
      id: binding.binding_id,
      type: binding.semantic_type,
      labels: [...binding.labels],
      source_digest: splitResult.spine.source_digest
    }))
  ];
  const edges = [
    ...splitResult.fibers.map((fiber) => ({
      from: splitResult.spine.source_id,
      relation: 'HAS_SOURCE_PRESERVING_FIBER',
      to: fiber.fiber_id
    })),
    ...normalized.map((binding) => ({
      from: binding.fiber_id,
      relation: 'EXPLICITLY_BOUND_AS',
      to: binding.binding_id
    }))
  ];
  const boundFibers = new Set(normalized.map((binding) => binding.fiber_id));
  return {
    schema_version: 'sxa.engine2-typed-temporal-hypergraph.v1',
    graph_id: `ENGINE2-GRAPH-${digest({split: splitResult.split_id, normalized}).slice(0, 16)}`,
    status: 'LOCAL_COMPONENT_EVIDENCE',
    source_id: splitResult.spine.source_id,
    source_digest: splitResult.spine.source_digest,
    nodes,
    edges,
    hyperedges: [],
    explicit_binding_count: normalized.length,
    unbound_fiber_ids: splitResult.fibers.filter((fiber) => !boundFibers.has(fiber.fiber_id)).map((fiber) => fiber.fiber_id),
    semantic_inference_performed: false,
    loss_receipt: {
      exact_semantic_exhaustiveness_claimed: false,
      inherited_split_loss: clone(splitResult.loss_receipt),
      unbound_fibers_preserved: true
    },
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function registerHolonSlots(graph, slotSpecs) {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    hold('HOLD_ENGINE2_GRAPH_SHAPE');
  }
  requireLocalBoundary(graph);
  if (!Array.isArray(slotSpecs) || slotSpecs.length < 1) hold('HOLD_ENGINE2_SLOT_SPECS');
  const graphNodeIds = new Set(graph.nodes.map((node) => node.id));
  const slotIds = new Set();
  const slots = slotSpecs.map((slot) => {
    SLOT_REQUIRED_FIELDS.forEach((field) => {
      if (!Object.hasOwn(slot, field)) hold('HOLD_ENGINE2_SLOT_REQUIRED_FIELD', `${slot.id || 'UNKNOWN'}:${field}`);
    });
    requireString(slot.id, 'HOLD_ENGINE2_SLOT_ID', 'id');
    requireString(slot.kind, 'HOLD_ENGINE2_SLOT_KIND', 'kind');
    if (slotIds.has(slot.id)) hold('HOLD_ENGINE2_SLOT_DUPLICATE', slot.id);
    if (!graphNodeIds.has(slot.kernel.node_id)) hold('HOLD_ENGINE2_SLOT_UNKNOWN_GRAPH_NODE', slot.id);
    ['relations', 'ports', 'view_profiles', 'generators', 'operator_candidates', 'latent_children',
      'active_frontier', 'source_refs', 'uncertainty', 'holds'].forEach((field) => {
      if (!Array.isArray(slot[field])) hold('HOLD_ENGINE2_SLOT_ARRAY_FIELD', `${slot.id}:${field}`);
    });
    if (slot.authority !== null) hold('HOLD_ENGINE2_SLOT_AUTHORITY', slot.id);
    slotIds.add(slot.id);
    return clone(slot);
  });
  return {
    schema_version: 'sxa.engine2-holon-slot-registry.v1',
    registry_id: `ENGINE2-SLOTS-${digest({graph: graph.graph_id, slots}).slice(0, 16)}`,
    status: 'LOCAL_COMPONENT_EVIDENCE',
    graph_id: graph.graph_id,
    source_digest: graph.source_digest,
    slots,
    slot_count: slots.length,
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function generatePossibilities(registry, spec) {
  if (!registry || !Array.isArray(registry.slots)) hold('HOLD_ENGINE2_REGISTRY_SHAPE');
  requireLocalBoundary(registry);
  if (!spec || typeof spec !== 'object') hold('HOLD_ENGINE2_GENERATOR_SPEC');
  requireString(spec.generator_id, 'HOLD_ENGINE2_GENERATOR_FIELD', 'generator_id');
  if (!Array.isArray(spec.seeds) || spec.seeds.length < 1 || !Array.isArray(spec.operators) || spec.operators.length < 1) {
    hold('HOLD_ENGINE2_GENERATOR_INPUTS');
  }
  const maxCandidates = spec.max_candidates;
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 64) {
    hold('HOLD_ENGINE2_GENERATOR_BUDGET');
  }
  const slotIds = new Set(registry.slots.map((slot) => slot.id));
  const enabledOperators = spec.operators.filter((operator) => operator.enabled === true);
  if (enabledOperators.length < 1) hold('HOLD_ENGINE2_GENERATOR_NO_ENABLED_OPERATOR');
  const candidates = [];
  for (const seed of spec.seeds) {
    requireString(seed.seed_id, 'HOLD_ENGINE2_SEED_FIELD', 'seed_id');
    requireString(seed.slot_id, 'HOLD_ENGINE2_SEED_FIELD', 'slot_id');
    if (!slotIds.has(seed.slot_id)) hold('HOLD_ENGINE2_SEED_UNKNOWN_SLOT', seed.slot_id);
    if (typeof seed.relevance !== 'number' || seed.relevance < 0 || seed.relevance > 1) {
      hold('HOLD_ENGINE2_RELEVANCE_RANGE', seed.seed_id);
    }
    if (typeof seed.wanted !== 'boolean') hold('HOLD_ENGINE2_WANTED_FIELD', seed.seed_id);
    for (const operator of enabledOperators) {
      requireString(operator.operator_id, 'HOLD_ENGINE2_OPERATOR_FIELD', 'operator_id');
      const weight = operator.weight === undefined ? 1 : operator.weight;
      if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || weight > 1) {
        hold('HOLD_ENGINE2_OPERATOR_WEIGHT', operator.operator_id);
      }
      if (candidates.length >= maxCandidates) break;
      candidates.push({
        id: `P-${digest({generator: spec.generator_id, seed: seed.seed_id, operator: operator.operator_id}).slice(0, 16)}`,
        seed_id: seed.seed_id,
        slot_id: seed.slot_id,
        operator_id: operator.operator_id,
        relevance: Number((seed.relevance * weight).toFixed(6)),
        wanted: seed.wanted,
        expected_output: clone(operator.expected_output || null),
        preconditions: clone(operator.preconditions || []),
        status: 'GENERATED_LOCAL_CANDIDATE_NOT_AUTHORIZED'
      });
    }
    if (candidates.length >= maxCandidates) break;
  }
  return {
    schema_version: 'sxa.engine2-possibility-set.v1',
    possibility_set_id: `ENGINE2-POTENTIAL-${digest({registry: registry.registry_id, spec}).slice(0, 16)}`,
    status: 'LOCAL_COMPONENT_EVIDENCE',
    generator_id: spec.generator_id,
    candidates,
    candidate_count: candidates.length,
    generation_rule: 'BOUNDED_EXPLICIT_SEED_OPERATOR_PRODUCT',
    truncated_by_budget: candidates.length >= maxCandidates && spec.seeds.length * enabledOperators.length > maxCandidates,
    semantic_inference_performed: false,
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function projectView(runtimeState, profile) {
  if (!ALL_VIEW_PROFILES.includes(profile)) hold('HOLD_ENGINE2_VIEW_PROFILE_NOT_IMPLEMENTED', profile);
  if (!runtimeState || !runtimeState.split || !runtimeState.split.spine || !Array.isArray(runtimeState.split.fibers)) {
    hold('HOLD_ENGINE2_VIEW_STATE_SHAPE');
  }
  requireLocalBoundary(runtimeState.split);
  const split = runtimeState.split;
  const fibers = clone(split.fibers);
  const slots = runtimeState.registry && Array.isArray(runtimeState.registry.slots) ? clone(runtimeState.registry.slots) : [];
  const graph = runtimeState.graph && Array.isArray(runtimeState.graph.nodes) ? runtimeState.graph : {nodes: [], edges: []};
  const frontier = runtimeState.frontier && Array.isArray(runtimeState.frontier.frontier) ? runtimeState.frontier : {frontier: [], residuals: []};
  let view;
  if (profile === 'STATE_TREE') {
    view = {root: split.spine.source_id, children: fibers.map((fiber) => ({id: fiber.fiber_id, kind: fiber.kind}))};
  } else if (profile === 'SLOT_LANDSCAPE') {
    view = {registry_id: runtimeState.registry ? runtimeState.registry.registry_id : null, slots: slots.map((slot, index) => ({id: slot.id, kind: slot.kind, lane: index % 3, position: index}))};
  } else if (profile === 'BUBBLE_STREAM') {
    view = {stream_source: split.spine.source_id, bubbles: fibers.map((fiber, index) => ({sequence: index + 1, id: fiber.fiber_id, speaker: split.spine.speaker, kind: fiber.kind}))};
  } else if (profile === 'COMIC') {
    view = {title: split.spine.source_id, panels: fibers.map((fiber, index) => ({panel: index + 1, caption: fiber.kind, source_ref: fiber.fiber_id}))};
  } else if (profile === 'TIMELINE') {
    view = {origin: split.spine.observed_at, events: fibers.map((fiber, index) => ({sequence: index + 1, observed_at: split.spine.observed_at, source_ref: fiber.fiber_id, event_type: fiber.kind}))};
  } else {
    view = {
      calibration_state: 'UNMEASURED_GROUPING_ONLY',
      selected: clone(frontier.frontier),
      residuals: clone(frontier.residuals),
      attractor_claimed: false
    };
  }
  return {
    schema_version: 'sxa.engine2-loss-aware-view.v2',
    status: 'LOCAL_COMPONENT_EVIDENCE',
    profile,
    canonical_state: false,
    source_digest: split.spine.source_digest,
    view,
    loss_receipt: {
      exact_inverse_claimed: false,
      source_payload_included: false,
      source_order_preserved: true,
      profile_specific_omissions: true,
      inherited_split_loss: clone(split.loss_receipt)
    },
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function compilePromptArtifact(input) {
  if (!input || typeof input !== 'object') hold('HOLD_ENGINE2_PROMPT_INPUT');
  requireString(input.intent_id, 'HOLD_ENGINE2_PROMPT_FIELD', 'intent_id');
  requireString(input.task, 'HOLD_ENGINE2_PROMPT_FIELD', 'task');
  if (!PROMPT_MODES.includes(input.mode)) hold('HOLD_ENGINE2_PROMPT_MODE');
  let sequence;
  if (input.mode === 'NO_FRAME') {
    sequence = [{kind: 'TASK', content: input.task}];
  } else {
    if (!input.frame || typeof input.frame !== 'object') hold('HOLD_ENGINE2_FRAME_REQUIRED');
    requireString(input.frame.frame_id, 'HOLD_ENGINE2_FRAME_FIELD', 'frame_id');
    requireString(input.frame.content, 'HOLD_ENGINE2_FRAME_FIELD', 'content');
    if (input.mode === 'FRAME_ATTACHED') {
      sequence = [
        {kind: 'FRAME', frame_id: input.frame.frame_id, content: input.frame.content},
        {kind: 'TASK', content: input.task}
      ];
    } else {
      requireString(input.reentry_instruction, 'HOLD_ENGINE2_REENTRY_INSTRUCTION', 'reentry_instruction');
      sequence = [
        {kind: 'TASK', content: input.task},
        {kind: 'FRAME', frame_id: input.frame.frame_id, content: input.frame.content},
        {kind: 'REENTRY_INSTRUCTION', content: input.reentry_instruction}
      ];
    }
  }
  return {
    schema_version: 'sxa.engine2-compiled-prompt-artifact.v1',
    prompt_id: `ENGINE2-PROMPT-${digest({intent: input.intent_id, mode: input.mode, sequence}).slice(0, 16)}`,
    status: 'COMPILED_LOCAL_NOT_EXECUTED',
    intent_id: input.intent_id,
    mode: input.mode,
    sequence,
    execution_authorized: false,
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function executeLocalPlan(jobs, maxSlots = 4) {
  if (!Array.isArray(jobs) || jobs.length < 1) hold('HOLD_ENGINE2_ROUTER_JOBS');
  if (!Number.isInteger(maxSlots) || maxSlots < 1 || maxSlots > 4) hold('HOLD_ENGINE2_ROUTER_SLOT_LIMIT');
  const supported = {
    ECHO: (payload) => clone(payload),
    COUNT_ITEMS: (payload) => {
      if (!payload || !Array.isArray(payload.items)) hold('HOLD_ENGINE2_ROUTER_PAYLOAD', 'COUNT_ITEMS');
      return {count: payload.items.length};
    },
    DIGEST_INPUT: (payload) => ({sha256: digest(payload)})
  };
  const ids = new Set();
  const pending = jobs.map((job) => {
    requireString(job.job_id, 'HOLD_ENGINE2_ROUTER_JOB_FIELD', 'job_id');
    requireString(job.operation, 'HOLD_ENGINE2_ROUTER_JOB_FIELD', 'operation');
    if (ids.has(job.job_id)) hold('HOLD_ENGINE2_ROUTER_JOB_DUPLICATE', job.job_id);
    if (job.effect_class !== 'LOCAL_PURE' || job.authority !== null || job.external_effects !== 0 || job.d4 !== 'NOT_REACHED') {
      hold('HOLD_ENGINE2_ROUTER_EXTERNAL_OR_AUTHORITY', job.job_id);
    }
    if (!Object.hasOwn(supported, job.operation)) hold('HOLD_ENGINE2_ROUTER_OPERATION', job.operation);
    if (!Array.isArray(job.depends_on)) hold('HOLD_ENGINE2_ROUTER_DEPENDENCIES', job.job_id);
    ids.add(job.job_id);
    return clone(job);
  });
  pending.forEach((job) => {
    if (job.depends_on.some((dependency) => !ids.has(dependency))) {
      hold('HOLD_ENGINE2_ROUTER_UNKNOWN_DEPENDENCY', job.job_id);
    }
  });
  const completed = new Set();
  const waves = [];
  const receipts = [];
  while (pending.length) {
    const ready = pending.filter((job) => job.depends_on.every((dependency) => completed.has(dependency)))
      .sort((left, right) => left.job_id.localeCompare(right.job_id));
    if (!ready.length) hold('HOLD_ENGINE2_ROUTER_DEPENDENCY_CYCLE');
    const wave = ready.slice(0, maxSlots);
    const waveIndex = waves.length + 1;
    waves.push(wave.map((job) => job.job_id));
    wave.forEach((job) => {
      const output = supported[job.operation](clone(job.payload));
      receipts.push({
        receipt_id: `ENGINE2-ROUTE-${digest({job: job.job_id, output}).slice(0, 16)}`,
        job_id: job.job_id,
        operation: job.operation,
        wave: waveIndex,
        status: 'PASS_LOCAL_PURE',
        output,
        authority: null,
        external_effects: 0,
        d4: 'NOT_REACHED'
      });
      completed.add(job.job_id);
      pending.splice(pending.findIndex((item) => item.job_id === job.job_id), 1);
    });
  }
  return {
    schema_version: 'sxa.engine2-local-execution-router.v1',
    status: 'PASS_LOCAL_PURE',
    max_slots: maxSlots,
    waves,
    receipts,
    automatic_retry: false,
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function metaObserve(receipts, profile) {
  if (!Array.isArray(receipts) || receipts.length < 1) hold('HOLD_ENGINE2_META_RECEIPTS');
  if (!profile || typeof profile !== 'object') hold('HOLD_ENGINE2_META_PROFILE');
  requireString(profile.observer_id, 'HOLD_ENGINE2_META_PROFILE', 'observer_id');
  if (!Array.isArray(profile.expected_receipt_ids)) hold('HOLD_ENGINE2_META_EXPECTED_RECEIPTS');
  const observedIds = new Set(receipts.map((receipt) => receipt.receipt_id));
  receipts.forEach((receipt) => requireLocalBoundary(receipt, 'HOLD_ENGINE2_META_RECEIPT_BOUNDARY'));
  const missing = profile.expected_receipt_ids.filter((id) => !observedIds.has(id));
  const held = receipts.filter((receipt) => String(receipt.status).startsWith('HOLD') || String(receipt.status).startsWith('FAIL'));
  const proposals = [];
  if (missing.length) proposals.push({kind: 'REQUEST_MISSING_RECEIPTS', receipt_ids: missing});
  if (held.length) proposals.push({kind: 'REVIEW_HELD_RECEIPTS', receipt_ids: held.map((receipt) => receipt.receipt_id)});
  if (!missing.length && !held.length) proposals.push({kind: 'RETAIN_VALIDATED_LOCAL_CONFIGURATION'});
  return {
    schema_version: 'sxa.engine2-meta-observer.v1',
    observation_id: `ENGINE2-OBS-${digest({observer: profile.observer_id, receipts}).slice(0, 16)}`,
    status: 'PROPOSAL_ONLY_NOT_AUTHORIZED',
    observer_id: profile.observer_id,
    observed_receipt_count: receipts.length,
    missing_receipt_ids: missing,
    held_receipt_ids: held.map((receipt) => receipt.receipt_id),
    proposals,
    self_description_claimed: false,
    hidden_state_access_claimed: false,
    authorization_or_commit_performed: false,
    authority: null,
    external_effects: 0,
    d4: 'NOT_REACHED'
  };
}

function createEngine2Runtime(config = {}) {
  const maxCandidates = config.max_candidates === undefined ? 64 : config.max_candidates;
  const maxSlots = config.max_slots === undefined ? 4 : config.max_slots;
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 64) hold('HOLD_ENGINE2_GENERATOR_BUDGET');
  if (!Number.isInteger(maxSlots) || maxSlots < 1 || maxSlots > 4) hold('HOLD_ENGINE2_ROUTER_SLOT_LIMIT');
  return Object.freeze({
    metadata: Object.freeze({
      runtime_id: 'SXA_ENGINE2_LOCAL_RUNTIME_20260823_V2',
      component_coverage: '11_OF_11_LOCAL_RUNTIME',
      view_coverage: '6_OF_6_LOCAL_RUNTIME',
      human_accepted: false,
      product_integrated: false,
      authority: null,
      external_effects: 0,
      d4: 'NOT_REACHED'
    }),
    ingest: (event, profile) => V1.splitSourceEvent(event, profile),
    compileSemantics: compileSemanticGraph,
    compileNativeHypergraph,
    registerHolons: registerHolonSlots,
    generatePossibilities: (registry, spec) => generatePossibilities(registry, {...spec, max_candidates: spec.max_candidates || maxCandidates}),
    selectFrontier: V1.selectFiniteFrontier,
    gateActualization: V1.gateLocalFixture,
    compileView: projectView,
    compilePrompt: compilePromptArtifact,
    executeLocalPlan: (jobs) => executeLocalPlan(jobs, maxSlots),
    integrateReceipt: V1.proposeReweave,
    observe: metaObserve
  });
}

export {
  compileNativeHypergraph,
  ALL_COMPONENTS,
  ALL_VIEW_PROFILES,
  PROMPT_MODES,
  SLOT_REQUIRED_FIELDS,
  compileSemanticGraph,
  registerHolonSlots,
  generatePossibilities,
  projectView,
  compilePromptArtifact,
  executeLocalPlan,
  metaObserve,
  createEngine2Runtime
};

