/* Today for the 3D map, from the report staff publish (../conditions.json). The app has its own version of
   this file (app/sample.js); both give map.js the same names. With ?plain every lift and run is drawn the
   same, for the still picture, which must not claim anything about today. */
const plain = new URLSearchParams(location.search).has('plain');
const day = plain ? null : await fetch('../conditions.json', { cache: 'no-cache' }).then(r => r.json());

const pad = n => String(n).padStart(2, '0');
const d = new Date(), now = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
for (const a of day?.alerts ?? []) {
  if (!a.liftWords || a.startsAt > now || (a.endsAt && a.endsAt <= now)) continue;
  for (const id of a.lifts) if (day.lifts[id]) day.lifts[id].state = a.kind === 'wind' ? 'hold' : 'closed';
}

export const DAY = {};
export const LIFT_WORDS = { open: 'Open', hold: 'On wind hold', closed: 'Closed' };
export const LEVEL_WORDS = { green: 'Easiest', blue: 'More difficult', black: 'Most difficult', double: 'Experts only' };
export const liftState = id => { const s = day?.lifts[id]?.state ?? 'open'; return s === 'expected' ? 'open' : s; };
export const runState = run => { const r = day?.runs[run.name]; return { open: r ? r.open : plain, groomed: !!r?.groomed, waitingOn: null }; };
export const feet = n => Math.round(n).toLocaleString('en-US') + ' ft';
export function sign(level) {
  const c = { green: '#1f9d55', blue: '#1d5fc4', black: '#0b0f1f', double: '#0b0f1f' }[level];
  if (!c) return '';
  if (level === 'green') return `<svg class="sign" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" fill="${c}"/></svg>`;
  if (level === 'blue') return `<svg class="sign" viewBox="0 0 14 14" aria-hidden="true"><rect x="1.5" y="1.5" width="11" height="11" fill="${c}"/></svg>`;
  const mark = x => `<path d="M${x} 0.5 L${x + 6} 7 L${x} 13.5 L${x - 6} 7 Z" fill="${c}"/>`;
  return level === 'black' ? `<svg class="sign" viewBox="0 0 14 14" aria-hidden="true">${mark(7)}</svg>`
    : `<svg class="sign sign--wide" viewBox="0 0 26 14" aria-hidden="true">${mark(7)}${mark(19)}</svg>`;
}
