import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, stringify, canonicalNumber, pointer, accessor, MAX_DEPTH } from '../app/lib/json.js';
import { diff, preview } from '../app/lib/diff.js';

const root = (/** @type {string} */ t) => {
  const r = parse(t);
  assert.equal(r.error, null, JSON.stringify(r.error));
  return /** @type {import('../app/lib/json.js').Node} */ (r.root);
};

test('agrees with JSON.parse about what is valid', () => {
  const good = [
    '0',
    '-0',
    '1.5e+10',
    '""',
    '"\\u00e9\\n"',
    '[]',
    '{}',
    '[1,2,[3]]',
    '{"a":{"b":[true,false,null]}}',
    ' \n\t[ ] ',
    '"\u2028"',
    '[1E5]',
    '{"":1}',
  ];
  const bad = [
    '',
    ' ',
    '01',
    '-',
    '1.',
    '.5',
    '1e',
    '+1',
    'nul',
    'truex',
    '[1,]',
    '[,1]',
    '{"a":1,}',
    '{a:1}',
    "{'a':1}",
    '[1 2]',
    '{"a" 1}',
    '{"a":}',
    '"abc',
    '"\n"',
    '"\\x"',
    '"\\u12"',
    '[1',
    '{"a":1',
    '1 2',
    '// x\n1',
    'NaN',
    '\u00a01',
    '[1}',
    '{"a":1]',
    '"\t"',
    ']',
  ];
  for (const t of good) {
    assert.equal(parse(t).error, null, t);
    assert.deepEqual(JSON.parse(stringify(root(t))), JSON.parse(t));
  }
  for (const t of bad) {
    assert.throws(() => JSON.parse(t), undefined, t);
    assert.ok(parse(t).error, `should reject ${JSON.stringify(t)}`);
  }
});

test('random mutations never disagree with JSON.parse', () => {
  let seed = 7;
  const rnd = (/** @type {number} */ n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const base = '{"a":[1,2.5,-3e2,"x\\n",true,null],"b":{"c":"d"},"e":""}';
  const chars = '{}[]",:\\0123456789.eE+-truefalsn \n';
  for (let i = 0; i < 20000; i++) {
    let t = base;
    for (let k = 0; k <= rnd(3); k++) {
      const p = rnd(t.length);
      t = rnd(2) ? t.slice(0, p) + t.slice(p + 1) : t.slice(0, p) + chars[rnd(chars.length)] + t.slice(p + rnd(2));
    }
    let ok = true;
    try {
      JSON.parse(t);
    } catch {
      ok = false;
    }
    assert.equal(parse(t).error === null, ok, t);
  }
});

test('errors point at the exact place with a useful hint', () => {
  const at = (/** @type {string} */ t) => {
    const { error } = parse(t);
    assert.ok(error);
    return [error.line, error.column, error.message];
  };
  assert.deepEqual(at('{\n  "a": 1,\n  "b": 2,\n}'), [3, 9, 'Trailing comma']);
  assert.deepEqual(at('{\n  "a": 1\n  "b": 2\n}'), [3, 3, 'Missing comma']);
  assert.deepEqual(at('{"a": undefined}'), [1, 7, 'undefined is not a JSON value']);
  assert.deepEqual(at('[1,\n[2'), [2, 1, 'This array is never closed']);
  assert.deepEqual(at("{'a':1}"), [1, 2, 'Single quotes are not allowed']);
});

test('number and string literals survive formatting unchanged', () => {
  const t = '{"id":12345678901234567890,"x":1.10,"y":1E400,"s":"\\u00e9\\/"}';
  assert.equal(stringify(root(t), { indent: '' }), t);
  assert.equal(stringify(root(stringify(root(t))), { indent: '' }), t);
});

test('formatting matches JSON.stringify and can sort keys', () => {
  const v = { b: [1, { c: [] }, {}], a: { z: 1, y: 'q' } };
  assert.equal(stringify(root(JSON.stringify(v))), JSON.stringify(v, null, 2));
  assert.equal(stringify(root(JSON.stringify(v)), { indent: '\t' }), JSON.stringify(v, null, '\t'));
  assert.equal(
    stringify(root(JSON.stringify(v)), { indent: '', sort: true }),
    '{"a":{"y":"q","z":1},"b":[1,{"c":[]},{}]}',
  );
});

test('duplicate keys are reported with their position', () => {
  assert.deepEqual(parse('{"a":1,\n"\\u0061":2}').duplicates, [{ key: 'a', offset: 8, line: 2, column: 1 }]);
});

test('deep nesting is limited instead of crashing', () => {
  assert.equal(parse('['.repeat(MAX_DEPTH) + ']'.repeat(MAX_DEPTH)).error, null);
  assert.match(parse('['.repeat(200000)).error?.message ?? '', /deeper/);
});

test('canonical numbers compare by value without rounding', () => {
  for (const [a, b] of [
    ['1', '1.0'],
    ['10', '1e1'],
    ['0.10', '1e-1'],
    ['-0', '0'],
    ['120', '1.2E2'],
  ])
    assert.equal(canonicalNumber(a), canonicalNumber(b));
  assert.notEqual(canonicalNumber('12345678901234567890'), canonicalNumber('12345678901234567891'));
});

test('structural diff ignores order and spacing and aligns arrays', () => {
  const d = (/** @type {any} */ a, /** @type {any} */ b) =>
    diff(root(JSON.stringify(a)), root(JSON.stringify(b))).changes.map((c) => `${c.op} ${pointer(c.path)}`);
  assert.deepEqual(d({ a: 1, b: 2 }, { b: 2, a: 1 }), []);
  assert.deepEqual(d({ a: 1, b: 2 }, { a: 3, c: 2 }), ['change /a', 'remove /b', 'add /c']);
  assert.deepEqual(d([1, 2, 3, 4], [1, 3, 4]), ['remove /1']);
  assert.deepEqual(d([1, 2], [0, 1, 2]), ['add /0']);
  assert.deepEqual(d([{ id: 1, v: 1 }, { id: 2 }], [{ id: 1, v: 2 }, { id: 2 }]), ['change /0/v']);
  assert.deepEqual(d({ a: [] }, { a: {} }), ['change /a']);
  assert.equal(diff(root('[1.0]'), root('[1]')).changes.length, 0);
  assert.equal(
    diff(
      root(
        JSON.stringify(
          Array(50)
            .fill(1)
            .map((_, i) => ({ i })),
        ),
      ),
      root(
        JSON.stringify(
          Array(50)
            .fill(1)
            .map((_, i) => ({ i: -i - 1 })),
        ),
      ),
      { limit: 10 },
    ).truncated,
    true,
  );
});

test('paths are escaped', () => {
  assert.equal(pointer(['a/b', 'c~d', 0]), '/a~1b/c~0d/0');
  assert.equal(accessor(['a', 'b c', 2]), '$.a["b c"][2]');
  assert.equal(preview(root('{"a": [1, 2]}')), '{"a":[1,2]}');
});

test('a 10 MB document parses and formats quickly', () => {
  const text = JSON.stringify(
    Array.from({ length: 90000 }, (_, i) => ({
      id: i,
      name: `item ${i}`,
      tags: ['a', 'b'],
      price: i / 7,
      ok: i % 2 === 0,
      note: 'x'.repeat(20),
    })),
  );
  const t = performance.now();
  const out = stringify(root(text));
  const took = performance.now() - t;
  assert.ok(out.length > text.length);
  assert.ok(took < 5000, `${took} ms`);
});
