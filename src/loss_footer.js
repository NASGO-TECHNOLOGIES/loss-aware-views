// loss_footer.js
// The shared footer of all view renderers.
//
// Principle of this package: a view must never pretend to be the source.
// Every rendered view therefore carries, at its foot, a calm, factual line
// that says how many payload keys are shown, how many were omitted and
// which ones - and that the view cannot be inverted.
//
// No alarm, no warning color. A receipt, not a reproach.
//
// Export:
//   lossFooter(view, extra = {}) -> HTMLElement
//
// extra.truncated : number > 0 when the renderer truncated a very large set.
//                   An additional truncation line is shown in that case.
//
// Pure and deterministic: no timestamp, no random number, no Date.now().
// All text content is set exclusively via textContent, never via
// innerHTML - the data comes from real documents and may contain anything.

const CLASS = 'loss-footer';
const ORIGIN_LENGTH = 12;

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.classList.add(className);
  return node;
}

function line(parent, className, text) {
  const p = el('p', className);
  p.textContent = text;
  parent.appendChild(p);
  return p;
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

function asNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function asText(value) {
  return typeof value === 'string' ? value : '';
}

/**
 * Builds the loss footer for a loss-aware view.
 *
 * @param {object} view   output of projectView (Engine 2, v2)
 * @param {object} extra  optional: {truncated: <number>}
 * @returns {HTMLElement} div.loss-footer
 */
export function lossFooter(view, extra = {}) {
  const receipt = (view && view.loss_receipt) || {};
  const inherited = receipt.inherited_split_loss || {};

  const shownKeys = asList(inherited.selected_payload_keys);
  const omittedKeys = asList(inherited.omitted_payload_keys);
  const omittedCount = omittedKeys.length > 0
    ? omittedKeys.length
    : asNumber(inherited.omitted_count);
  const truncated = asNumber(extra && extra.truncated);
  const origin = asText(view && view.source_digest).slice(0, ORIGIN_LENGTH);

  const root = el('div', CLASS);
  root.setAttribute('role', 'note');
  root.dataset.shown = String(shownKeys.length);
  root.dataset.omitted = String(omittedCount);
  root.dataset.truncated = String(truncated);
  root.dataset.origin = origin;

  line(
    root,
    'loss-footer__counts',
    'Payload keys shown: ' + String(shownKeys.length)
      + ' - omitted: ' + String(omittedCount) + '.'
  );

  if (omittedKeys.length > 0) {
    const disclosure = el('details', 'loss-footer__omitted');
    const summary = el('summary', 'loss-footer__omitted-summary');
    summary.textContent = 'Show omitted keys ('
      + String(omittedKeys.length) + ')';
    disclosure.appendChild(summary);
    const list = el('ul', 'loss-footer__key-list');
    omittedKeys.forEach((key) => {
      const item = el('li', 'loss-footer__key');
      item.textContent = typeof key === 'string' ? key : String(key);
      list.appendChild(item);
    });
    disclosure.appendChild(list);
    root.appendChild(disclosure);
  } else if (omittedCount > 0) {
    // Count known, names not supplied - still say so honestly.
    line(
      root,
      'loss-footer__omitted-unnamed',
      'The names of the omitted keys are not supplied with this view.'
    );
  } else {
    line(
      root,
      'loss-footer__omitted-none',
      'No payload key was omitted.'
    );
  }

  if (truncated > 0) {
    line(
      root,
      'loss-footer__truncation',
      'Display truncated: ' + String(truncated)
        + ' further entries are not shown in this view.'
    );
  }

  line(
    root,
    'loss-footer__irreversible',
    'This view is not invertible: the source cannot be reconstructed from it.'
  );

  line(
    root,
    'loss-footer__origin',
    origin
      ? 'Origin (source mark): ' + origin
      : 'Origin (source mark): not given.'
  );

  return root;
}

export default lossFooter;
