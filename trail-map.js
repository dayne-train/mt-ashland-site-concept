/* Trail maps: the 3D mountain and the list beside it. The map itself is map3d/ (copied from the app).
   On a large screen it loads in place. On a phone the page shows a still picture, and the real thing
   opens full screen when someone asks for it, so it never gets in the way of scrolling. */
const box = document.getElementById('map3d');
const frame = box.querySelector('iframe'), card = box.querySelector('.k-map-card'), side = document.getElementById('map-side');
const inPage = matchMedia('(min-width: 761px) and (pointer: fine)');
const can3d = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
const rows = [...side.querySelectorAll('[data-pick]')];
const rowOf = name => rows.find(r => r.dataset.pick === name);
let ready = false, started = false, waiting = null, cameFrom = null, near = false;
const map = () => frame.contentWindow.mtMap;

/* A lift named in an alert that is showing now says so here too */
if (window.MtaAlerts) for (const row of rows.filter(r => r.dataset.kind)) {
  const word = window.MtaAlerts.applyToLifts([[row.dataset.pick, row.dataset.kind, row.dataset.word]])[0][2];
  if (word !== row.dataset.word) { row.dataset.word = word; const s = row.querySelector('.k-status'); s.textContent = word; s.className = 'k-status k-status--later'; }
}

function start() {
  if (started || !can3d) return;
  started = true;
  frame.src = frame.dataset.src;
}
const full = () => box.classList.contains('is-full');
function settle() {                             // draw only while someone can see it
  if (!ready) return;
  map().pause(!(full() || (inPage.matches && near)));
  map().zoomable(full());
}
function openFull(from) {
  cameFrom = from;
  box.classList.add('is-full');
  document.documentElement.classList.add('k-map-open');
  start(); settle();
  box.querySelector('.k-map-done').focus();
}
function closeFull() {
  if (!full()) return;
  box.classList.remove('is-full');
  document.documentElement.classList.remove('k-map-open');
  settle();
  cameFrom?.focus({ preventScroll: true });
}
function choose(name, from) {
  if (!inPage.matches && !full()) openFull(from);
  if (ready) map().openName(name); else { waiting = name; start(); }
}

function show(item) {
  rows.forEach(r => r.setAttribute('aria-pressed', String(!!item && r.dataset.pick === item.name)));
  card.hidden = !item;
  if (!item) return;
  const row = rowOf(item.name), facts = item.facts.split(' · ');
  const sym = row?.querySelector('.k-sym');
  card.querySelector('h3').replaceChildren(...(sym ? [sym.cloneNode(true)] : []), item.name);
  card.querySelector('.k-map-word').textContent = row ? row.dataset.word : item.statusWord;
  card.querySelector('.k-note').textContent = item.pod ? `Reached from ${item.pod.replace('&', 'and')}. ${facts.slice(0, 3).join(', ')}.` : `${item.kind}. ${facts.join(', ')}.`;
  if (!row || !inPage.matches) return;
  const group = row.closest('details');
  if (group) group.open = true;
  const r = row.getBoundingClientRect(), s = side.getBoundingClientRect();
  if (r.top < s.top || r.bottom > s.bottom) side.scrollTo({ top: side.scrollTop + r.top - s.top - s.height / 2, behavior: 'smooth' });
}

addEventListener('message', e => {
  if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
  if (e.data.type === 'ready') {
    ready = true;
    box.classList.add('is-ready');
    settle();
    if (waiting) map().openName(waiting);
    waiting = null;
  } else if (e.data.type === 'pick') show(e.data.item);
  else if (e.data.type === 'escape') closeFull();
});
addEventListener('keydown', e => { if (e.key === 'Escape') closeFull(); });
box.querySelector('.k-map-open-btn').addEventListener('click', e => openFull(e.currentTarget));
box.querySelector('.k-map-done').addEventListener('click', closeFull);
card.querySelector('button').addEventListener('click', () => map().whole());
box.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => { if (ready) map().zoom(Number(b.dataset.zoom)); }));
inPage.addEventListener('change', () => { closeFull(); if (inPage.matches && near) start(); settle(); });

if (can3d) {
  rows.forEach(r => r.addEventListener('click', () => choose(r.dataset.pick, r)));
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near && inPage.matches) start(); settle(); }, { rootMargin: '200px' }).observe(box);
} else {                                        // no 3D here: the still picture and the lists stand on their own
  box.classList.add('no-3d');
  rows.forEach(r => { r.disabled = true; });
}
