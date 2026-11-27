// View renderer BUBBLE_STREAM - conversation thread from Engine 2 views.
// Contract: profile / title / description / render(view, options) -> HTMLElement
// Pure and deterministic: no Date, no randomness, no innerHTML with data.
import { lossFooter } from '../loss_footer.js';

export const profile = 'BUBBLE_STREAM';
export const title = 'Conversation thread';
export const description =
  'Shows the bubbles of a thread in their order with speaker and kind; the content of the bubbles and all other payload keys are left out.';

const DEFAULT_LIMIT = 200;
const UNBOUND = 'UNBOUND';

function getDocument() {
  // Deliberately the global document: the shared footer also uses the
  // global document, and both halves of the view must come from the same
  // document instance.
  const doc = typeof document !== 'undefined' ? document : null;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new Error('Renderer BUBBLE_STREAM: no document available.');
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

function field(doc, list, label, value) {
  const row = mk(doc, 'span', 'view__field');
  row.appendChild(mk(doc, 'span', 'view__field-name', label));
  row.appendChild(mk(doc, 'span', 'view__field-value', value));
  list.appendChild(row);
  return row;
}

export function render(view, options = {}) {
  if (!view || typeof view !== 'object') {
    throw new Error('Renderer BUBBLE_STREAM: no view passed.');
  }
  if (view.profile !== profile) {
    throw new Error(
      'Renderer BUBBLE_STREAM: wrong profile. Expected ' + profile + ', got ' + String(view.profile) + '.'
    );
  }
  const doc = getDocument();
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : DEFAULT_LIMIT;

  const root = mk(doc, 'section', 'view view--bubble_stream');
  root.setAttribute('data-profile', profile);

  const header = mk(doc, 'header', 'view__header');
  header.appendChild(mk(doc, 'h2', 'view__title', title));
  header.appendChild(mk(doc, 'p', 'view__description', description));
  root.appendChild(header);

  const content = view.view && typeof view.view === 'object' ? view.view : {};
  const source = mk(doc, 'p', 'view__source');
  source.appendChild(mk(doc, 'span', 'view__field-name', 'Thread source'));
  source.appendChild(mk(doc, 'span', 'view__field-value', asText(content.stream_source, 'source not bound')));
  root.appendChild(source);

  const bubbles = Array.isArray(content.bubbles) ? content.bubbles : [];
  const shown = bubbles.slice(0, limit);
  const truncated = bubbles.length - shown.length;

  if (bubbles.length === 0) {
    root.appendChild(mk(doc, 'p', 'view__empty', 'No bubbles in this view.'));
  } else {
    const list = mk(doc, 'ol', 'view__bubbles');
    shown.forEach((bubble, position) => {
      const item = mk(doc, 'li', 'view__bubble');
      const b = bubble && typeof bubble === 'object' ? bubble : {};
      const sequence = b.sequence === undefined || b.sequence === null ? position + 1 : b.sequence;
      item.setAttribute('data-sequence', String(sequence));
      field(doc, item, 'No.', String(sequence));
      field(doc, item, 'Speaker', asText(b.speaker, 'speaker not bound'));
      field(doc, item, 'Kind', asText(b.kind, 'kind not bound'));
      field(doc, item, 'Identifier', asText(b.id, 'identifier not bound'));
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
      total: bubbles.length,
      truncated,
      limit
    })
  );
  root.appendChild(footerArea);

  return root;
}
