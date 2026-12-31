/* Mt. Ashland report kit, behavior.
   Shared data and the few behaviors the minimal versions use: run lists and
   counts worked out from one set of data, open-all buttons, and the small-screen menu. */
(() => {
  const sign = { gc: 'Easiest', bs: 'More difficult', bd: 'Most difficult', dd: 'Experts only' };

  /* A lift named in an alert that's showing now says so instead of its status (site-alerts.js loads first) */
  const held = window.MtaAlerts || { applyToLifts: x => x, applyToPods: x => x };

  /* Runs and difficulty from the Mt. Ashland trail report (the icons, not their alt text).
     A third value of 1 marks a closure in the sample report. */
  const pods = held.applyToPods([{"name": "Sonnet and Lithia", "lifts": [["Sonnet", "Open"], ["Lithia", "Open"]], "runs": [["Sonnet", "gc"], ["Blossom", "gc"], ["Bumblebee", "bs", 1], ["Lupine", "bs"], ["Poma", "bs"]]}, {"name": "Comer and Windsor", "lifts": [["Comer", "Open"], ["Windsor", "Open"]], "runs": [["Aisle One", "bs"], ["Doug's Way", "bs"], ["Upper Juliet", "bd"], ["Lower Juliet", "bs"], ["Mercutio", "bd"], ["Upper Romeo", "bs"], ["Lower Romeo", "bs"], ["Dan's Slot", "bs"], ["Titus", "bd"], ["Windsor Chairline", "bd"], ["Upper Bottom", "bd"], ["Lower Bottom", "bs"], ["Betwixt", "bs"], ["Avon", "bs"], ["Lower Tempest", "bs"], ["Brutus", "bd", 1], ["Lower Winter", "bs"]]}, {"name": "Ariel", "lifts": [["Ariel", "Closed"]], "runs": [["Ado", "bd", 1], ["Ariel Chairline", "bd", 1], ["Balcony", "bd", 1], ["Birnam Wood", "bd", 1], ["Pistol", "bd"], ["Coolwater", "bd", 1], ["Upper Winter", "bd", 1], ["Upper Tempest", "bd", 1], ["Upper Dream", "bs", 1], ["Lower Dream", "bs", 1], ["West Dream", "bs", 1], ["Caliban", "bs", 1], ["Rodgers Way", "bs", 1], ["Wong's", "bd", 1], ["Chute 1", "dd", 1], ["Chute 2", "dd", 1], ["Chute 3", "dd", 1], ["Chute 4", "dd", 1], ["Chute 5", "dd", 1], ["2nd Bowl", "bd", 1], ["Moraine Glade", "bd", 1]]}]);

  /* Lifts: name, kind, status (from data/report.json) */
  const lifts = held.applyToLifts([["First Act", "Learning carpet", "Open"], ["Sonnet", "Triple chair, easiest terrain", "Open"], ["Lithia", "Triple chair", "Open"], ["Comer", "Triple chair", "Open"], ["Windsor", "Double chair", "Open"], ["Ariel", "Double chair", "Closed"]]);

  const all = pods.flatMap(p => p.runs.map(([name, diff, closed]) => ({ name, diff, closed: !!closed, area: p.name })));
  const openOf = rs => rs.filter(r => !r.closed).length;
  const join = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
  const later = s => s === 'Closed' ? 'is closed' : /^Opens /.test(s) ? s.replace(/^Opens /, 'opens at ') : `is ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
  const sym = (d, label) => label
    ? `<span class="k-sym k-sym-${d}" role="img" aria-label="${sign[d]}"></span>`
    : `<span class="k-sym k-sym-${d}" aria-hidden="true"></span>`;

  /* "Chute 1" through "Chute 5" reads as "Chutes 1 to 5" */
  const compact = names => {
    const out = [];
    names.forEach(n => {
      const m = n.match(/^(.*) (\d+)$/);
      const last = out[out.length - 1];
      if (m && last && last.prefix === m[1] && last.to === Number(m[2]) - 1) { last.to = Number(m[2]); return; }
      out.push(m ? { name: n, prefix: m[1], from: Number(m[2]), to: Number(m[2]) } : { name: n });
    });
    return out.map(g => (g.prefix && g.to > g.from) ? `${g.prefix}s ${g.from} to ${g.to}` : g.name);
  };

  /* Only a lift that isn't running gets a line */
  const liftLine = ls => ls.filter(([, s]) => s !== 'Open').map(([n, s]) => `${n} ${later(s)}.`).join(' ');

  /* Open runs are just names; only a closed run says so */
  const runList = (rs, withSym) => {
    const ordered = [...rs.filter(r => !r.closed), ...rs.filter(r => r.closed)];
    return `<ul class="k-runs${withSym ? '' : ' k-runs--plain'}">${ordered.map(r =>
      `<li${r.closed ? ' class="is-closed"' : ''}>${withSym ? sym(r.diff, true) : ''}<span>${r.name}</span>${r.closed ? '<span class="k-runs-state">Closed</span>' : ''}</li>`).join('')}</ul>`;
  };

  const acc = (title, value, body) =>
    `<details class="k-acc"><summary><span class="k-acc-title">${title}</span><span class="k-acc-value">${value}</span></summary><div class="k-acc-body">${body}</div></details>`;

  const render = {
    runs(el) {
      const groups = el.dataset.by === 'difficulty'
        ? Object.keys(sign).map(d => ({ title: `${sym(d)}${sign[d]}`, runs: all.filter(r => r.diff === d), lead: '', withSym: false }))
        : pods.map(p => ({ title: p.name, runs: all.filter(r => r.area === p.name), lead: liftLine(p.lifts), withSym: true }));
      el.innerHTML = groups.map(g => acc(g.title, `${openOf(g.runs)} of ${g.runs.length} open`,
        `${g.lead ? `<p class="k-muted">${g.lead}</p>` : ''}${runList(g.runs, g.withSym)}`)).join('');
    },
    'runs-open': el => { el.textContent = `${openOf(all)} of ${all.length}`; },
    'runs-closed-count': el => { const n = all.filter(r => r.closed).length; el.textContent = n ? `${n} closed` : 'None closed'; },
    'runs-closed': el => { el.textContent = join(compact(all.filter(r => r.closed).map(r => r.name))); },
    'lifts-open': el => { el.textContent = `${lifts.filter(l => l[2] === 'Open').length} of ${lifts.length}`; },
    'lifts-open-n': el => { el.textContent = lifts.filter(l => l[2] === 'Open').length; },
    'lifts-later': el => { el.textContent = join(lifts.filter(l => l[2] !== 'Open').map(l => `${l[0]} ${later(l[2])}`)); },
    /* One line that explains the count */
    'lifts-say': el => {
      const off = lifts.filter(l => l[2] !== 'Open');
      el.textContent = !off.length ? 'All lifts are open.' : off.length === lifts.length && !off.some(l => /^Opens /.test(l[2])) ? 'No lifts are running today.'
        : `${join(off.map(l => `${l[0]} ${later(l[2])}`))}.`;
    },
    'runs-say': el => {
      const off = all.filter(r => r.closed);
      const names = compact(off.map(r => r.name));
      el.textContent = !off.length ? 'All runs are open.' : off.length === all.length ? 'No runs are open today.'
        : names.length > 6 ? `${off.length} runs are closed. See the list below.`
        : `${join(names)} ${off.length === 1 ? 'is' : 'are'} closed.`;
    },
    'lifts-dots': el => {
      el.innerHTML = lifts.map(([n, , s]) =>
        `<li><span class="k-status${s === 'Open' ? '' : /^Closed/.test(s) ? ' k-status--closed' : ' k-status--later'}">${n}<span class="k-hidden">, ${s}</span></span></li>`).join('');
    },
    /* The lifts on one line: a name when it's running, the reason when it isn't */
    'lifts-line': el => {
      const up = lifts.filter(l => l[2] === 'Open').map(l => l[0]);
      const off = lifts.filter(l => l[2] !== 'Open');
      if (!up.length && !off.some(l => /^Opens /.test(l[2]))) { el.textContent = 'No lifts are open today.'; return; }
      el.innerHTML = (up.length ? `<span><span class="k-strong">Lifts open:</span> ${up.join(', ')}</span>` : '')
        + off.map(([n, , s]) => `<span><span class="k-strong">${n}</span> ${later(s)}</span>`).join('');
    },
    /* The chairlift table on Headline and Panel, worded like the one on mtashland.com */
    'lift-board': el => {
      el.innerHTML = lifts.map(([n, kind, s]) =>
        `<div><dt>${n} ${kind.split(',')[0].toLowerCase()}</dt><dd><span class="k-status${s === 'Open' || /^Closed/.test(s) ? '' : ' k-status--later'}">${s}</span></dd></div>`).join('');
    },
    'diff-marks': el => {
      el.innerHTML = Object.keys(sign).map(d => {
        const rs = all.filter(r => r.diff === d);
        return `<li>${sym(d)}<span>${sign[d]}</span><span>${openOf(rs)} of ${rs.length}</span></li>`;
      }).join('');
    },
    'runs-areas': el => {
      el.innerHTML = pods.map(p => {
        const rs = all.filter(r => r.area === p.name);
        return `<div><h3 class="k-strong">${p.name}, ${openOf(rs)} of ${rs.length} open</h3>${runList(rs, true)}</div>`;
      }).join('');
    },
    diffs(el) {
      el.innerHTML = Object.keys(sign).map(d => {
        const rs = all.filter(r => r.diff === d);
        return `<li>${sym(d)}<span>${sign[d]}</span><span>${openOf(rs)} of ${rs.length} open</span></li>`;
      }).join('');
    },
    lifts(el) {
      el.innerHTML = lifts.map(([n, kind, s]) =>
        `<div><dt><span class="k-strong">${n}</span> ${kind}</dt><dd><span class="k-status${s === 'Open' ? '' : /^Closed/.test(s) ? ' k-status--closed' : ' k-status--later'}">${s}</span></dd></div>`).join('');
    },
  };
  /* "Updated today at 7:00 AM": the page is built once, so the day is worked out here */
  render.when = el => {
    const d = new Date(el.getAttribute('datetime'));
    if (isNaN(d)) return;
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const ago = Math.round((day(new Date()) - day(d)) / 864e5);
    const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    if (ago === 0) el.textContent = `today at ${t}`;
    else if (ago === 1) el.textContent = `yesterday at ${t}`;
  };
  document.querySelectorAll('[data-kit]').forEach(el => { if (render[el.dataset.kit]) render[el.dataset.kit](el); });

  /* Icons are a font. Until it arrives (or if it can't), leave their space empty rather than show their names. */
  if (document.querySelector('.k-icon') && document.fonts) {
    document.fonts.load('40px "Material Symbols Outlined"', 'cloud').then(f => { if (f.length) document.documentElement.classList.add('k-icons'); }, () => {});
  }

  /* Open all / Close all for a group of accordions */
  document.querySelectorAll('[data-kit-toggle]').forEach(btn => {
    const box = document.getElementById(btn.dataset.kitToggle);
    if (!box) return;
    const items = () => [...box.querySelectorAll('details')];
    const sync = () => {
      const allOpen = items().length > 0 && items().every(d => d.open);
      btn.textContent = allOpen ? 'Close all' : 'Open all';
    };
    btn.addEventListener('click', () => {
      const open = !items().every(d => d.open);
      items().forEach(d => { d.open = open; });
      sync();
    });
    box.addEventListener('toggle', sync, true);
    sync();
  });

  /* Slides, forecast hours, days and advisories leave the page once they are over */
  document.querySelectorAll('[data-until]').forEach(el => { if (Date.parse(el.dataset.until) <= Date.now()) el.remove(); });
  document.querySelectorAll('[data-wx-empty]').forEach(el => { el.hidden = !!document.querySelector('#days [data-until]'); });

  /* Photo slides on the home page. They change on their own until someone uses them or presses Pause, wait while
     the pointer or the keyboard is on them, and never move by themselves for people who ask for less motion. */
  document.querySelectorAll('[data-kit-show]').forEach(box => {
    const slides = [...box.querySelectorAll('.k-show-slide')];
    if (slides.length < 2) return;
    const nav = box.querySelector('.k-show-nav'), count = box.querySelector('.k-show-count'), play = box.querySelector('[data-play]');
    const EVERY = 8000;
    const bars = slides.map(() => box.querySelector('.k-show-bars').appendChild(document.createElement('span')).appendChild(document.createElement('i')));
    let now = 0, turn = null, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const held = new Set();
    const photo = i => {
      const img = slides[i % slides.length].querySelector('img');
      if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
      return img;
    };
    const show = i => {
      now = (i + slides.length) % slides.length;
      photo(now);
      slides.forEach((s, k) => { s.classList.toggle('is-on', k === now); s.inert = k !== now; });
      count.textContent = `Slide ${now + 1} of ${slides.length}`;
      if (turn) { turn.onfinish = null; turn.cancel(); turn = null; }
      bars.forEach((b, k) => b.parentNode.classList.toggle('is-full', k <= now));
    };
    /* The bar is the clock: the next slide comes when this one's bar is full, and holding the slide holds the bar */
    const next = () => {
      if (!playing || held.size || !photo(now + 1).complete) { setTimeout(() => { if (turn && turn.playState === 'finished') next(); }, 300); return; }
      show(now + 1);
      wait();
    };
    const wait = () => {
      if (!playing || held.size || document.hidden) { if (turn && turn.playState === 'running') turn.pause(); return; }
      if (!turn) {
        photo(now + 1);
        bars[now].parentNode.classList.remove('is-full');
        turn = bars[now].animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: EVERY, fill: 'forwards' });
        turn.onfinish = next;
      } else if (turn.playState === 'paused') turn.play();
    };
    const run = on => {
      playing = on;
      play.classList.toggle('is-paused', !on);
      play.setAttribute('aria-label', on ? 'Pause slides' : 'Play slides');
      count.setAttribute('aria-live', on ? 'off' : 'polite');
      wait();
    };
    const hold = (why, on) => { held[on ? 'add' : 'delete'](why); wait(); };
    const step = n => { run(false); show(now + n); };
    nav.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => step(Number(b.dataset.step))));
    play.addEventListener('click', () => { held.clear(); run(!playing); });
    box.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hold('pointer', true); });
    box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hold('pointer', false); });
    box.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) hold('focus', true); });
    box.addEventListener('focusout', () => hold('focus', false));
    let from = null;
    box.addEventListener('touchstart', e => { from = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
    box.addEventListener('touchend', e => {
      if (!from) return;
      const dx = e.changedTouches[0].clientX - from.clientX, dy = e.changedTouches[0].clientY - from.clientY;
      from = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener('visibilitychange', () => wait());
    slides.forEach((s, i) => s.setAttribute('aria-label', `${i + 1} of ${slides.length}`));
    nav.hidden = false;
    show(0);
    const go = () => run(playing);
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
  });

  /* Webcams: the latest still, and the live player when someone asks for it */
  /* hls.js plays live camera feeds in any browser. It's only fetched when someone presses Watch live. */
  let hlsLoad;
  const player = () => hlsLoad || (hlsLoad = new Promise(done => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.13/dist/hls.light.min.js';
    s.integrity = 'sha384-6zVopFZ6MnadnshQ07Vs8phFH+j+4/Ug+8qEZUIrwOiEv3+rW6ndNweevq1hUH93';
    s.crossOrigin = 'anonymous';
    s.onload = () => done(window.Hls && window.Hls.isSupported() ? window.Hls : null);
    s.onerror = () => { hlsLoad = null; done(null); };
    document.head.append(s);
  }));
  document.querySelectorAll('[data-cam]').forEach(fig => {
    const view = fig.querySelector('.k-cam-view');
    const img = view.querySelector('img');
    const btn = fig.querySelector('button');
    const name = fig.querySelector('figcaption').firstChild.textContent;
    const note = view.querySelector('p');
    let wait;
    const done = () => { clearTimeout(wait); img.hidden = false; note.hidden = true; };
    const off = () => { clearTimeout(wait); img.hidden = true; note.hidden = false; note.textContent = 'No picture from this camera right now. Try Watch live.'; };
    if (img.complete && img.naturalWidth) done();
    else if (img.complete) off();
    else new IntersectionObserver((seen, io) => {        // the picture is only asked for when it's near
      if (seen.some(x => x.isIntersecting) && !note.hidden && !img.hidden) { io.disconnect(); wait = setTimeout(off, 12000); }   // the camera service can hang; a late picture still shows
    }).observe(view);
    img.addEventListener('load', done);
    img.addEventListener('error', off);
    /* Watch live plays the camera's own feed, so it starts on the first press. Brownrice's player needs a second one
       on most cameras, so it's only the fallback, for a feed that won't play. It goes back to the still after
       10 minutes, like their player. */
    const cam = fig.dataset.cam;
    const feed = `https://streamer9.brownrice.com/${cam}/${cam}.stream/main_playlist.m3u8`;
    let live = null, hls = null, late, end;
    const drop = () => {
      clearTimeout(late); clearTimeout(end);
      if (hls) { hls.destroy(); hls = null; }
      if (live && live.tagName === 'VIDEO') { live.pause(); live.removeAttribute('src'); live.load(); }
      if (live) live.remove();
      live = null;
    };
    const stop = () => { drop(); btn.textContent = 'Watch live'; };
    const put = el => { drop(); live = el; view.append(el); btn.textContent = 'Stop'; };
    const theirs = () => {
      const f = document.createElement('iframe');
      f.allow = 'autoplay; fullscreen';
      f.title = `${name}, live`;
      f.src = `https://player.brownrice.com/embed/${cam}`;
      put(f);
    };
    btn.addEventListener('click', async () => {
      if (live) { stop(); return; }
      const v = document.createElement('video');
      v.muted = v.playsInline = v.controls = true;
      if (!img.hidden) v.poster = img.src;
      v.setAttribute('aria-label', `${name}, live`);
      put(v);
      const fail = () => { if (live === v) theirs(); };
      const Hls = await player();
      if (live !== v) return;                               // stopped while the player was loading
      let tries = 0;
      const again = () => {                                 // a camera that drops out breaks or ends its feed, so try it again
        clearTimeout(late);
        if (tries++ < 4) late = setTimeout(start, 1500); else fail();
      };
      v.addEventListener('ended', again);
      const start = () => {
        if (live !== v) return;
        clearTimeout(late);
        late = setTimeout(() => { if (!v.readyState) fail(); }, 15000);      // nothing at all yet; a slow feed is left to load
        if (hls) hls.destroy();
        hls = new Hls({ liveDurationInfinity: true });
        hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) again(); });
        hls.loadSource(feed);
        hls.attachMedia(v);
        v.play().catch(() => {});
      };
      end = setTimeout(stop, 600000);
      if (Hls) start();
      else if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.addEventListener('error', fail);
        v.src = feed;
        v.play().catch(() => {});
      } else fail();
    });
  });
  document.querySelectorAll('[data-road-cam]').forEach(img => {
    const off = () => { img.replaceWith(Object.assign(document.createElement('p'), { textContent: 'No picture from this camera right now.' })); };
    if (img.complete && !img.naturalWidth) off(); else img.addEventListener('error', off);
  });

  /* Buttons that lead to the ticket store or a form on the real site say so */
  let toastWait;
  const toast = text => {
    let t = document.querySelector('.k-toast');
    if (!t) { t = document.createElement('p'); t.className = 'k-toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastWait);
    toastWait = setTimeout(() => { t.hidden = true; }, 4500);
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-store]');
    if (b) { e.preventDefault(); toast(b.dataset.store || 'On the real site, this opens the ticket store.'); }
  });
  document.querySelectorAll('form[data-kit-form]').forEach(f => f.addEventListener('submit', e => { e.preventDefault(); toast(f.dataset.kitForm); }));

  /* Ticket picker: a calendar of prices, and everything about the day you pick. The builder writes the days
     from the staff calendar, the rates, the events and the forecast. */
  document.querySelectorAll('[data-kit-tickets]').forEach(box => {
    const { days, tickets } = JSON.parse(box.querySelector('script').textContent);
    const f = box.querySelector('form');
    const el = n => f.elements[n];
    const out = n => box.querySelector(`[data-out="${n}"]`);
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const at = s => new Date(`${s}T12:00`);
    const say = (s, o = { weekday: 'long', month: 'long', day: 'numeric' }) => at(s).toLocaleDateString('en-US', o);
    const money = n => `$${n.toFixed(2).replace(/\.00$/, '')}`;
    const ahead = Object.keys(days).filter(k => k >= today && days[k].open);
    let day = ahead.find(k => k > today) || ahead[0];
    if (!day) {
      box.querySelector('.k-days').remove();
      out('day').textContent = 'Closed for the season';
      f.hidden = true;
      return;
    }
    const months = [...new Set(ahead.map(k => k.slice(0, 7)))];
    let month = day.slice(0, 7);
    const ticket = () => tickets[el('ticket').value];
    const fits = k => days[k].open && (!ticket().night || days[k].late);
    const cell = k => {
      const x = days[k], ok = k >= today && fits(k), price = `$${(x.high ? ticket().high : ticket().low)[0]}`;
      const words = k < today ? 'passed' : !x.open ? 'closed' : !ok ? 'no twilight' : price + (x.late ? ', open until 9 PM' : '');
      return `<button type="button" data-day="${k}"${ok ? '' : ' class="is-off"'} aria-pressed="${k === day}"${k < today ? ' disabled' : ''} aria-label="${say(k)}, ${words}"><b>${Number(k.slice(8))}</b>${ok ? `<span>${price}</span>${x.late ? '<i>9 PM</i>' : ''}` : ''}</button>`;
    };
    const update = () => {
      const t = ticket(), x = days[day], ok = fits(day);
      out('month').textContent = say(`${month}-01`, { month: 'long', year: 'numeric' });
      box.querySelector('[data-go="-1"]').disabled = month === months[0];
      box.querySelector('[data-go="1"]').disabled = month === months[months.length - 1];
      out('grid').innerHTML = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(n => `<span class="k-note" aria-hidden="true">${n}</span>`).join('')
        + '<span></span>'.repeat(at(`${month}-01`).getDay()) + Object.keys(days).filter(k => k.startsWith(month)).map(cell).join('');
      out('key').textContent = `Prices are for ${t.name}, ages 13 to 69. 9 PM means the lifts run late. ${t.night ? 'Gray days have no twilight.' : 'Gray days are closed.'}`;
      out('day').textContent = say(day);
      const rows = [['Hours', x.open ? x.hours : 'Closed']];
      if (x.wx) rows.push(['Forecast', x.wx]);
      if (x.open && x.events) rows.push(['Events', x.events.map(([name, time, href]) => `<p><a class="k-link" href="${href}">${name}</a>${time ? `<br>${time}` : ''}</p>`).join('')]);
      out('info').innerHTML = rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
      /* A day this ticket can't be used on offers the next one that works. It never swaps the ticket or the day for you. */
      const next = ok ? '' : ahead.find(k => k > day && fits(k)) || '';
      out('next').hidden = !next;
      out('next').dataset.day = next;
      out('next').textContent = next ? `Next ${t.night ? 'late night' : 'open day'}: ${say(next)}` : '';
      f.hidden = !x.open;
      const rate = x.high ? t.high : t.low;
      const full = rate[0] * el('adults').value + rate[1] * el('youth').value;
      const early = day > today;
      out('total').hidden = !(ok && full);
      out('total').textContent = money(early ? full * 0.9 : full);
      out('note').textContent = !ok ? `${t.name} tickets are for the nights the lifts run late.` : !full ? 'Add at least one person.'
        : early ? `You save ${money(full * 0.1)} by buying ahead.` : 'The 10% discount needs at least one day ahead.';
      out('buy').hidden = !ok;
      out('buy').disabled = !full;
    };
    const go = k => { day = k; month = k.slice(0, 7); update(); };
    out('grid').addEventListener('click', e => {
      const b = e.target.closest('[data-day]');
      if (b) { go(b.dataset.day); out('grid').querySelector(`[data-day="${day}"]`).focus(); }
    });
    out('next').addEventListener('click', () => { go(out('next').dataset.day); out('grid').querySelector(`[data-day="${day}"]`).focus({ preventScroll: true }); });
    box.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { month = months[months.indexOf(month) + Number(b.dataset.go)]; update(); }));
    f.addEventListener('input', update);
    f.addEventListener('submit', e => e.preventDefault());
    update();
  });

  /* Email sign-up (concept only: nothing is sent) */
  document.querySelectorAll('form[data-kit-signup]').forEach(f => f.addEventListener('submit', e => {
    e.preventDefault();
    const done = document.createElement('p');
    done.className = 'k-strong';
    done.setAttribute('role', 'status');
    done.textContent = 'Signed up. On the real site, this goes to the newsletter list.';
    f.replaceWith(done);
  }));

  /* Menu (small screens) */
  const menu = document.getElementById('menu');
  const menuBtn = document.querySelector('.k-menu-btn');
  /* Menus (large screens): open on hover or click, close on Escape or when you leave */
  const groups = [...document.querySelectorAll('.k-nav-group')];
  const setNav = (g, on) => { g.querySelector('button').setAttribute('aria-expanded', on); g.querySelector('.k-nav-panel').hidden = !on; if (!on) delete g.dataset.held; };
  const only = g => groups.forEach(x => setNav(x, x === g));
  groups.forEach(g => {
    let wait;
    g.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse') return; clearTimeout(wait); if (g.querySelector('.k-nav-panel').hidden) only(g); });
    g.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') wait = setTimeout(() => setNav(g, false), 180); });
    g.querySelector('button').addEventListener('click', () => { if (g.dataset.held) { setNav(g, false); return; } only(g); g.dataset.held = '1'; });
    g.addEventListener('focusout', e => { if (e.relatedTarget && !g.contains(e.relatedTarget)) setNav(g, false); });
  });
  document.addEventListener('click', e => { if (!e.target.closest('.k-nav-group')) only(null); });
  document.addEventListener('keydown', e => {
    const g = e.key === 'Escape' && groups.find(x => !x.querySelector('.k-nav-panel').hidden);
    if (g) { const back = g.contains(document.activeElement); setNav(g, false); if (back) g.querySelector('button').focus(); }
  });
  /* The page you're on starts in view in the row of links under the title */
  document.querySelectorAll('.k-subnav .k-tabs').forEach(row => {
    const on = row.querySelector('[aria-current]');
    if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 16;
  });

  if (menu && menuBtn) {
    const closeBtn = menu.querySelector('.k-menu-close');
    const shut = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); document.body.style.overflow = ''; };
    menuBtn.addEventListener('click', () => { menu.hidden = false; menuBtn.setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden'; closeBtn.focus(); });
    closeBtn.addEventListener('click', () => { shut(); menuBtn.focus(); });
    menu.querySelectorAll('a').forEach(a => a.addEventListener('click', shut));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { shut(); menuBtn.focus(); } });
  }
})();
