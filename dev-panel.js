/* The hidden panel with the alternate versions. Open it with the three dots in the strip at the top
   of a page, or Shift and D. Escape closes it. Nothing on the site itself links to these. */
(() => {
  const groups = [["Home page", [["index.html", "Scorecard, the current one"], ["home-simple.html", "Simple"], ["home-cards.html", "Cards"], ["carousel.html", "Carousel"], ["scoreboard.html", "Scoreboard"]]], ["Mountain report", [["report-headline.html", "Headline, the current one"], ["report-panel.html", "Panel"], ["report-band.html", "Band"], ["report-clear.html", "Clear"], ["report-summary.html", "Summary"], ["report-rows.html", "Rows"], ["report-tiles.html", "Tiles"], ["report.html", "Board"], ["report-glance.html", "Glance"], ["report-check.html", "Check"], ["report-patrol.html", "Patrol"], ["report-playbill.html", "Playbill"]]], ["Behind the site", [["structure.html", "Page list, old and new"], ["report-kit.html", "Design kit"]]]];
  const me = location.pathname.split('/').pop() || 'index.html';
  const css = document.createElement('style');
  css.textContent = `
    .dev-open { border: 0; background: none; padding: 0 8px; min-height: 24px; font: 700 14px/1 Raleway, system-ui, sans-serif; letter-spacing: 1px; color: inherit; opacity: 0.55; cursor: pointer; }
    .dev-open:hover, .dev-open:focus-visible { opacity: 1; }
    @media (max-width: 700px) { .concept { position: relative; } .dev-open { position: absolute; right: 2px; bottom: 2px; min-height: 32px; } }
    .dev-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 90; width: min(340px, 100vw); overflow-y: auto; background: #14242f; color: #fff; padding: 20px 24px 32px; font: 500 14px/1.4 Raleway, system-ui, sans-serif; text-align: left; }
    .dev-panel[hidden] { display: none; }
    .dev-panel header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
    .dev-panel h2 { margin: 0; font: 700 17px/1.2 Raleway, system-ui, sans-serif; color: #fff; }
    .dev-panel h3 { margin: 24px 0 4px; font: 500 14px/1.4 Raleway, system-ui, sans-serif; color: rgba(255, 255, 255, 0.72); }
    .dev-panel a { display: block; margin: 0 -10px; padding: 8px 10px; border-radius: 4px; color: #fff; text-decoration: none; font-weight: 700; }
    .dev-panel a:hover { background: rgba(255, 255, 255, 0.1); }
    .dev-panel a[aria-current] { background: #fff; color: #14242f; }
    .dev-panel button { min-height: 36px; padding: 0 12px; border: 1px solid rgba(255, 255, 255, 0.5); border-radius: 4px; background: none; color: #fff; font: 700 14px/1 Raleway, system-ui, sans-serif; cursor: pointer; }
    .dev-panel p { margin: 0; color: rgba(255, 255, 255, 0.72); }
    .dev-panel :focus-visible { outline: 3px solid #fff; outline-offset: 2px; }`;
  document.head.append(css);

  const panel = document.createElement('div');
  panel.className = 'dev-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Design versions');
  panel.innerHTML = `<header><h2>Design versions</h2><button type="button">Close</button></header><p>Shift and D opens this on any page.</p>${
    groups.map(([name, pages]) => `<h3>${name}</h3>${pages.map(([f, n]) => `<a href="${f}"${f === me ? ' aria-current="page"' : ''}>${n}</a>`).join('')}`).join('')}`;
  document.body.append(panel);

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'dev-open';
  open.textContent = '\u2022\u2022\u2022';
  open.setAttribute('aria-label', 'Design versions');
  const strip = document.querySelector('.concept');
  if (strip) strip.append(open);

  let from = null;
  const show = () => { from = document.activeElement; panel.hidden = false; panel.querySelector('button').focus(); };
  const hide = () => { panel.hidden = true; if (from && from.focus) from.focus({ preventScroll: true }); };
  open.addEventListener('click', show);
  panel.querySelector('button').addEventListener('click', hide);
  document.addEventListener('click', e => { if (!panel.hidden && !panel.contains(e.target) && e.target !== open) hide(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !panel.hidden) { hide(); return; }
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.code === 'KeyD' && !typing) { e.preventDefault(); if (panel.hidden) show(); else hide(); }
  });
})();
