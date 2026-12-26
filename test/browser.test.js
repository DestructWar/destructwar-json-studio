import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, findBrowser } from '../scripts/lib/cdp.js';
import { serve } from '../scripts/serve.js';

const skip = findBrowser() ? false : 'no Chromium based browser';
/** @type {any} */ let browser;
/** @type {any} */ let site;
/** @type {any} */ let page;
const text = (/** @type {string} */ s) =>
  page.evaluate((/** @type {string} */ q) => document.querySelector(q)?.textContent, s);
before(async () => {
  if (skip) return;
  [browser, site] = await Promise.all([launch(), serve()]);
  page = await browser.newPage();
  await page.goto(site.url);
  await page.waitFor("document.querySelector('#mode [aria-selected=true]')");
});
after(async () => {
  await browser?.close();
  await site?.close();
});

test('formats, minifies and reports errors', { skip }, async () => {
  await page.fill('#editor-a textarea', '{"b":1,"a":[1,2]}');
  await page.waitFor("document.querySelector('#status').textContent.includes('Valid')");
  assert.equal(
    await page.evaluate(() =>
      [...document.querySelectorAll('#output .line')]
        .map((l) => l.lastChild && l.textContent.replace(/^\d+/, ''))
        .join('\n'),
    ),
    '{\n  "b": 1,\n  "a": [\n    1,\n    2\n  ]\n}',
  );
  await page.click('#sort');
  await page.click('#style [data-value="min"]');
  assert.equal(
    await page.evaluate(() => /** @type {any} */ (document.querySelector('#output textarea')).value),
    '{"a":[1,2],"b":1}',
  );
  await page.fill('#editor-a textarea', '{"a":1,}');
  await page.waitFor("document.querySelector('#status').textContent.includes('Trailing comma')");
  assert.match(await text('#status'), /Line 1, column 7/);
  await page.click('#sort');
  await page.click('#style [data-value="2"]');
});
test('tree expands, searches and shows the path', { skip }, async () => {
  await page.click('#sample');
  await page.click('#mode [data-value="tree"]');
  await page.fill('#find', 'timeout');
  await page.waitFor("document.querySelector('#found').textContent.includes('2 found')");
  await page.click('#tree .node.hit');
  assert.equal(await text('#path'), '$.routes[0].timeoutMs');
});
test('compare lists structural differences', { skip }, async () => {
  await page.click('#mode [data-value="compare"]');
  await page.waitFor("document.querySelector('#diff-title').textContent.startsWith('8 ')");
  await page.click('#ops [data-value="add"]');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.change').length), 3);
});
test('markup in values is shown as text', { skip }, async () => {
  await page.fill('#editor-a textarea', '{"<img src=x onerror=alert(1)>":"<script>1</script>"}');
  await page.click('#mode [data-value="tree"]');
  assert.equal(
    await page.evaluate(() => document.querySelectorAll('#tree img, #tree script, #editor-a img').length),
    0,
  );
});
test('no errors and no request leaves the page origin', { skip }, () => {
  assert.deepEqual(page.errors, []);
  assert.deepEqual(
    page.requests.filter((/** @type {string} */ u) => !u.startsWith(site.url) && !/^(data|blob):/.test(u)),
    [],
  );
});
