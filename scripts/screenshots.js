import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch, sleep } from './lib/cdp.js';
import { serve } from './serve.js';

const out = path.resolve(import.meta.dirname, '../docs/screenshots');
await mkdir(out, { recursive: true });
const [browser, site] = await Promise.all([launch(), serve()]);
try {
  const page = await browser.newPage({ width: 1440, height: 860, scale: 1.5 });
  const shot = async (name) => {
    await page.evaluate('document.fonts.ready.then(() => true)');
    await sleep(350);
    await writeFile(path.join(out, `${name}.png`), await page.screenshot());
  };
  await page.goto(site.url);
  await page.waitFor("document.querySelector('#mode [aria-selected=true]')");
  await page.click('#mode [data-value="compare"]');
  await page.click('#sample');
  await page.hover(5, 5);
  await shot('compare');
  await page.click('#mode [data-value="edit"]');
  await page.click('#sample');
  await page.hover(5, 5);
  await shot('format');
  await page.click('#mode [data-value="tree"]');
  await page.fill('#find', 'orders');
  await sleep(250);
  await page.click('#tree .node.hit');
  await shot('tree');
} finally {
  await browser.close();
  await site.close();
}
