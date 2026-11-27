/*
 * View renderer COMIC (Engine 2, schema sxa.engine2-loss-aware-view.v2).
 *
 * Input is exactly the object that projectView(runtimeState, 'COMIC') returns:
 *   view = { title: <string>, panels: [{panel, caption, source_ref}] }
 *
 * This view shows text, not drawings. That is why the tiles are called panels.
 * Pure ES2022, no network, no library, no timestamp, no random number.
 * All data is set exclusively via textContent, never via innerHTML.
 */

import { lossFooter } from '../loss_footer.js';

export const profile = 'COMIC';
export const title = 'Comic panels';
export const description =
  'Shows the fibers of the source as numbered text panels with caption and source reference; ' +
  'it shows no drawings and no source payload.';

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
  const panels = Array.isArray(content.panels) ? content.panels : [];

  const root = build(doc, 'section', ['view', 'view--' + profile.toLowerCase()]);
  root.dataset.profile = profile;

  const header = build(doc, 'header', ['view__header']);
  header.appendChild(build(doc, 'h2', ['view__title'], title));
  header.appendChild(build(doc, 'p', ['view__source'], 'Source: ' + asText(content.title)));
  header.appendChild(build(doc, 'p', ['view__note'],
    'Text only. There are no drawings; each panel is a text card with number, caption and source reference.'));
  root.appendChild(header);

  const grid = build(doc, 'div', ['view__grid']);
  grid.dataset.panelsTotal = String(panels.length);

  const truncations = [];
  if (panels.length === 0) {
    grid.appendChild(build(doc, 'p', ['view__empty'], 'No panels in this view.'));
    grid.dataset.panelsShown = '0';
  } else {
    const shown = panels.slice(0, limit);
    shown.forEach((entry, position) => {
      const panel = build(doc, 'article', ['view__panel']);
      const data = entry && typeof entry === 'object' ? entry : {};
      const number = data.panel === undefined ? position + 1 : data.panel;
      panel.dataset.panel = asText(number);
      panel.appendChild(build(doc, 'span', ['view__panel-number'], 'Panel ' + asText(number)));
      panel.appendChild(build(doc, 'p', ['view__panel-caption'],
        entry && typeof entry === 'object' ? asText(data.caption) : asText(entry)));
      panel.appendChild(build(doc, 'p', ['view__panel-source'], 'Source reference: ' + asText(data.source_ref)));
      grid.appendChild(panel);
    });
    grid.dataset.panelsShown = String(shown.length);
    const hidden = panels.length - shown.length;
    if (hidden > 0) {
      grid.appendChild(build(doc, 'p', ['view__truncation'], hidden + ' more not shown'));
      truncations.push('Truncation: ' + shown.length + ' of ' + panels.length +
        ' panels shown, ' + hidden + ' not shown.');
    }
  }
  root.appendChild(grid);
  const truncatedTotal = Math.max(0, panels.length - limit);
  root.appendChild(buildFooter(doc, view, truncations, truncatedTotal));
  return root;
}
