'use strict';
import { sha256Hex } from './sha256_sync.js';

// Pure source-bound graph operation. Does not infer rules or execute relations.
const LOSS_FIELDS = ['participant_grouping','role_identity','participant_order','directionality','qualifiers','bitemporality','provenance','evidence','uncertainty','higher_order_reference','lineage','gate_state','authority','source_layer','lexical_fidelity'];
const LEVELS = ['RELATION','META_RELATION','OBSERVER','CALIBRATION','META_CALIBRATION'];
function hold(code) { throw Object.assign(new Error(code), {code}); }
function normalForm(value) {
  if(value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if(typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if(Array.isArray(value)) return '['+value.map(normalForm).join(',')+']';
  if(value && Object.getPrototypeOf(value) === Object.prototype) return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+normalForm(value[k])).join(',')+'}';
  hold('HOLD_NON_JSON_VALUE');
}
function graphHash(value) { return sha256Hex(normalForm(value)); }
const text = value => typeof value === 'string' && value.length > 0 && value.length <= 1024;
function freeze(value) { if(value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
function compileNativeHypergraph(input) {
  if(input?.schema !== 'sxa.engine2.native-input.v1' || !input.source_binding || !text(input.source_binding.snapshot_id) || !text(input.source_binding.instance_id) || !Number.isInteger(input.source_binding.account_id)) hold('HOLD_SOURCE_BINDING');
  if(!Array.isArray(input.nodes) || input.nodes.length>400 || !Array.isArray(input.hyperedges) || input.hyperedges.length>4120 || !Array.isArray(input.source_records)) hold('HOLD_GRAPH_LIMIT');
  // Canonical serialization also rejects undefined, non-finite numbers and non-JSON objects.
  const g=JSON.parse(normalForm(input)), nodes=new Map(), edges=new Map();
  for(const node of g.nodes){
    if(!text(node.ref) || !text(node.kind) || !text(node.scope) || node.id===undefined || node.revision===undefined || !node.payload || !node.source_record || !node.provenance) hold('HOLD_NODE_CONTRACT');
    if(nodes.has(node.ref)) hold('HOLD_ID_COLLISION'); nodes.set(node.ref,node);
  }
  for(const edge of g.hyperedges){
    if(!text(edge.id) || nodes.has(edge.id) || edges.has(edge.id)) hold('HOLD_ID_COLLISION');
    if(!text(edge.relation_type) || !text(edge.signature_version) || !Number.isInteger(edge.level_rank) || LEVELS[edge.level_rank]!==edge.level || !edge.source_binding || !edge.source_record) hold('HOLD_EDGE_CONTRACT');
    if(!Array.isArray(edge.participants) || edge.participants.length<2 || edge.participants.length>12) hold('HOLD_PARTICIPANT_LIMIT');
    for(const field of ['qualifiers','bitemporal','provenance','evidence','uncertainty','lineage','gate']) if(!Object.hasOwn(edge,field)) edge[field]=null;
    edges.set(edge.id,edge);
  }
  for(const edge of edges.values()) for(const [position,p] of edge.participants.entries()){
    if(p.position!==position || !text(p.role) || !['IN','OUT','CONTEXT'].includes(p.direction)) hold('HOLD_PARTICIPANT_CONTRACT');
    if(p.ref_kind==='NODE'){ if(!nodes.has(p.ref_id)) hold('HOLD_MISSING_NODE'); }
    else if(p.ref_kind==='HYPEREDGE'){
      const target=edges.get(p.ref_id); if(!target) hold('HOLD_MISSING_HYPEREDGE');
      if(target.level_rank>=edge.level_rank) hold('HOLD_SELF_OR_UPWARD_META_REFERENCE');
    } else hold('HOLD_REFERENCE_KIND');
  }
  const optional={qualifiers:'qualifiers',bitemporality:'bitemporal',provenance:'provenance',evidence:'evidence',uncertainty:'uncertainty',lineage:'lineage',gate_state:'gate'};
  const explicit=g.hyperedges.filter(e=>e.identity_status!=='DERIVED_ASSIGNMENT');
  const complete=g.source_records.every(r=>r.complete===true), loss={};
  for(const name of LOSS_FIELDS){
    if(name==='lexical_fidelity') loss[name]=complete?'CONTENT_RETAINED_NOT_ORIGINAL_SERIALIZATION':'PARTIAL_REDACTED_SOURCE';
    else if(optional[name]) loss[name]=explicit.length && explicit.every(e=>e[optional[name]]!=null)?'SOURCE_VALUE_RETAINED':'UNKNOWN_NOT_DELIVERED';
    else loss[name]='SOURCE_STRUCTURE_RETAINED';
  }
  const result={schema:'sxa.engine2.native-hypergraph.v1',source_binding:g.source_binding,nodes:g.nodes,hyperedges:g.hyperedges,source_records:g.source_records,holds:g.holds||[],omissions:g.omissions||[],loss,authority:null,execution:'PURE_DISPLAY_ONLY',hash_normal_form:'Sorted object keys (JS UTF-16 order), preserved array order, JSON finite values, UTF-8 SHA256; not RFC8785; observation time excluded'};
  result.digest='sha256:'+graphHash(result);
  return freeze(result);
}
export {
  compileNativeHypergraph, normalForm, graphHash, LOSS_FIELDS
};
