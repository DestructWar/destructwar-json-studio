import { canonicalNumber, stringify, unquote } from './json.js';
/** @typedef {import('./json.js').Node} Node */
/** @typedef {{op:'add'|'remove'|'change', path:(string|number)[], before?:Node, after?:Node}} Change */

/** Structural fingerprint: key order and number spelling do not matter. */
function printer() {
  /** @type {WeakMap<Node, string>} */ const memo = new WeakMap();
  /** @param {Node} n @returns {string} */
  const print = (n) => {
    const hit = memo.get(n);
    if (hit !== undefined) return hit;
    let s;
    if (n.keys) {
      const map = members(n);
      s = `{${[...map.keys()]
        .sort()
        .map((k) => `${JSON.stringify(k)}:${print(/** @type {Node} */ (map.get(k)))}`)
        .join()}}`;
    } else if (n.items) s = `[${n.items.map(print).join()}]`;
    else
      s =
        n.type === 'number'
          ? canonicalNumber(n.raw ?? '')
          : n.type === 'string'
            ? JSON.stringify(unquote(n.raw ?? '""'))
            : (n.raw ?? '');
    memo.set(n, s);
    return s;
  };
  return print;
}
/** Last duplicate wins, as in JSON.parse. @param {Node} n */
const members = (n) => new Map((n.keys ?? []).map((k, i) => [unquote(k), /** @type {Node[]} */ (n.items)[i]]));

/** Longest common subsequence of two short lists. @param {string[]} a @param {string[]} b @returns {[number, number][]} */
function lcs(a, b) {
  const w = b.length + 1;
  const t = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  /** @type {[number, number][]} */ const pairs = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
    else j++;
  }
  return pairs;
}

/**
 * Compare two documents by structure.
 * @param {Node} left @param {Node} right
 * @param {{limit?:number}} [options]
 * @returns {{changes:Change[], truncated:boolean}}
 */
export function diff(left, right, { limit = 5000 } = {}) {
  const print = printer();
  /** @type {Change[]} */ const changes = [];
  let truncated = false;
  const push = (/** @type {Change} */ c) => {
    if (changes.length < limit) changes.push(c);
    else truncated = true;
  };
  /** @param {Node} a @param {Node} b @param {(string|number)[]} path */
  const walk = (a, b, path) => {
    if (truncated || print(a) === print(b)) return;
    if (a.keys && b.keys) {
      const x = members(a);
      const y = members(b);
      for (const [k, v] of x) {
        const o = y.get(k);
        if (o) walk(v, o, [...path, k]);
        else push({ op: 'remove', path: [...path, k], before: v });
      }
      for (const [k, v] of y) if (!x.has(k)) push({ op: 'add', path: [...path, k], after: v });
      return;
    }
    if (a.items && b.items && !a.keys && !b.keys) {
      const x = a.items;
      const y = b.items;
      let s = 0;
      while (s < x.length && s < y.length && print(x[s]) === print(y[s])) s++;
      let e = 0;
      while (e < x.length - s && e < y.length - s && print(x[x.length - 1 - e]) === print(y[y.length - 1 - e])) e++;
      const midA = x.slice(s, x.length - e);
      const midB = y.slice(s, y.length - e);
      // Align moved blocks when the changed window is small enough; otherwise compare by index.
      const pairs = midA.length * midB.length <= 4_000_000 ? lcs(midA.map(print), midB.map(print)) : [];
      let i = 0;
      let j = 0;
      for (const [p, q] of [...pairs, /** @type {[number, number]} */ ([midA.length, midB.length])]) {
        while (i < p && j < q) {
          walk(midA[i], midB[j], [...path, s + j]);
          i++;
          j++;
        }
        while (i < p) {
          push({ op: 'remove', path: [...path, s + i], before: midA[i] });
          i++;
        }
        while (j < q) {
          push({ op: 'add', path: [...path, s + j], after: midB[j] });
          j++;
        }
        i = p + 1;
        j = q + 1;
      }
      return;
    }
    push({ op: 'change', path, before: a, after: b });
  };
  walk(left, right, []);
  return { changes, truncated };
}

/** One line preview of a value. @param {Node} node */
export function preview(node, max = 160) {
  const s =
    node.items && node.end - node.start > 4000
      ? `${node.keys ? 'Object' : 'Array'} (${node.items.length} ${node.items.length === 1 ? 'entry' : 'entries'})`
      : stringify(node, { indent: '' });
  return s.length > max ? `${s.slice(0, max)}...` : s;
}
