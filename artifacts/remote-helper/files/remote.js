// The remote: what the scan must answer, how it's cleaned, and how it's drawn (SVG, 1000 units wide).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

const ICONS = {
  power:'M12 3v8M7 6a8 8 0 1 0 10 0', up:'M6 15l6-6 6 6', down:'M6 9l6 6 6-6', left:'M15 6l-6 6 6 6', right:'M9 6l6 6-6 6',
  home:'M4 11l8-7 8 7M6 10v10h12V10', back:'M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3', menu:'M4 7h16M4 12h16M4 17h16',
  mute:'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6', volume:'M4 9h4l5-4v14l-5-4H4zM16 9q3 3 0 6M19 6q5 6 0 12',
  play:'M8 5l11 7-11 7z', pause:'M9 5v14M15 5v14', playpause:'M4 5l9 7-9 7zM16 5v14M20 5v14', stop:'M6 6h12v12H6z',
  rewind:'M12 6l-8 6 8 6zM20 6l-8 6 8 6z', forward:'M4 6l8 6-8 6zM12 6l8 6-8 6z', previous:'M19 6l-10 6 10 6zM5 5v14', next:'M5 6l10 6-10 6zM19 5v14',
  record:'M12 6a6 6 0 1 0 .01 0z', mic:'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  settings:'M12 9a3 3 0 1 0 .01 0zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2',
  input:'M10 5h10v14H10M3 12h11M10 8l4 4-4 4', plus:'M12 5v14M5 12h14', minus:'M5 12h14', info:'M12 11v7M12 6v.5',
  search:'M10 4a6 6 0 1 0 .01 0zM15 15l5 5', guide:'M4 5h16v14H4zM4 10h16M10 10v9', exit:'M6 6l12 12M18 6L6 18', apps:'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z'
};
const SHAPES = ['circle','oval','rect','pill','half-top','half-bottom','half-left','half-right','ring-up','ring-down','ring-left','ring-right'];

const SCAN_SYSTEM = `You turn a photo of a remote control into data for an exact drawing of it. Look closely: count the rows and columns of buttons, read every printed word, and measure positions against the outline of the remote itself, not of the photo. Reply with one JSON object and nothing else.`;
const SCAN_PROMPT = `Describe the remote in this photo as JSON:
{"found":true,
 "name":"brand and kind, e.g. Samsung TV remote",
 "aspect":length of the remote divided by its width (e.g. 3.8),
 "body":{"color":"#rrggbb","radius":corner radius as a fraction of the width, 0 to 0.5},
 "decor":[{"type":"text","text":"SAMSUNG","x":0.5,"y":0.95,"size":0.09,"color":"#rrggbb"},{"type":"rect","x":0.5,"y":0.2,"w":0.9,"h":0.1,"color":"#rrggbb"}],
 "buttons":[{"id":"vol_up","label":"Volume up","does":"makes the sound louder","text":"+","icon":"","x":0.2,"y":0.6,"w":0.18,"h":0.05,"shape":"half-top","color":"#rrggbb","ink":"#rrggbb"}]}

Rules
- The remote is upright in your answer (the end pointed at the TV is the top), even if it lies sideways in the photo.
- x and y are the CENTRE. x and w are fractions of the remote's width, y and h of its length, all from 0 to 1. Correct for perspective.
- List EVERY button, top to bottom: digits, colour keys, small ones too. Each has its own unique id (short lower_case).
- label: the name to call it by when telling someone to press it, close to what's printed. does: what it does, in a few words; for a worn or unknown button, your best guess from its place, ending in "?".
- text: exactly what is printed ON the button (short), or "". icon: when the button carries a symbol, one of ${Object.keys(ICONS).join(', ')}; else "".
- Words printed beside or above a button go in decor as text (size: letter height as a fraction of the width).
- shape: one of ${SHAPES.join(', ')}. A rocker (volume, channel) is two buttons: half-top and half-bottom, or half-left and half-right. The four directions of a round navigation ring are ring-up, ring-down, ring-left, ring-right, each with the x, y, w, h of the WHOLE ring; OK in the middle is a button of its own.
- color is the button's surface, ink its print.
- If no remote is visible or the photo can't be read: {"found":false,"problem":"what to do for a better photo"}.`;

const num = (v, lo, hi, d) => { v = parseFloat(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
const hex = (v, d) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : d;

function cleanRemote(j) {
  if (j.found === false) throw Object.assign(new Error(j.problem || 'No remote found in the photo.'), {final: true});
  if (!Array.isArray(j.buttons) || !j.buttons.length) throw new Error('The answer has no buttons.');
  const seen = new Set();
  const buttons = j.buttons.map((b, i) => {
    let id = String(b.id || 'button_' + (i + 1)), k = 2;
    while (seen.has(id)) id = (b.id || 'button') + '_' + k++;
    seen.add(id);
    return {id, label: String(b.label || b.text || id), does: String(b.does || ''), text: String(b.text || ''), icon: ICONS[b.icon] ? b.icon : '',
      x: num(b.x, 0, 1, .5), y: num(b.y, 0, 1, .5), w: num(b.w, .02, 1, .15), h: num(b.h, .005, 1, .04),
      shape: SHAPES.includes(b.shape) ? b.shape : 'rect', color: hex(b.color, '#444444'), ink: hex(b.ink, '')};
  });
  // The ring's parts share one box, whether the answer gave the whole ring's or each part's own.
  const ring = buttons.filter(b => b.shape.startsWith('ring'));
  if (ring.length) {
    const lo = (p, s) => Math.min(...ring.map(b => b[p] - b[s] / 2)), hi = (p, s) => Math.max(...ring.map(b => b[p] + b[s] / 2));
    const x0 = lo('x', 'w'), x1 = hi('x', 'w'), y0 = lo('y', 'h'), y1 = hi('y', 'h');
    ring.forEach(b => Object.assign(b, {x: (x0 + x1) / 2, w: x1 - x0, y: (y0 + y1) / 2, h: y1 - y0}));
  }
  return {name: String(j.name || 'My remote'), aspect: num(j.aspect, .3, 9, 3.5),
    body: {color: hex(j.body?.color, '#222222'), radius: num(j.body?.radius, 0, .5, .12)},
    decor: (Array.isArray(j.decor) ? j.decor : []).map(d => ({type: ['rect', 'circle'].includes(d.type) ? d.type : 'text', text: String(d.text || ''),
      x: num(d.x, 0, 1, .5), y: num(d.y, 0, 1, .5), w: num(d.w, 0, 1, .1), h: num(d.h, 0, 1, .02), size: num(d.size, .01, .3, .06), color: hex(d.color, '#999999')})),
    buttons};
}

function light(c) {
  if (c.length === 4) c = '#' + [...c.slice(1)].map(x => x + x).join('');
  const [r, g, b] = [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16));
  return (r * 299 + g * 587 + b * 114) / 255000;
}

function box(x, y, w, h, tl, tr, br, bl) {
  return `M${x + tl} ${y}H${x + w - tr}a${tr} ${tr} 0 0 1 ${tr} ${tr}V${y + h - br}a${br} ${br} 0 0 1 ${-br} ${br}H${x + bl}a${bl} ${bl} 0 0 1 ${-bl} ${-bl}V${y + tl}a${tl} ${tl} 0 0 1 ${tl} ${-tl}z`;
}
// A button's outline as a path, and where its print goes.
function outline(b, A) {
  const w = b.w * 1000, h = b.h * 1000 * A, cx = b.x * 1000, cy = b.y * 1000 * A, x = cx - w / 2, y = cy - h / 2, r = Math.min(w, h) / 2;
  const [kind, side] = b.shape.split('-');
  const oval = (rx, ry) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
  if (kind === 'ring') {
    const mid = {right: 0, down: 90, left: 180, up: 270}[side], k = .5;
    const p = (deg, f) => { const t = deg * Math.PI / 180; return (cx + Math.cos(t) * w / 2 * f).toFixed(1) + ' ' + (cy + Math.sin(t) * h / 2 * f).toFixed(1); };
    const t = mid * Math.PI / 180;
    return {d: `M${p(mid - 44, 1)}A${w / 2} ${h / 2} 0 0 1 ${p(mid + 44, 1)}L${p(mid + 42, k)}A${w / 2 * k} ${h / 2 * k} 0 0 0 ${p(mid - 42, k)}z`,
      cx: cx + Math.cos(t) * w * .385, cy: cy + Math.sin(t) * h * .385, w: w * .24, h: h * .24};
  }
  const at = {cx, cy, w, h};
  if (kind === 'circle') return {d: oval((w + h) / 4, (w + h) / 4), ...at};
  if (kind === 'oval') return {d: oval(w / 2, h / 2), ...at};
  if (kind === 'half') {
    const q = Math.min(w, h, Math.max(w, h) / 2) * .85, s = 6, on = a => a.includes(side) ? Math.min(q, w / 2, h) : s;
    return {d: box(x, y, w, h, on('top left'), on('top right'), on('bottom right'), on('bottom left')), ...at};
  }
  const q = kind === 'pill' ? r : r * .35;
  return {d: box(x, y, w, h, q, q, q, q), ...at};
}

let svgCount = 0;
function drawRemote(r) {
  const A = r.aspect, H = 1000 * A, R = r.body.radius * 1000, g = 'body' + ++svgCount, dark = light(r.body.color) < .5;
  const print = (text, icon, o, ink) => {
    if (icon) { const s = Math.min(o.w, o.h) * .62 / 24; return `<path d="${ICONS[icon]}" transform="translate(${o.cx - 12 * s} ${o.cy - 12 * s}) scale(${s})" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`; }
    if (!text) return '';
    const size = Math.min(o.h * .58, o.w * .8 / (text.length * .68));
    return `<text x="${o.cx}" y="${o.cy}" dy=".36em" font-size="${size}" font-weight="600" text-anchor="middle" fill="${ink}">${esc(text)}</text>`;
  };
  const decor = r.decor.map(d => {
    const x = d.x * 1000, y = d.y * H, w = d.w * 1000, h = d.h * H;
    if (d.type === 'text') return `<text x="${x}" y="${y}" dy=".36em" font-size="${d.size * 1350}" font-weight="600" text-anchor="middle" fill="${d.color}">${esc(d.text)}</text>`;
    if (d.type === 'circle') return `<ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${h / 2}" fill="${d.color}"/>`;
    return `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${Math.min(w, h) * .12}" fill="${d.color}"/>`;
  }).join('');
  // The ring first, so that OK sits on it.
  const buttons = [...r.buttons].sort((a, b) => b.shape.startsWith('ring') - a.shape.startsWith('ring')).map(b => {
    const o = outline(b, A), ink = b.ink && Math.abs(light(b.ink) - light(b.color)) > .3 ? b.ink : (light(b.color) < .55 ? '#ffffff' : '#222222');
    return `<g class="b" data-id="${esc(b.id)}"><title>${esc(b.label)}</title><g class="halo"><path class="soft" d="${o.d}"/><path class="hard" d="${o.d}"/></g>` +
      `<g class="cap"><path d="${o.d}" transform="translate(0 9)" fill="#000" opacity=".35"/><path d="${o.d}" fill="${b.color}" stroke="${dark ? '#ffffff' : '#000000'}" stroke-opacity=".22" stroke-width="5"/>${print(b.text, b.icon, o, ink)}</g></g>`;
  }).join('');
  return `<svg viewBox="-40 -30 1080 ${H + 80}" role="img" aria-label="${esc(r.name)}" font-family="system-ui,sans-serif">
    <defs><linearGradient id="${g}"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".12" stop-color="#fff" stop-opacity="0"/><stop offset=".88" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>
    <rect x="6" y="24" width="1000" height="${H}" rx="${R}" fill="#000" opacity=".3"/>
    <rect width="1000" height="${H}" rx="${R}" fill="${r.body.color}"/><rect width="1000" height="${H}" rx="${R}" fill="url(#${g})"/>${decor}${buttons}</svg>`;
}
