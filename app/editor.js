import { h } from './ds/ds.js';

const TOKEN = /("(?:[^"\\]|\\.)*"?)(\s*:)?|(-?\d[\d.eE+-]*)|\b(true|false|null)\b|([{}[\],:])/g;
/** Color one line. JSON strings never span lines, so lines can be painted independently. */
export function paint(line) {
  const out = [];
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    if (m.index > at) out.push(line.slice(at, m.index));
    if (m[1]) {
      out.push(h(m[2] ? 'span.k' : 'span.s', null, m[1]));
      if (m[2]) out.push(h('span.p', null, m[2]));
    } else out.push(h(m[3] ? 'span.n' : m[4] ? 'span.l' : 'span.p', null, m[0]));
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push(line.slice(at));
  return out;
}

const ROW = 21;
const TOP = 12;
/** Textarea with a painted layer behind it. Only visible lines are painted, so size does not matter. */
export function editor(host, { label, placeholder, onChange }) {
  const area = h('textarea', {
    'aria-label': label,
    placeholder,
    spellcheck: false,
    autocomplete: 'off',
    autocapitalize: 'off',
    wrap: 'off',
  });
  const gutter = h('div.gutter', { 'aria-hidden': 'true' });
  const layer = h('div');
  const paintBox = h('div.paint', { 'aria-hidden': 'true' }, layer);
  host.append(gutter, paintBox, area);
  let starts = [0];
  let text = '';
  let bad = 0;
  let timer = 0;
  const index = () => {
    starts = [0];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  };
  const line = (i) => text.slice(starts[i], i + 1 < starts.length ? starts[i + 1] - 1 : text.length);
  function draw() {
    const from = Math.max(0, Math.floor((area.scrollTop - TOP) / ROW));
    const to = Math.min(starts.length, from + Math.ceil(area.clientHeight / ROW) + 2);
    let plain = false;
    const rows = [];
    const nums = [];
    for (let i = from; i < to; i++) {
      const s = line(i);
      if (s.length > 6000) plain = true;
    }
    for (let i = from; i < to; i++) {
      nums.push(h(i + 1 === bad ? 'div.bad' : 'div', null, i + 1));
      if (!plain) rows.push(h(i + 1 === bad ? 'div.line.bad' : 'div.line', null, paint(line(i))));
    }
    host.classList.toggle('plain', plain || !text);
    gutter.replaceChildren(...nums);
    layer.replaceChildren(...rows);
    const y = TOP + from * ROW - area.scrollTop;
    gutter.style.paddingTop = `${y}px`;
    if (y < 0) {
      gutter.style.paddingTop = '0';
      gutter.style.marginTop = `${y}px`;
    } else gutter.style.marginTop = '0';
    layer.style.transform = `translate(${-area.scrollLeft}px, ${y}px)`;
    layer.style.minWidth = '100%';
  }
  const update = () => {
    text = area.value;
    index();
    bad = 0;
    draw();
  };
  area.addEventListener('input', () => {
    update();
    clearTimeout(timer);
    timer = setTimeout(() => onChange(text), text.length > 500_000 ? 350 : 90);
  });
  area.addEventListener('scroll', draw);
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      document.execCommand('insertText', false, '  ');
    }
  });
  new ResizeObserver(draw).observe(host);
  draw();
  return {
    get value() {
      return text;
    },
    set(value) {
      area.value = value;
      update();
      area.scrollTop = 0;
      area.scrollLeft = 0;
      draw();
      onChange(text);
    },
    mark(n) {
      bad = n;
      draw();
    },
    reveal(offset) {
      let n = starts.length - 1;
      while (n > 0 && starts[n] > offset) n--;
      area.focus();
      area.setSelectionRange(offset, Math.min(text.length, offset + 1));
      area.scrollTop = Math.max(0, n * ROW - area.clientHeight / 2);
      draw();
    },
  };
}
