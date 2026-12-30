/* Mt. Ashland site alerts (concept).
   Wind holds, lift maintenance and the other alerts staff post on the Alerts page. Each one shows as a
   banner at the top of every page from its start time to its end time, and a lift it names shows the
   hold in the report's lift list. Pages are built ahead of time, so the times are checked here, in the
   visitor's browser, when the page opens. Critical alerts stay pinned above the site header while people
   scroll; notices scroll away. An alert too long for one line pins only its title row. Staff pages turn the banners off with data-site-alerts="off". */
(() => {
  const alerts = [{"id": "al-lithia-maint", "kind": "maintenance", "level": "critical", "title": "Lithia closed for maintenance", "body": "Lithia is closed for its scheduled inspection. Sonnet and Comer are running.", "lifts": ["Lithia"], "startsAt": "2027-01-06T08:00", "endsAt": "2027-01-06T13:00", "updatedAt": "2026-12-21T16:00"}, {"id": "al-ariel-wind", "kind": "wind", "level": "critical", "title": "Ariel is on wind hold", "body": "Gusts at the top terminal are over the limit. We will update this by 11 AM.", "lifts": ["Ariel"], "startsAt": "2026-12-22T08:10", "endsAt": "", "updatedAt": "2026-12-22T08:10"}, {"id": "al-road-chains", "kind": "road", "level": "critical", "title": "Chains required on the access road", "body": "Carry chains or traction tires. ODOT is plowing now.", "lifts": [], "startsAt": "2026-12-20T06:30", "endsAt": "2026-12-20T12:00", "updatedAt": "2026-12-20T12:00"}];
  /* What a lift's status says while an alert names it */
  const LIFT_WORDS = { wind: 'On wind hold', maintenance: 'Closed for maintenance', 'lift-closed': 'Closed', delay: 'Delayed' };
  const pad = n => String(n).padStart(2, '0');
  const stamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const live = (list, now = new Date()) => { const t = stamp(now); return list.filter(a => a.startsAt <= t && (!a.endsAt || a.endsAt > t)); };
  const clock = s => { const [h, m] = s.slice(11).split(':').map(Number); return `${h % 12 || 12}${m ? ':' + pad(m) : ''} ${h < 12 ? 'AM' : 'PM'}`; };
  const updated = s => {
    if (!s) return '';
    if (s.slice(0, 10) === stamp(new Date()).slice(0, 10)) return `Updated ${clock(s)}`;
    const [y, mo, d] = s.slice(0, 10).split('-').map(Number);
    return `Updated ${new Date(y, mo - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${clock(s)}`;
  };

  /* One banner. Staff tools use this too, to show how an alert will look before it's posted. */
  function banner(a, withLink = true) {
    addStyles();
    const el = document.createElement('div');
    el.className = 'site-alert' + (a.level === 'notice' ? ' site-alert--notice' : '');
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', a.level === 'notice' ? 'Notice' : 'Alert');
    el.innerHTML = `<div class="site-alert-top"><strong>${esc(a.title)}</strong>${withLink ? '<a href="report-headline.html">Mountain report</a>' : ''}</div>`
      + `<div class="site-alert-more">${a.body ? `<p>${esc(a.body)}</p>` : ''}<p class="site-alert-when">${esc(updated(a.updatedAt || a.startsAt))}</p></div>`;
    return el;
  }

  function addStyles() {
    if (document.getElementById('site-alert-css')) return;
    const css = document.createElement('style');
    css.id = 'site-alert-css';
    css.textContent = `
      .site-alert { --pad-x: max(clamp(16px, 4vw, 48px), calc(50% - 620px + clamp(16px, 4vw, 48px))); }
      .site-alert, .site-alert--pin > * { background: #b42318; color: #fff; line-height: 1.45; }
      .site-alert p { margin: 0; }
      .site-alert strong { font-weight: 700; }
      .site-alert a { flex: none; color: inherit; font-weight: 700; text-decoration: underline; text-underline-offset: 0.2em; }
      .site-alert-top { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 16px; padding: 10px var(--pad-x); }
      .site-alert-more { padding: 1px var(--pad-x) 12px; margin-top: -1px; }
      .site-alert-when { padding-top: 4px; }
      .site-alert--notice { background: #fff3d6; color: #14242f; border-bottom: 1px solid #f0d9a0; }
      .site-alert--notice a { color: #005a96; }
      .site-alert--pin { display: contents; }
      .site-alert--pin > .site-alert-top { position: sticky; z-index: 35; }
      .site-alert--row { display: flex; align-items: baseline; gap: 12px; padding: 12px var(--pad-x); }
      .site-alert--row.site-alert--pin { position: sticky; z-index: 35; }
      .site-alert--row > .site-alert-top, .site-alert--row > .site-alert-more { display: contents; }
      .site-alert--row .site-alert-when { order: 1; flex: none; margin-left: auto; padding: 0 0 0 12px; }
      .site-alert--row a { order: 2; }
      .site-alert + .site-alert { border-top: 1px solid #cf7a72; }
      .site-alert--notice + .site-alert--notice { border-top: 0; }
      .site-alert--pin + .site-alert--pin:not(.site-alert--row) > .site-alert-top { border-top: 1px solid #cf7a72; }
      html { scroll-padding-top: var(--alert-h, 0px); }
      .k-header, .site-header { top: var(--alert-h, 0px); }`;
    document.head.append(css);
  }

  /* Lift rows are lists whose first item is the lift's name and last item its status */
  function applyToLifts(rows) {
    const now = live(alerts);
    return rows.map(row => {
      const a = now.find(x => LIFT_WORDS[x.kind] && x.lifts.includes(row[0]));
      return a ? [...row.slice(0, -1), LIFT_WORDS[a.kind]] : row;
    });
  }
  const applyToPods = pods => pods.map(p => Object.assign({}, p, { lifts: applyToLifts(p.lifts) }));

  window.MtaAlerts = { alerts, live, banner, addStyles, applyToLifts, applyToPods };

  if (document.body.dataset.siteAlerts === 'off') return;
  const showing = live(alerts).sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1));
  if (!showing.length) return;
  addStyles();
  const onReport = /report/.test(location.pathname);
  const after = document.querySelector('.concept');
  const box = document.createDocumentFragment();
  const all = showing.map(a => {
    const el = banner(a, !onReport);
    if (a.level !== 'notice') el.classList.add('site-alert--pin');
    box.append(el);
    return el;
  });
  if (after) after.after(box); else document.body.prepend(box);

  /* One line if it fits. Then stack the pinned ones and tell the page how tall the stack is, so the header
     and in-page links land under it. */
  const place = () => {
    let y = 0;
    all.forEach(el => {
      const top = el.querySelector('.site-alert-top');
      el.style.top = top.style.top = '';
      el.classList.add('site-alert--row');
      const line = parseFloat(getComputedStyle(el).lineHeight);
      if (el.getBoundingClientRect().height > line * 1.8 + 24) el.classList.remove('site-alert--row');
      if (!el.classList.contains('site-alert--pin')) return;
      const part = el.classList.contains('site-alert--row') ? el : top;
      part.style.top = `${y}px`;
      y += Math.floor(part.getBoundingClientRect().height) - 1;      // a hair of overlap, so nothing shows between two bars
    });
    document.documentElement.style.setProperty('--alert-h', `${y}px`);
  };
  place();
  window.addEventListener('resize', place);
  if (document.fonts) document.fonts.ready.then(place);
})();
