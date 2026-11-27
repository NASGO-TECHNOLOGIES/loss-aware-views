/*
 * View renderer ATTRACTOR_MAP (Engine 2, schema sxa.engine2-loss-aware-view.v2).
 *
 * Input is exactly the object that projectView(runtimeState, 'ATTRACTOR_MAP') returns:
 *   view = { calibration_state: 'UNMEASURED_GROUPING_ONLY', selected: [...],
 *            residuals: [...], attractor_claimed: false }
 *
 * Two columns: selected and residual. At the very top it states literally what
 * the data says: an unmeasured grouping, no attractor claimed. This sentence is
 * neither left out nor glossed over; if a value differs, the view shows the value.
 * Pure ES2022, no network, no library, no timestamp, no random number.
 * All data is set exclusively via textContent, never via innerHTML.
 */

import { lossFooter } from '../loss_footer.js';

export const profile = 'ATTRACTOR_MAP';
export const title = 'Grouping map';
export const description =
  'Places the selected frontier and the remaining candidates side by side as two unmeasured columns; ' +
  'it claims no attractor and shows neither measurements nor the source payload.';

const LIMIT = 200;

function asText(value) {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch (error) {
    return '[not displayable]';
  }
}

function getDocument(options) {
  const doc = options && options.document ? options.document : globalThis.document;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new Error('render(' + profile + '): no document available.');
  }
  return doc;
}

function build(doc, tag, classNames, text) {
  const node = doc.createElement(tag);
  (classNames || []).forEach((className) => node.classList.add(className));
  if (text !== undefined) node.textContent = text;
  return node;
}

/*
 * Fallback footer. It is only used when the shared lossFooter() returns
 * nothing usable. The loss receipt is mandatory in the picture, so it must
 * not be missing even when the shared building block stays silent.
 */
function fallbackFooter(doc, view) {
  const receipt = view && view.loss_receipt ? view.loss_receipt : {};
  const inherited = receipt.inherited_split_loss ? receipt.inherited_split_loss : {};
  const shown = Array.isArray(inherited.selected_payload_keys) ? inherited.selected_payload_keys : [];
  const omitted = Array.isArray(inherited.omitted_payload_keys) ? inherited.omitted_payload_keys : [];
  const omittedCount = Number.isInteger(inherited.omitted_count) ? inherited.omitted_count : omitted.length;

  const footer = build(doc, 'footer', ['loss-footer']);
  footer.appendChild(build(doc, 'p', ['loss-footer__line'],
    shown.length + ' payload keys shown, ' + omittedCount + ' omitted. ' +
    'This view is not invertible; it does not replace the source.'));

  const disclosure = build(doc, 'details', ['loss-footer__names']);
  disclosure.appendChild(build(doc, 'summary', ['loss-footer__names-summary'],
    'Show omitted payload keys (' + omitted.length + ')'));
  const list = build(doc, 'ul', ['loss-footer__list']);
  if (omitted.length === 0) {
    list.appendChild(build(doc, 'li', ['loss-footer__item'], 'no omitted keys recorded'));
  } else {
    omitted.forEach((name) => {
      list.appendChild(build(doc, 'li', ['loss-footer__item'], asText(name)));
    });
  }
  disclosure.appendChild(list);
  footer.appendChild(disclosure);
  return footer;
}

/*
 * Truncation belongs in the loss receipt. First the shared footer receives
 * the number (extra.truncated); if it reports the truncation itself, that is
 * all. Otherwise the renderer appends its own, more precise lines - nothing is
 * reported twice, but nothing is left out either.
 */
function buildFooter(doc, view, truncations, truncatedTotal) {
  let footer = null;
  try {
    const candidate = lossFooter(view, { profile, title, truncated: truncatedTotal });
    if (candidate && typeof candidate.appendChild === 'function') footer = candidate;
  } catch (error) {
    footer = null;
  }
  if (!footer) footer = fallbackFooter(doc, view);
  const selfReported = truncatedTotal > 0 && footer.dataset && Number(footer.dataset.truncated) > 0;
  if (!selfReported) {
    truncations.forEach((sentence) => {
      footer.appendChild(build(doc, 'p', ['loss-footer__truncation'], sentence));
    });
  }
  return footer;
}

function entryText(entry) {
  if (!entry || typeof entry !== 'object') return asText(entry);
  const parts = [];
  parts.push(asText(entry.id));
  if (entry.operator_id !== undefined) parts.push('Operator: ' + asText(entry.operator_id));
  if (entry.slot_id !== undefined) parts.push('Slot: ' + asText(entry.slot_id));
  if (entry.relevance !== undefined) parts.push('Relevance: ' + asText(entry.relevance));
  if (entry.wanted !== undefined) parts.push('wanted: ' + asText(entry.wanted));
  const text = parts.filter((part) => part !== '').join(' - ');
  return text === '' ? asText(entry) : text;
}

function buildColumn(doc, columnClass, heading, entries, limit, emptyNote, truncations, name) {
  const column = build(doc, 'section', ['view__column', columnClass]);
  column.dataset.entriesTotal = String(entries.length);
  column.appendChild(build(doc, 'h3', ['view__column-title'], heading + ' (' + entries.length + ')'));
  const list = build(doc, 'ul', ['view__list']);
  if (entries.length === 0) {
    list.appendChild(build(doc, 'li', ['view__empty'], emptyNote));
    column.dataset.entriesShown = '0';
  } else {
    const shown = entries.slice(0, limit);
    shown.forEach((entry) => {
      list.appendChild(build(doc, 'li', ['view__entry'], entryText(entry)));
    });
    column.dataset.entriesShown = String(shown.length);
    const hidden = entries.length - shown.length;
    if (hidden > 0) {
      list.appendChild(build(doc, 'li', ['view__truncation'], hidden + ' more not shown'));
      truncations.push('Truncation ' + name + ': ' + shown.length + ' of ' + entries.length +
        ' entries shown, ' + hidden + ' not shown.');
    }
  }
  column.appendChild(list);
  return column;
}

export function render(view, options = {}) {
  if (!view || typeof view !== 'object') {
    throw new Error('render(' + profile + '): no view passed.');
  }
  if (view.profile !== profile) {
    throw new Error('render(' + profile + '): wrong profile - expected ' + profile +
      ', got ' + asText(view.profile) + '.');
  }
  const doc = getDocument(options);
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : LIMIT;
  const content = view.view && typeof view.view === 'object' ? view.view : {};
  const selected = Array.isArray(content.selected) ? content.selected : [];
  const residuals = Array.isArray(content.residuals) ? content.residuals : [];
  const claimed = content.attractor_claimed === true;

  const root = build(doc, 'section', ['view', 'view--' + profile.toLowerCase()]);
  root.dataset.profile = profile;

  const header = build(doc, 'header', ['view__header']);
  header.appendChild(build(doc, 'h2', ['view__title'], title));
  header.appendChild(build(doc, 'p', ['view__calibration'], claimed
    ? 'According to the data, this view claims an attractor: attractor_claimed is true. That is not the expected state.'
    : 'This is an unmeasured grouping. No attractor is claimed.'));
  header.appendChild(build(doc, 'p', ['view__calibration-values'],
    'calibration_state: ' + asText(content.calibration_state) +
    ' / attractor_claimed: ' + asText(content.attractor_claimed)));
  header.dataset.calibration = asText(content.calibration_state);
  header.dataset.attractorClaimed = asText(content.attractor_claimed);
  root.appendChild(header);

  const truncations = [];
  const columns = build(doc, 'div', ['view__columns']);
  columns.appendChild(buildColumn(doc, 'view__column--selected', 'Selected', selected, limit,
    'Nothing selected.', truncations, 'selected'));
  columns.appendChild(buildColumn(doc, 'view__column--residual', 'Residual', residuals, limit,
    'Nothing residual.', truncations, 'residual'));
  root.appendChild(columns);

  const truncatedTotal = Math.max(0, selected.length - limit) + Math.max(0, residuals.length - limit);
  root.appendChild(buildFooter(doc, view, truncations, truncatedTotal));
  return root;
}
