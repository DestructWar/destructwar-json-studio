// Strict RFC 8259 parser that keeps source positions and the original number and string literals.
// JSON.parse would round 12345678901234567890 and hide duplicate keys; this parser does neither.

/**
 * @typedef {object} Node
 * @property {'object'|'array'|'string'|'number'|'boolean'|'null'} type
 * @property {number} start
 * @property {number} end
 * @property {string} [raw] literal text for scalars
 * @property {Node[]} [items] child values
 * @property {string[]} [keys] raw key literals, parallel to items (objects only)
 */
/** @typedef {{message:string, hint:string, offset:number, line:number, column:number}} JsonError */
/** @typedef {{key:string, offset:number, line:number, column:number}} Duplicate */

export const MAX_DEPTH = 5000;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const WORDS = /** @type {const} */ ({ t: ['true', 'boolean'], f: ['false', 'boolean'], n: ['null', 'null'] });

/** @param {string} text @param {number} offset */
export function position(text, offset) {
  let line = 1;
  let last = -1;
  for (let i = text.indexOf('\n'); i !== -1 && i < offset; i = text.indexOf('\n', i + 1)) {
    line++;
    last = i;
  }
  return { line, column: offset - last };
}

/** @param {string} raw JSON string literal @returns {string} */
export const unquote = (raw) => (raw.includes('\\') ? JSON.parse(raw) : raw.slice(1, -1));

class Fail extends Error {
  /** @param {string} message @param {number} offset */
  constructor(message, offset, hint = '') {
    super(message);
    this.offset = offset;
    this.hint = hint;
  }
}

/** @param {string} text @param {number} i */
function readString(text, i) {
  const start = i++;
  for (;;) {
    const c = text.charCodeAt(i);
    if (c === 34) return i + 1;
    if (Number.isNaN(c)) throw new Fail('This string is never closed', start, 'Add a closing double quote.');
    if (c === 92) {
      const e = text[i + 1];
      if (e === 'u') {
        if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6)))
          throw new Fail('Invalid unicode escape', i, 'Use \\u followed by four hexadecimal digits.');
        i += 6;
      } else if (e !== undefined && '"\\/bfnrt'.includes(e)) i += 2;
      else throw new Fail(`Invalid escape sequence \\${e ?? ''}`, i, 'Write a backslash as \\\\.');
    } else if (c < 32) {
      throw new Fail(
        c === 10 || c === 13 ? 'Line break inside a string' : 'Control character inside a string',
        i,
        c === 9 ? 'Write a tab as \\t.' : 'Close the string on the same line, or write \\n.',
      );
    } else i++;
  }
}

/** @param {string} text @param {number} i @returns {Fail} */
function unexpected(text, i, wanted = 'a value') {
  const c = text[i];
  if (c === undefined) return new Fail('The document ends too early', i, `Expected ${wanted}.`);
  if (c === "'") return new Fail('Single quotes are not allowed', i, 'Use double quotes for keys and strings.');
  if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*'))
    return new Fail('Comments are not part of JSON', i, 'Remove the comment.');
  if (c === ',') return new Fail('Unexpected comma', i, `Expected ${wanted}. Check for a repeated comma.`);
  const word = /^[A-Za-z_$][\w$]*/.exec(text.slice(i, i + 40))?.[0];
  if (word && /^(NaN|Infinity|undefined)$/.test(word))
    return new Fail(`${word} is not a JSON value`, i, 'Use null or a string instead.');
  if (word && /^(True|False|None)$/.test(word))
    return new Fail(`${word} is not a JSON value`, i, `Use ${word === 'None' ? 'null' : word.toLowerCase()}.`);
  if (word)
    return new Fail(
      `Unexpected word "${word}"`,
      i,
      wanted === 'a key' ? 'Wrap keys in double quotes.' : 'Wrap text in double quotes.',
    );
  return new Fail(
    `Unexpected character "${String.fromCodePoint(text.codePointAt(i) ?? 0)}"`,
    i,
    `Expected ${wanted}.`,
  );
}

/**
 * Parse without recursion so deeply nested input cannot exhaust the call stack.
 * @param {string} text
 * @returns {{root:Node|null, error:JsonError|null, duplicates:Duplicate[], stats:{values:number, depth:number}}}
 */
export function parse(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  /** @type {{node:Node, seen:Set<string>|null}[]} */ const stack = [];
  /** @type {{key:string, offset:number}[]} */ const dup = [];
  const stats = { values: 0, depth: 0 };
  /** @type {Node|null} */ let root = null;
  const space = () => {
    for (;;) {
      const c = text.charCodeAt(i);
      if (c === 32 || c === 10 || c === 13 || c === 9) i++;
      else return;
    }
  };
  try {
    space();
    if (i >= text.length) throw new Fail('The document is empty', 0, 'Paste or open some JSON.');
    let expect = 'value';
    for (;;) {
      space();
      const top = stack[stack.length - 1];
      if (expect === 'value') {
        const c = text[i];
        const start = i;
        /** @type {Node} */ let node;
        if (c === '{' || c === '[') {
          node = { type: c === '{' ? 'object' : 'array', start, end: 0, items: [] };
          if (c === '{') node.keys = [];
          i++;
        } else if (c === '"') {
          i = readString(text, i);
          node = { type: 'string', start, end: i, raw: text.slice(start, i) };
        } else if (c === '-' || (c >= '0' && c <= '9')) {
          NUMBER.lastIndex = i;
          const m = NUMBER.exec(text);
          if (!m) throw new Fail('Invalid number', i, 'A minus sign must be followed by a digit.');
          i += m[0].length;
          if (/[\d.eE+]/.test(text[i] ?? ''))
            throw new Fail(
              'Invalid number',
              start,
              text[i] === '.' || /[eE]/.test(text[i])
                ? 'Digits are missing after the decimal point or exponent.'
                : 'Numbers cannot start with an extra zero.',
            );
          node = { type: 'number', start, end: i, raw: m[0] };
        } else if (c === 't' || c === 'f' || c === 'n') {
          const [word, type] = WORDS[c];
          if (!text.startsWith(word, i) || /\w/.test(text[i + word.length] ?? '')) throw unexpected(text, i);
          i += word.length;
          node = { type, start, end: i, raw: word };
        } else {
          if (c === ']' && top?.node.type === 'array')
            throw new Fail(
              'Trailing comma',
              text.lastIndexOf(',', i),
              'Remove the comma before the closing bracket.',
            );
          throw unexpected(text, i);
        }
        stats.values++;
        if (top) top.node.items?.push(node);
        else root = node;
        if (node.items) {
          stack.push({ node, seen: node.keys ? new Set() : null });
          if (stack.length > stats.depth) stats.depth = stack.length;
          if (stack.length > MAX_DEPTH)
            throw new Fail(`Nesting is deeper than ${MAX_DEPTH} levels`, i, 'Flatten the document.');
          space();
          if (text[i] === (node.keys ? '}' : ']')) expect = 'close';
          else expect = node.keys ? 'key' : 'value';
        } else expect = 'after';
      } else if (expect === 'key') {
        if (text[i] !== '"') {
          if (text[i] === '}')
            throw new Fail('Trailing comma', text.lastIndexOf(',', i), 'Remove the comma before the closing brace.');
          throw unexpected(text, i, 'a key');
        }
        const start = i;
        i = readString(text, i);
        const raw = text.slice(start, i);
        const key = unquote(raw);
        if (top.seen?.has(key)) dup.push({ key, offset: start });
        else top.seen?.add(key);
        top.node.keys?.push(raw);
        space();
        if (text[i] !== ':') throw unexpected(text, i, 'a colon after the key');
        i++;
        expect = 'value';
      } else if (expect === 'close') {
        i++;
        top.node.end = i;
        stack.pop();
        expect = 'after';
      } else {
        if (!top) {
          if (i < text.length)
            throw new Fail('Extra text after the document', i, 'A JSON document holds a single value.');
          break;
        }
        const close = top.node.keys ? '}' : ']';
        if (text[i] === ',') {
          i++;
          expect = top.node.keys ? 'key' : 'value';
        } else if (text[i] === close) expect = 'close';
        else if (text[i] === undefined)
          throw new Fail(`This ${top.node.type} is never closed`, top.node.start, `Add a closing ${close}.`);
        else
          throw new Fail(
            /["\d{[tfn-]/.test(text[i]) ? 'Missing comma' : `Unexpected character "${text[i]}"`,
            i,
            `Expected a comma or ${close}.`,
          );
      }
    }
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    return {
      root: null,
      error: { message: e.message, hint: e.hint, offset: e.offset, ...position(text, e.offset) },
      duplicates: [],
      stats,
    };
  }
  return {
    root,
    error: null,
    duplicates: dup.slice(0, 200).map((d) => ({ ...d, ...position(text, d.offset) })),
    stats,
  };
}

/**
 * Serialise a tree. Literals are copied as written, so no number loses precision.
 * @param {Node} root
 * @param {{indent?:string, sort?:boolean}} [options] an empty indent minifies
 */
export function stringify(root, { indent = '  ', sort = false } = {}) {
  /** @type {string[]} */ const out = [];
  const pads = [''];
  const pad = (/** @type {number} */ d) => {
    while (pads.length <= d) pads.push(pads[pads.length - 1] + indent);
    return pads[d];
  };
  /** @type {{node:Node, order:number[]|null, at:number}[]} */ const stack = [];
  const open = (/** @type {Node} */ node) => {
    if (!node.items) {
      out.push(node.raw ?? '');
      return;
    }
    if (!node.items.length) {
      out.push(node.keys ? '{}' : '[]');
      return;
    }
    out.push(node.keys ? '{' : '[');
    const keys = node.keys?.map(unquote);
    stack.push({
      node,
      at: 0,
      order:
        sort && keys
          ? keys.map((_, k) => k).sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b))
          : null,
    });
  };
  open(root);
  while (stack.length) {
    const f = stack[stack.length - 1];
    const items = f.node.items ?? [];
    if (f.at === items.length) {
      stack.pop();
      if (indent) out.push('\n', pad(stack.length));
      out.push(f.node.keys ? '}' : ']');
      continue;
    }
    if (f.at) out.push(',');
    if (indent) out.push('\n', pad(stack.length));
    const k = f.order ? f.order[f.at] : f.at;
    f.at++;
    if (f.node.keys) out.push(f.node.keys[k], indent ? ': ' : ':');
    open(items[k]);
  }
  return out.join('');
}

/** Canonical form of a number literal, so 1.0, 1 and 10e-1 compare equal without rounding. @param {string} raw */
export function canonicalNumber(raw) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!m) return raw;
  const digits = (m[2] + (m[3] ?? '')).replace(/^0+/, '');
  if (!digits) return '0';
  const trimmed = digits.replace(/0+$/, '');
  return `${m[1]}${trimmed}e${BigInt(m[4] ?? 0) - BigInt((m[3] ?? '').length) + BigInt(digits.length - trimmed.length)}`;
}

/** RFC 6901 pointer. @param {(string|number)[]} path */
export const pointer = (path) => path.map((p) => `/${String(p).replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');
/** JavaScript style accessor. @param {(string|number)[]} path */
export const accessor = (path) =>
  `$${path.map((p) => (typeof p === 'number' ? `[${p}]` : /^[A-Za-z_$][\w$]*$/.test(p) ? `.${p}` : `[${JSON.stringify(p)}]`)).join('')}`;
