// slot_landscape.js
//
// Renderer for the Engine 2 view profile SLOT_LANDSCAPE.
// Input is exactly the object that projectView(runtimeState, 'SLOT_LANDSCAPE')
// returns (schema_version sxa.engine2-loss-aware-view.v2). The content lies
// in view.view = {registry_id, slots: [{id, kind, lane, position}]}.
//
// Picture: three lanes (lane 0, 1, 2) side by side, the slots of each lane
// sorted by position. No timestamp, no randomness, no interpretation.
// Everything is built with createElement and textContent, never from an
// HTML string: the data comes from real documents and maps.

import { lossFooter } from '../loss_footer.js';

export const profile = 'SLOT_LANDSCAPE';
export const title = 'Slot landscape';
export const description = 'Shows the slots of the holon slot registry as three lanes, each sorted by position, with identifier and kind; leaves out kernel, state, ports, provenance, uncertainty and the entire source payload.';

const LIMIT = 200;
const NO_LANE = 'no lane';

// ---------------------------------------------------------------- building blocks

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    String(className).split(' ').filter(Boolean).forEach((one) => node.classList.add(one));
  }
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function textValue(value, fallback) {
  if (typeof value === 'string' && value.trim() !== '') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  return fallback;
}

function number(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return fallback;
}

function textCompare(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function truncate(list) {
  const total = list.length;
  if (total <= LIMIT) return { shown: list, total, rest: 0 };
  return { shown: list.slice(0, LIMIT), total, rest: total - LIMIT };
}

// ------------------------------------------------------------- loss receipt

function readInheritedLoss(view) {
  const receipt = view && typeof view.loss_receipt === 'object' && view.loss_receipt !== null
    ? view.loss_receipt : {};
  const inherited = typeof receipt.inherited_split_loss === 'object' && receipt.inherited_split_loss !== null
    ? receipt.inherited_split_loss : {};
  const shown = Array.isArray(inherited.selected_payload_keys)
    ? inherited.selected_payload_keys.map((s) => String(s)) : [];
  const omitted = Array.isArray(inherited.omitted_payload_keys)
    ? inherited.omitted_payload_keys.map((s) => String(s)) : [];
  const count = Number.isFinite(inherited.omitted_count) ? inherited.omitted_count : omitted.length;
  return { shown, omitted, omittedCount: count };
}

// Emergency footer: only used when the shared building block returns nothing
// usable. The loss receipt must never be missing entirely.
function fallbackFooter(inherited) {
  const box = make('div', 'loss-footer');
  box.dataset.role = 'loss-footer-fallback';
  box.appendChild(make('p', 'loss-footer__line',
    'Loss receipt: ' + inherited.shown.length + ' payload keys shown, '
    + inherited.omittedCount + ' omitted. This view is not invertible.'));
  const disclosure = make('details', 'loss-footer__names');
  disclosure.appendChild(make('summary', 'loss-footer__toggle',
    'Show omitted keys (' + inherited.omitted.length + ')'));
  const list = make('ul', 'loss-footer__list');
  if (inherited.omitted.length === 0) {
    list.appendChild(make('li', 'loss-footer__name', 'no names supplied'));
  } else {
    inherited.omitted.forEach((name) => list.appendChild(make('li', 'loss-footer__name', name)));
  }
  disclosure.appendChild(list);
  box.appendChild(disclosure);
  return box;
}

function buildFooter(view, truncations, options) {
  const inherited = readInheritedLoss(view);
  const receipt = make('footer', 'view__loss');
  receipt.dataset.role = 'loss-receipt';
  receipt.dataset.shown = String(inherited.shown.length);
  receipt.dataset.omitted = String(inherited.omittedCount);
  receipt.dataset.reversible = 'no';
  receipt.dataset.truncations = String(truncations.length);

  // truncated is the number the shared footer understands: how many entries
  // are not shown in total. Which list is affected is stated below by this
  // renderer's own truncation lines.
  const truncated = truncations.reduce((sum, truncation) => sum + truncation.rest, 0);
  receipt.dataset.truncated = String(truncated);

  let content = null;
  try {
    if (typeof lossFooter === 'function') {
      content = lossFooter(view, {
        truncated,
        profile,
        title,
        limit: LIMIT,
        truncations,
        caller: options
      });
    }
  } catch (error) {
    content = null;
  }
  if (!content || typeof content !== 'object' || typeof content.appendChild !== 'function') {
    content = fallbackFooter(inherited);
  }
  receipt.appendChild(content);

  truncations.forEach((truncation) => {
    const line = make('p', 'view__truncation',
      truncation.rest + ' more ' + truncation.what + ' not shown (limit ' + LIMIT
      + ' of ' + truncation.total + ').');
    line.dataset.role = 'truncation';
    line.dataset.what = truncation.what;
    line.dataset.rest = String(truncation.rest);
    receipt.appendChild(line);
  });
  return receipt;
}

// ------------------------------------------------------------------ lanes

function laneName(lane) {
  if (typeof lane === 'number' && Number.isFinite(lane)) return String(lane);
  if (typeof lane === 'string' && lane.trim() !== '') return lane.trim();
  return NO_LANE;
}

function laneCompare(a, b) {
  const na = Number(a);
  const nb = Number(b);
  const aNumeric = a !== '' && Number.isFinite(na);
  const bNumeric = b !== '' && Number.isFinite(nb);
  if (aNumeric && bNumeric) return na - nb;
  if (aNumeric) return -1;
  if (bNumeric) return 1;
  return textCompare(a, b);
}

function buildColumn(name, entries) {
  const column = make('div', 'view__lane');
  column.dataset.role = 'lane';
  column.dataset.lane = name;
  column.appendChild(make('h3', 'view__lane-title',
    (name === NO_LANE ? 'No lane' : 'Lane ' + name) + ' (' + entries.length + ')'));
  const list = make('ol', 'view__slots');
  if (entries.length === 0) {
    const empty = make('li', 'view__empty', 'No slots in this lane.');
    empty.dataset.role = 'lane-empty';
    list.appendChild(empty);
  } else {
    entries.forEach((slot) => {
      const row = make('li', 'view__slot');
      row.dataset.role = 'slot';
      row.dataset.lane = name;
      row.dataset.position = textValue(slot.position, 'unknown');
      row.appendChild(make('span', 'view__position', 'Position ' + textValue(slot.position, 'unknown')));
      row.appendChild(make('span', 'view__id', textValue(slot.id, 'no identifier')));
      row.appendChild(make('span', 'view__kind', textValue(slot.kind, 'no kind')));
      list.appendChild(row);
    });
  }
  column.appendChild(list);
  return column;
}

// ------------------------------------------------------------------ render

export function render(view, options = {}) {
  if (!view || typeof view !== 'object') {
    throw new Error('Renderer ' + profile + ': no view passed. Expected the object from projectView with the field profile.');
  }
  if (view.profile !== profile) {
    throw new Error('Renderer ' + profile + ': wrong profile. Expected ' + profile
      + ', got ' + String(view.profile) + '.');
  }

  const picture = view.view && typeof view.view === 'object' ? view.view : {};

  const root = make('section', 'view view--slot_landscape');
  root.dataset.profile = profile;

  const header = make('header', 'view__header');
  header.dataset.role = 'header';
  header.appendChild(make('h2', 'view__title', title));
  header.appendChild(make('p', 'view__description', description));
  header.appendChild(make('p', 'view__source', 'Registry: ' + textValue(picture.registry_id, 'no identifier')));
  root.appendChild(header);

  const raw = Array.isArray(picture.slots)
    ? picture.slots.filter((slot) => slot && typeof slot === 'object') : [];
  const sorted = raw
    .map((slot, index) => ({ slot, index }))
    .sort((a, b) => {
      const pa = number(a.slot.position, a.index);
      const pb = number(b.slot.position, b.index);
      if (pa !== pb) return pa - pb;
      return a.index - b.index;
    })
    .map((pair) => pair.slot);

  const truncations = [];
  const cut = truncate(sorted);
  if (cut.rest > 0) {
    truncations.push({ what: 'slots', total: cut.total, rest: cut.rest, shown: cut.shown.length });
  }

  const area = make('div', 'view__lanes');
  area.dataset.role = 'lanes';
  if (cut.shown.length === 0) {
    const empty = make('p', 'view__empty', 'No slots in this view.');
    empty.dataset.role = 'empty';
    area.appendChild(empty);
  } else {
    const groups = new Map();
    ['0', '1', '2'].forEach((name) => groups.set(name, []));
    cut.shown.forEach((slot) => {
      const name = laneName(slot.lane);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(slot);
    });
    Array.from(groups.keys()).sort(laneCompare).forEach((name) => {
      area.appendChild(buildColumn(name, groups.get(name)));
    });
  }
  root.appendChild(area);

  root.appendChild(buildFooter(view, truncations, options));
  return root;
}
