// state_tree.js
// Renderer for the Engine 2 view profile STATE_TREE.
//
// View shape (actual output of projectView):
//   view = {root: <string>, children: [{id, kind}]}
//
// Picture: the root at the top, below it the children as a list with their kind.
// A tree with exactly one level - this view claims no more than that.
//
// Pure and deterministic: no timestamp, no random number, no Date.now().
// All text via textContent, never via innerHTML.

import { lossFooter } from '../loss_footer.js';

export const profile = 'STATE_TREE';
export const title = 'State tree';
export const description = 'Shows the root of the state and its immediate children with their kind; the source payload, deeper levels and all relations between the children are left out.';

const TRUNCATION_LIMIT = 200;

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.classList.add(className);
  return node;
}

function line(parent, tag, className, text) {
  const node = el(tag, className);
  node.textContent = text;
  parent.appendChild(node);
  return node;
}

function asText(value) {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return String(value);
}

function checkProfile(view) {
  if (!view || typeof view !== 'object') {
    throw new Error('Renderer ' + profile + ': no view passed (expected an object from projectView).');
  }
  if (view.profile !== profile) {
    throw new Error(
      'Renderer ' + profile + ' cannot display this view: profile is '
        + JSON.stringify(view.profile) + ', expected ' + JSON.stringify(profile) + '.'
    );
  }
}

/**
 * Renders a STATE_TREE view.
 *
 * @param {object} view     output of projectView with profile === 'STATE_TREE'
 * @param {object} options  optional (currently unused, part of the shared contract)
 * @returns {HTMLElement}   div.view.view--state_tree
 */
export function render(view, options = {}) {
  checkProfile(view);

  const content = (view.view && typeof view.view === 'object') ? view.view : {};
  const children = Array.isArray(content.children) ? content.children : [];
  const shownChildren = children.slice(0, TRUNCATION_LIMIT);
  const truncated = children.length > TRUNCATION_LIMIT ? children.length - TRUNCATION_LIMIT : 0;

  const root = el('div', 'view');
  root.classList.add('view--state_tree');
  root.dataset.profile = profile;
  root.dataset.children = String(shownChildren.length);
  root.dataset.truncated = String(truncated);

  const header = el('header', 'view__header');
  line(header, 'h2', 'view__title', title);
  line(header, 'p', 'view__description', description);
  root.appendChild(header);

  const tree = el('div', 'state-tree');

  const rootRow = el('div', 'state-tree__root');
  line(rootRow, 'span', 'state-tree__root-label', 'Root');
  const rootName = asText(content.root);
  line(
    rootRow,
    'span',
    'state-tree__root-name',
    rootName || 'no identifier'
  );
  tree.appendChild(rootRow);

  if (shownChildren.length === 0) {
    line(tree, 'p', 'state-tree__empty', 'This root has no children in this view.');
  } else {
    const list = el('ul', 'state-tree__children');
    shownChildren.forEach((child) => {
      const item = el('li', 'state-tree__child');
      const safeChild = (child && typeof child === 'object') ? child : {};
      item.dataset.id = asText(safeChild.id);
      line(item, 'span', 'state-tree__child-name', asText(safeChild.id) || 'no identifier');
      line(item, 'span', 'state-tree__child-kind', asText(safeChild.kind) || 'no kind');
      list.appendChild(item);
    });
    tree.appendChild(list);

    if (truncated > 0) {
      line(
        tree,
        'p',
        'state-tree__truncation',
        String(truncated) + ' more not shown.'
      );
    }
  }

  root.appendChild(tree);
  root.appendChild(lossFooter(view, { truncated }));
  return root;
}

export default { profile, title, description, render };
