// View renderer TIMELINE - timeline from Engine 2 views.
// Contract: profile / title / description / render(view, options) -> HTMLElement
// Pure and deterministic: no Date, no randomness, no innerHTML with data.
// Important: observed_at may literally be UNBOUND - then NO time is shown there,
// neither a guessed one nor today's, but "time not bound".
import { lossFooter } from '../loss_footer.js';

export const profile = 'TIMELINE';
export const title = 'Timeline';
export const description =
  'Shows the events of a source in their order with observation time, origin and kind; the content of the events and all other payload keys are left out.';

const DEFAULT_LIMIT = 200;
const UNBOUND = 'UNBOUND';
const TIME_NOT_BOUND = 'time not bound';

function getDocument() {
  // Deliberately the global document: the shared footer also uses the
  // global document, and both halves of the view must come from the same
  // document instance.
  const doc = typeof document !== 'undefined' ? document : null;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new Error('Renderer TIMELINE: no document available.');
  }
  return doc;
}

function mk(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) String(className).split(' ').filter(Boolean).forEach((c) => node.classList.add(c));
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function asText(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const s = String(value);
  return s === UNBOUND ? fallback : s;
}

function timeText(value) {
  return asText(value, TIME_NOT_BOUND);
}

function field(doc, item, label, value) {
  const row = mk(doc, 'span', 'view__field');
  row.appendChild(mk(doc, 'span', 'view__field-name', label));
  row.appendChild(mk(doc, 'span', 'view__field-value', value));
  item.appendChild(row);
  return row;
}

export function render(view, options = {}) {
  if (!view || typeof view !== 'object') {
    throw new Error('Renderer TIMELINE: no view passed.');
  }
  if (view.profile !== profile) {
    throw new Error(
      'Renderer TIMELINE: wrong profile. Expected ' + profile + ', got ' + String(view.profile) + '.'
    );
  }
  const doc = getDocument();
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : DEFAULT_LIMIT;

  const root = mk(doc, 'section', 'view view--timeline');
  root.setAttribute('data-profile', profile);

  const header = mk(doc, 'header', 'view__header');
  header.appendChild(mk(doc, 'h2', 'view__title', title));
  header.appendChild(mk(doc, 'p', 'view__description', description));
  root.appendChild(header);

  const content = view.view && typeof view.view === 'object' ? view.view : {};
  const origin = mk(doc, 'p', 'view__origin');
  origin.appendChild(mk(doc, 'span', 'view__field-name', 'Origin'));
  origin.appendChild(mk(doc, 'span', 'view__field-value', timeText(content.origin)));
  root.appendChild(origin);

  const events = Array.isArray(content.events) ? content.events : [];
  const shown = events.slice(0, limit);
  const truncated = events.length - shown.length;

  if (events.length === 0) {
    root.appendChild(mk(doc, 'p', 'view__empty', 'No events in this view.'));
  } else {
    const list = mk(doc, 'ol', 'view__events');
    shown.forEach((event, position) => {
      const item = mk(doc, 'li', 'view__event');
      const e = event && typeof event === 'object' ? event : {};
      const sequence = e.sequence === undefined || e.sequence === null ? position + 1 : e.sequence;
      item.setAttribute('data-sequence', String(sequence));
      const time = timeText(e.observed_at);
      item.dataset.timeBound = time === TIME_NOT_BOUND ? 'no' : 'yes';
      field(doc, item, 'No.', String(sequence));
      field(doc, item, 'Time', time);
      field(doc, item, 'Kind', asText(e.event_type, 'kind not bound'));
      field(doc, item, 'Origin', asText(e.source_ref, 'origin not bound'));
      list.appendChild(item);
    });
    root.appendChild(list);
    if (truncated > 0) {
      root.appendChild(mk(doc, 'p', 'view__truncation', String(truncated) + ' more not shown'));
    }
  }

  const footerArea = mk(doc, 'footer', 'view__loss');
  footerArea.appendChild(
    lossFooter(view, {
      profile,
      shown: shown.length,
      total: events.length,
      truncated,
      limit
    })
  );
  root.appendChild(footerArea);

  return root;
}
