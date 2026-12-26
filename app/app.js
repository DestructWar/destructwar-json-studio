import { $, h, fill, icon, toast, copy, download, group, bytes, int, virtualList, dropFiles } from './ds/ds.js';
import { parse, stringify, unquote, pointer, accessor } from './lib/json.js';
import { diff, preview } from './lib/diff.js';
import { editor, paint } from './editor.js';

const MAX_FILE = 100 * 1024 * 1024;
const main = $('#main');
const state = {
  mode: 'edit',
  style: '2',
  sort: false,
  name: 'document',
  a: parse(''),
  b: parse(''),
  out: '',
  op: 'all',
};

/* Format ---------------------------------------------------------------- */
let lines = [];
const list = h('div.output.mono', { style: { height: '100%', 'padding-top': '12px' } });
const flat = h('textarea', { readonly: true, 'aria-label': 'Minified output', spellcheck: false });
$('#output').append(list, flat);
$('#output').style.overflow = 'hidden';
const outRows = virtualList(list, {
  rowHeight: 21,
  render: (i) =>
    h('div.line', null, h('b', null, i + 1), lines[i].length > 6000 ? lines[i].slice(0, 6000) : paint(lines[i])),
});
function renderOutput() {
  if (state.mode !== 'edit') return;
  const { root } = state.a;
  state.out = root
    ? stringify(root, { indent: { 2: '  ', 4: '    ', tab: '\t', min: '' }[state.style], sort: state.sort })
    : '';
  const min = state.style === 'min';
  list.hidden = min;
  flat.hidden = !min;
  if (min) {
    flat.value = state.out;
  } else {
    lines = state.out ? state.out.split('\n') : [];
    outRows.setCount(lines.length);
  }
  $('#copy').disabled = $('#save').disabled = !root;
}

/* Tree ------------------------------------------------------------------ */
const tree = { open: new Set(), rows: [], hits: new Set(), selected: null };
function flatten() {
  const rows = [];
  const { root } = state.a;
  if (root) {
    const stack = [{ node: root, depth: 0, key: null, parent: null }];
    while (stack.length) {
      const row = stack.pop();
      rows.push(row);
      if (row.node.items && tree.open.has(row.node))
        for (let i = row.node.items.length - 1; i >= 0; i--)
          stack.push({
            node: row.node.items[i],
            depth: row.depth + 1,
            key: row.node.keys ? unquote(row.node.keys[i]) : i,
            parent: row,
          });
    }
  }
  tree.rows = rows;
}
const pathOf = (row) => {
  const p = [];
  for (let r = row; r.parent; r = r.parent) p.unshift(r.key);
  return p;
};
const treeRows = virtualList($('#tree'), {
  rowHeight: 25,
  render: (i) => {
    const row = tree.rows[i];
    const { node } = row;
    const open = tree.open.has(node);
    const n = node.items?.length ?? 0;
    const value = node.items
      ? h(
          'span.p',
          null,
          `${node.keys ? '{' : '['}${n ? ` ${int(n)} ${n === 1 ? 'entry' : 'entries'} ` : ''}${node.keys ? '}' : ']'}`,
        )
      : h(
          `span.${{ string: 's', number: 'n' }[node.type] || 'l'}.truncate${tree.hits.has(node) ? '.hitme' : ''}`,
          null,
          node.raw.slice(0, 600),
        );
    return h(
      `div.node${tree.hits.has(node) ? '.hit' : ''}`,
      {
        role: 'treeitem',
        'aria-level': String(row.depth + 1),
        'aria-selected': String(tree.selected === node),
        'aria-expanded': node.items ? String(open) : null,
        'data-i': String(i),
        style: { 'padding-left': `${14 + Math.min(row.depth, 40) * 18}px` },
      },
      n
        ? h(
            'button',
            { type: 'button', tabindex: '-1', 'aria-label': open ? 'Collapse' : 'Expand' },
            icon('chevron-right', 's'),
          )
        : h('span.gap'),
      row.key !== null && [
        h(typeof row.key === 'number' ? 'span.p' : 'span.k', null, String(row.key)),
        h('span.p', null, ':'),
      ],
      value,
    );
  },
});
const drawTree = (keep) => {
  flatten();
  treeRows.setCount(tree.rows.length, keep);
};
function resetTree() {
  tree.open = new Set();
  tree.hits = new Set();
  tree.selected = null;
  const { root } = state.a;
  if (root?.items) {
    tree.open.add(root);
    for (const n of root.items.slice(0, 50)) if (n.items && n.items.length <= 20) tree.open.add(n);
  }
  selectRow(null);
  $('#find').value = '';
  $('#found').textContent = '';
  drawTree();
}
function selectRow(row) {
  tree.selected = row?.node ?? null;
  tree.row = row;
  $('#path').textContent = row ? accessor(pathOf(row)) : 'Select a row to see its path';
  for (const id of ['#copy-path', '#copy-pointer', '#copy-value']) $(id).hidden = !row;
}
function toggle(node) {
  if (tree.open.has(node)) tree.open.delete(node);
  else tree.open.add(node);
  drawTree(true);
}
$('#tree').addEventListener('click', (e) => {
  const el = e.target.closest('.node');
  if (!el) return;
  const row = tree.rows[Number(el.dataset.i)];
  if (e.target.closest('button')) toggle(row.node);
  else {
    selectRow(row);
    treeRows.refresh();
  }
});
$('#tree').addEventListener('dblclick', (e) => {
  const el = e.target.closest('.node');
  const row = el && tree.rows[Number(el.dataset.i)];
  if (row?.node.items) toggle(row.node);
});
$('#tree').addEventListener('keydown', (e) => {
  const i = tree.rows.findIndex((r) => r.node === tree.selected);
  const row = tree.rows[i];
  const go = (k) => {
    const r = tree.rows[Math.max(0, Math.min(tree.rows.length - 1, k))];
    if (r) {
      selectRow(r);
      treeRows.scrollTo(tree.rows.indexOf(r));
    }
  };
  if (e.key === 'ArrowDown') go(i + 1);
  else if (e.key === 'ArrowUp') go(i - 1);
  else if (e.key === 'ArrowRight' && row?.node.items) {
    if (tree.open.has(row.node)) go(i + 1);
    else toggle(row.node);
  } else if (e.key === 'ArrowLeft' && row) {
    if (tree.open.has(row.node)) toggle(row.node);
    else if (row.parent) go(tree.rows.indexOf(row.parent));
  } else return;
  e.preventDefault();
});
$('#expand').addEventListener('click', () => {
  const s = state.a.root ? [state.a.root] : [];
  let n = 0;
  while (s.length && n < 300_000) {
    const x = s.pop();
    if (x.items) {
      tree.open.add(x);
      n += x.items.length;
      s.push(...x.items.slice(0, 100_000));
    }
  }
  drawTree();
});
$('#collapse').addEventListener('click', () => {
  tree.open = new Set(state.a.root ? [state.a.root] : []);
  drawTree();
});
let findTimer = 0;
$('#find').addEventListener('input', (e) => {
  clearTimeout(findTimer);
  findTimer = setTimeout(() => find(e.target.value.trim().toLowerCase()), 120);
});
function find(q) {
  tree.hits = new Set();
  const { root } = state.a;
  if (!q || !root) {
    $('#found').textContent = '';
    drawTree(true);
    return;
  }
  const stack = [[root, null, '']];
  const parents = new Map();
  while (stack.length && tree.hits.size < 1000) {
    const [node, parent, key] = stack.pop();
    parents.set(node, parent);
    if (key.includes(q) || (node.raw && node.raw.toLowerCase().includes(q))) {
      tree.hits.add(node);
      for (let p = parent; p && !tree.open.has(p); p = parents.get(p)) tree.open.add(p);
    }
    if (node.items)
      for (let i = node.items.length - 1; i >= 0; i--)
        stack.push([node.items[i], node, node.keys ? node.keys[i].toLowerCase() : '']);
  }
  $('#found').textContent = tree.hits.size
    ? `${tree.hits.size >= 1000 ? '1,000+' : int(tree.hits.size)} found`
    : 'No match';
  drawTree(true);
  const first = tree.rows.findIndex((r) => tree.hits.has(r.node));
  if (first >= 0) treeRows.scrollTo(first);
}
$('#copy-path').addEventListener('click', () => copy(accessor(pathOf(tree.row)), 'Path copied'));
$('#copy-pointer').addEventListener('click', () => copy(pointer(pathOf(tree.row)), 'JSON Pointer copied'));
$('#copy-value').addEventListener('click', () => copy(stringify(tree.row.node), 'Value copied'));

/* Compare --------------------------------------------------------------- */
let result = { changes: [], truncated: false };
let visible = [];
const OPS = {
  add: ['plus-circle', 'Added', 'add'],
  remove: ['minus-circle', 'Removed', 'remove'],
  change: ['edit', 'Changed', 'change-op'],
};
const diffRows = virtualList($('#diff'), {
  rowHeight: 42,
  render: (i) => {
    const c = visible[i];
    const [ic, label, cls] = OPS[c.op];
    return h(
      'div.change',
      null,
      h(`span.op.${cls}`, null, icon(ic, 's'), label),
      h('code.truncate', { tip: accessor(c.path) }, accessor(c.path)),
      h(
        'div.vals',
        null,
        c.before && h(c.op === 'change' ? 'del.truncate' : 'code.truncate', { class: 'mono' }, preview(c.before)),
        c.op === 'change' && icon('arrow-right', 's'),
        c.after && h('code.truncate', null, preview(c.after)),
      ),
    );
  },
});
const emptyDiff = h('div.empty');
$('#diff').after(emptyDiff);
function renderDiff() {
  if (state.mode !== 'compare') return;
  const ready = state.a.root && state.b.root;
  result = ready ? diff(state.a.root, state.b.root) : { changes: [], truncated: false };
  visible = result.changes.filter((c) => state.op === 'all' || c.op === state.op);
  $('#diff-title').textContent = ready
    ? `${int(result.changes.length)}${result.truncated ? '+' : ''} ${result.changes.length === 1 ? 'difference' : 'differences'}`
    : 'Differences';
  $('#save-diff').disabled = !result.changes.length;
  $('#diff').hidden = !visible.length;
  emptyDiff.hidden = visible.length > 0;
  fill(
    emptyDiff,
    h(
      'h2',
      null,
      !ready
        ? 'Two valid documents are needed'
        : result.changes.length
          ? 'Nothing in this filter'
          : 'Both documents hold the same data',
    ),
    h(
      'p',
      null,
      ready
        ? 'Key order, spacing and number spelling such as 1.0 and 1 are ignored.'
        : 'Paste or open JSON on both sides to compare by structure.',
    ),
  );
  diffRows.setCount(visible.length);
}
$('#save-diff').addEventListener('click', () =>
  download(
    'json-differences.json',
    `${JSON.stringify(
      result.changes.map((c) => ({
        op: c.op,
        path: pointer(c.path),
        ...(c.before && { before: preview(c.before, 2000) }),
        ...(c.after && { after: preview(c.after, 2000) }),
      })),
      null,
      2,
    )}\n`,
    'application/json',
  ),
);

/* Shared ---------------------------------------------------------------- */
function renderStatus() {
  const bar = $('#status');
  const parts = [];
  const side = (doc, ed, name) => {
    if (doc.error) {
      if (!ed.value.trim()) {
        parts.push(h('span', null, `${name}: empty`));
        return;
      }
      parts.push(
        h('span.tagline.bad', null, icon('close-circle', 's'), 'Invalid'),
        h('strong', null, doc.error.message),
        h(
          'button',
          { onclick: () => ed.reveal(doc.error.offset) },
          `Line ${int(doc.error.line)}, column ${int(doc.error.column)}`,
        ),
        h('span', null, doc.error.hint),
      );
    } else {
      parts.push(
        h('span.tagline.ok', null, icon('check-circle', 's'), 'Valid'),
        h('span.num', null, `${bytes(new Blob([ed.value]).size)}`),
        h('span.num', null, `${int(doc.stats.values)} values`),
        h('span.num', null, `depth ${doc.stats.depth}`),
      );
      if (state.mode === 'edit' && state.style === 'min')
        parts.push(h('span.num', null, `minified ${bytes(new Blob([state.out]).size)}`));
      if (doc.duplicates.length) {
        const d = doc.duplicates[0];
        parts.push(
          h(
            'span.tagline.warn',
            null,
            icon('warning', 's'),
            `${doc.duplicates.length} duplicate ${doc.duplicates.length === 1 ? 'key' : 'keys'}`,
          ),
          h('button', { onclick: () => ed.reveal(d.offset) }, `"${d.key.slice(0, 40)}" on line ${int(d.line)}`),
        );
      }
    }
  };
  side(state.a, edA, 'Source');
  if (state.mode === 'compare') {
    parts.push(h('span', null, '|'));
    side(state.b, edB, 'Changed version');
  }
  fill(bar, parts);
}
function refresh() {
  if (state.mode === 'edit') renderOutput();
  if (state.mode === 'tree') resetTree();
  if (state.mode === 'compare') renderDiff();
  renderStatus();
}
const changed = (side, ed) => (text) => {
  state[side] = parse(text);
  if (state[side].error && text.trim()) ed().mark(state[side].error.line);
  refresh();
};
const edA = editor($('#editor-a'), {
  label: 'JSON source',
  placeholder: 'Paste JSON here, or drop a file',
  onChange: changed('a', () => edA),
});
const edB = editor($('#editor-b'), {
  label: 'Changed JSON',
  placeholder: 'Paste the second document here',
  onChange: changed('b', () => edB),
});
async function load(file, side) {
  if (!file) return;
  if (file.size > MAX_FILE) {
    toast(`${file.name} is larger than ${bytes(MAX_FILE)}`, 'bad');
    return;
  }
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    toast(`${file.name} is not UTF-8 text`, 'bad');
    return;
  }
  $(`#name-${side}`).textContent = file.name;
  if (side === 'a') state.name = file.name.replace(/\.[^.]+$/, '');
  (side === 'a' ? edA : edB).set(text);
}
$('#open').addEventListener('click', () => $('#file').click());
$('#open-b').addEventListener('click', () => $('#file-b').click());
$('#file').addEventListener('change', (e) => {
  load(e.target.files[0], 'a');
  e.target.value = '';
});
$('#file-b').addEventListener('change', (e) => {
  load(e.target.files[0], 'b');
  e.target.value = '';
});
dropFiles($('#pane-a'), (f) => load(f[0], 'a'));
dropFiles($('#pane-b'), (f) => load(f[0], 'b'));
$('#clear').addEventListener('click', () => {
  $('#name-a').textContent = '';
  edA.set('');
});
$('#swap').addEventListener('click', () => {
  const [x, y] = [edA.value, edB.value];
  const n = $('#name-a').textContent;
  $('#name-a').textContent = $('#name-b').textContent;
  $('#name-b').textContent = n;
  edA.set(y);
  edB.set(x);
});
$('#copy').addEventListener('click', () => copy(state.out, 'Output copied'));
$('#save').addEventListener('click', () =>
  download(
    `${state.name}${state.style === 'min' ? '.min' : ''}.json`,
    state.style === 'min' ? state.out : `${state.out}\n`,
    'application/json',
  ),
);
$('#sort').addEventListener('change', (e) => {
  state.sort = e.target.checked;
  renderOutput();
  renderStatus();
});
group($('#style'), 'aria-pressed', (v) => {
  state.style = v;
  renderOutput();
  renderStatus();
})('2', true);
group($('#ops'), 'aria-pressed', (v) => {
  state.op = v;
  renderDiff();
})('all', true);
const setMode = group($('#mode'), 'aria-selected', (v) => {
  state.mode = v;
  main.dataset.mode = v;
  $('#title-a').textContent = v === 'compare' ? 'Original' : 'Source';
  refresh();
});

const SAMPLE =
  '{"service":"orders-api","version":"2.4.1","enabled":true,"replicas":3,"ledgerId":12345678901234567890,"limits":{"cpu":0.5,"memoryMb":512,"burst":null},"routes":[{"path":"/orders","methods":["GET","POST"],"timeoutMs":3000},{"path":"/orders/{id}","methods":["GET","DELETE"],"timeoutMs":1500}],"regions":["eu-west","us-east"],"contact":{"team":"platform","channel":"#orders"}}';
const SAMPLE_B =
  '{\n  "service": "orders-api",\n  "version": "2.5.0",\n  "enabled": true,\n  "replicas": 5,\n  "ledgerId": 12345678901234567891,\n  "limits": { "cpu": 0.50, "memoryMb": 768, "burst": null },\n  "routes": [\n    { "path": "/orders", "methods": ["GET", "POST"], "timeoutMs": 3000 },\n    { "path": "/orders/{id}", "methods": ["GET", "PATCH", "DELETE"], "timeoutMs": 1500 },\n    { "path": "/health", "methods": ["GET"], "timeoutMs": 500 }\n  ],\n  "regions": ["eu-west", "us-east", "ap-south"]\n}\n';
$('#sample').addEventListener('click', () => {
  $('#name-a').textContent = 'sample.json';
  $('#name-b').textContent = 'sample-next.json';
  edB.set(SAMPLE_B);
  edA.set(state.mode === 'edit' ? SAMPLE : stringify(parse(SAMPLE).root));
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    if (state.mode === 'edit' && state.a.root) $('#save').click();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'o') {
    e.preventDefault();
    $('#open').click();
  }
});
setMode('edit');
