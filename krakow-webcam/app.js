(() => {
  const byId = id => document.getElementById(id);
  const wall = byId('wall');
  const controls = byId('controls');
  const dialog = byId('diagnostics');
  const layout = byId('layout');
  const mobile = matchMedia('(max-width: 620px), (pointer: coarse) and (max-height: 500px)');
  const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', timeStyle: 'medium' });
  const supervisor = KrakowStreamSupervisor.createSupervisor(createPlayer);
  const catalog = KrakowCatalog.createCatalog(updateSources, unavailable);
  const settings = loadSettings();
  let focus = null;
  let page = 0;
  let pages = 1;
  let nextRotation = Date.now() + 60000;
  let lastHealthy = Date.now();
  let geometry = '';
  let idleTimer;
  let loading = true;
  let exitOnClose = false;
  let currentTime = 0;

  function loadSettings() {
    try {
      return JSON.parse(localStorage.getItem('krakow-wall')) || {};
    } catch {
      return {};
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem('krakow-wall', JSON.stringify(settings));
    } catch {
      // Private browsing can disable storage.
    }
  }

  function setText(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }

  function label(button, text) {
    button.title = text;
    button.setAttribute('aria-label', text);
  }

  function createPlayer(slot, change) {
    const card = byId('camera').content.firstElementChild.cloneNode(true);
    const video = card.querySelector('video');
    const pin = card.querySelector('.pin');
    const zoom = card.querySelector('.zoom');
    const row = dialog.querySelector('tbody').insertRow();
    for (let i = 0; i < 7; i++) row.insertCell();
    slot.ui = { card, row, pin, zoom, state: card.querySelector('.state') };
    pin.onclick = () => {
      const key = slot.source.src;
      settings.pins = settings.pins.includes(key)
        ? settings.pins.filter(id => id !== key)
        : [key, ...settings.pins];
      saveSettings();
      page = 0;
      render();
    };
    zoom.onclick = () => toggleCamera(slot);
    video.ondblclick = () => {
      if (!matchMedia('(pointer: coarse)').matches) toggleCamera(slot);
    };
    video.onclick = event => {
      if (event.detail === 1 && matchMedia('(pointer: coarse)').matches) toggleCamera(slot);
    };
    video.addEventListener('webkitbeginfullscreen', () => setFocus(slot));
    video.addEventListener('webkitendfullscreen', () => setFocus(null));
    wall.append(card);
    return KrakowStreamRuntime.createPlayer(video, slot.source, change);
  }

  function updateSources(sources) {
    const previous = supervisor.slots;
    supervisor.setSources(sources);
    for (const slot of previous) {
      if (supervisor.slots.includes(slot)) continue;
      slot.ui.card.remove();
      slot.ui.row.remove();
      if (slot === focus) setFocus(null);
    }
    supervisor.slots.forEach(({ source, ui }, index) => {
      const title = source.title || 'Camera ' + (index + 1);
      ui.card.classList.toggle('vertical', Boolean(source.isVertical));
      setText(ui.card.querySelector('h2'), title);
      label(ui.pin, 'Pin ' + title);
      if (!ui.zoom.title) label(ui.zoom, 'Fullscreen ' + title);
      setText(ui.row.cells[0], title);
    });
    loading = false;
    geometry = '';
    render();
  }

  function unavailable(delay) {
    if (supervisor.slots.length) return;
    setText(byId('message'), 'Camera list unavailable · Retrying in ' + delay / 1000 + 's');
    byId('retry').hidden = false;
  }

  function selectLimit() {
    const key = mobile.matches ? 'mobile' : 'desktop';
    const fallback = mobile.matches || navigator.connection?.saveData ? 4 : 0;
    for (const item of layout.options) {
      item.disabled = item.hidden = mobile.matches && ![1, 2, 4].includes(Number(item.value));
    }
    layout.value = String(settings[key] ?? fallback);
  }

  function arrange(visible) {
    const width = wall.clientWidth;
    const height = wall.clientHeight;
    const key = [width, height, ...visible.map(s => s.source.src)].join('|');
    if (geometry === key) return;
    geometry = key;
    const grid = KrakowDashboardLayout.computeLayout(visible.map(s => s.source), { width, height });
    wall.style.setProperty('--cols', grid.cols);
    wall.style.setProperty('--rows', grid.rows);
    wall.classList.toggle('single', visible.length === 1);
    visible.forEach((slot, index) => {
      const { col, row, colSpan, rowSpan } = grid.cells[index];
      const style = slot.ui.card.style;
      style.gridColumn = col + ' / span ' + colSpan;
      style.gridRow = row + ' / span ' + rowSpan;
      // Distribute spare space inside the grid. A single row or column
      // has no neighbors on that axis, so center it instead.
      style.setProperty('--span', colSpan);
      style.setProperty('--x', grid.cols === colSpan ? 0.5 : (col - 1) / (grid.cols - colSpan));
      style.setProperty('--y', grid.rows === rowSpan ? 0.5 : (row - 1) / (grid.rows - rowSpan));
    });
  }

  function render() {
    const now = Date.now();
    const online = navigator.onLine;
    if (document.hidden) {
      supervisor.tick({ background: true });
      return;
    }
    if (now >= nextRotation && settings.rotate && !dialog.open && !focus && pages > 1 && online) {
      page = (page + 1) % pages;
      nextRotation = now + 60000;
    }
    const view = supervisor.tick({ focus, online, page, pins: settings.pins, limit: Number(layout.value) });
    if (!focus) ({ page, pages } = view);
    arrange(view.visible);

    let live = 0;
    let failed = 0;
    for (const slot of supervisor.slots) {
      const { card, pin, state } = slot.ui;
      const visible = view.visible.includes(slot);
      const probe = !visible && slot.active;
      if (card.hidden !== (!visible && !probe)) card.hidden = !visible && !probe;
      card.classList.toggle('probe', probe);
      if (card.inert !== probe) card.inert = probe;
      if (card.dataset.phase !== slot.phase) card.dataset.phase = slot.phase;
      if (slot.hidden || slot.phase === 'failed') failed++;
      const remaining = Math.max(0, Math.ceil((slot.retryAt - now) / 1000));
      const info = slot.player.snapshot();
      const age = info.lastFrameAt ? Math.floor((now - info.lastFrameAt) / 1000) : null;
      const fresh = slot.phase === 'playing' && age !== null && age < 5;
      if (fresh && visible) live++;
      let status = '';
      if (!online) status = 'Offline';
      else if (remaining) status = 'Retry in ' + remaining + 's';
      else if (slot.phase === 'recovering') status = 'Reconnecting…';
      else if (slot.phase === 'playing' && !fresh) status = 'Last frame ' + age + 's ago';
      else if (!fresh) status = slot.active || visible ? 'Connecting…' : 'Standby';
      if (visible) {
        const showIcon = online && !!status;
        if (state.hidden === showIcon) state.hidden = !showIcon;
        if (showIcon && state.title !== status) {
          const icon = slot.phase === 'playing' ? '#stalled'
            : remaining || slot.phase === 'recovering' ? '#cycle' : '#pending';
          state.querySelector('use').setAttribute('href', icon);
          label(state, status);
        }
        const pinned = settings.pins.includes(slot.source.src);
        if (pin.getAttribute('aria-pressed') !== String(pinned)) pin.setAttribute('aria-pressed', pinned);
      }
      if (dialog.open) {
        const { row } = slot.ui;
        if (row.dataset.phase !== slot.phase) row.dataset.phase = slot.phase;
        const resolution = info.width ? ' · ' + Math.min(info.height, info.width) + 'p' : '';
        const cells = [status || 'Live', info.mode + resolution, String(info.fps || '—'),
          age === null ? '—' : age + 's', String(slot.reconnects), slot.error || '—'];
        cells.forEach((text, i) => setText(row.cells[i + 1], text));
      }
    }
    byId('paging').hidden = pages <= 1;
    setText(byId('page'), (page + 1) + ' / ' + pages);
    setText(byId('summary'), online ? live + ' live' : 'Offline');
    byId('health').classList.toggle('warning', failed > 0);
    byId('network').hidden = online;
    document.body.classList.toggle('offline', !online);
    byId('empty').hidden = view.visible.length > 0;
    if (!loading && !view.visible.length) {
      setText(byId('message'), 'No cameras available · Retrying automatically');
      byId('retry').hidden = !online;
    }
    if (dialog.open) {
      setText(byId('totals'), live + ' live · ' + failed + ' unavailable · ' + supervisor.slots.length + ' configured');
      byId('retryFailed').disabled = !failed || !online;
    }
    if (now - currentTime >= 1000) {
      setText(byId('clock'), timeFormat.format(now));
      currentTime = now;
    }
    if (live || !online || focus || loading) lastHealthy = now;
    else if (now - lastHealthy >= 300000) reloadIfStuck(now);
  }

  async function reloadIfStuck(now) {
    // Keep retries alive when the browser reports online but the site is down.
    const previous = lastHealthy;
    lastHealthy = now;
    try {
      const lastReload = Number(sessionStorage.getItem('krakow-reloaded'));
      if (!KrakowStreamSupervisor.shouldReload(now, previous, lastReload)) return;
      const response = await fetch(location.href, {
        method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000),
      });
      if (response.ok && now === lastHealthy && !document.hidden && navigator.onLine) {
        sessionStorage.setItem('krakow-reloaded', String(now));
        location.reload();
      }
    } catch {
      // Without a persistent guard, keep the per-camera retries running.
    }
  }

  function wake() {
    clearTimeout(idleTimer);
    document.body.classList.remove('idle');
    idleTimer = setTimeout(() => {
      if (dialog.open || controls.open || controls.matches(':hover') || document.querySelector(':focus-visible') ||
          matchMedia('(pointer: coarse)').matches) return;
      document.body.classList.add('idle');
    }, 6500);
  }

  function isFullscreen() {
    return document.fullscreenElement || document.webkitFullscreenElement;
  }

  function closeControls() {
    if (!controls.open) return;
    controls.open = false;
    controls.querySelector('summary').focus({ preventScroll: true });
  }

  function setFocus(slot) {
    if (focus === slot) return;
    const old = focus;
    focus = slot;
    if (focus) controls.open = false;
    controls.hidden = !!focus;
    for (const item of [old, focus]) {
      if (!item) continue;
      const selected = item === focus;
      item.player.setFullScreen(selected);
      item.ui.zoom.querySelector('use').setAttribute('href', selected ? '#shrink' : '#expand');
      label(item.ui.zoom, (selected ? 'Exit fullscreen ' : 'Fullscreen ') + item.source.title);
    }
    nextRotation = Date.now() + 60000;
    render();
  }

  async function toggleFullscreen() {
    closeControls();
    const root = document.documentElement;
    try {
      if (isFullscreen()) {
        await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      }
    } catch {
      // If the browser disallows fullscreen, a focused camera still fills the viewport.
      exitOnClose = false;
    }
  }

  function toggleCamera(slot) {
    if (focus) {
      setFocus(null);
      if (exitOnClose && isFullscreen()) toggleFullscreen();
      exitOnClose = false;
    } else {
      exitOnClose = !isFullscreen();
      setFocus(slot);
      if (exitOnClose && !byId('fullscreen').hidden) toggleFullscreen();
    }
  }

  function fullscreenChanged() {
    const active = Boolean(isFullscreen());
    if (!active && focus) setFocus(null);
    byId('fullscreen').querySelector('use').setAttribute('href', active ? '#shrink' : '#expand');
    label(byId('fullscreen'), active ? 'Exit fullscreen' : 'Fullscreen wall');
  }

  function turn(delta) {
    if (pages <= 1 || focus) return;
    page = (page + delta + pages) % pages;
    nextRotation = Date.now() + 60000;
    render();
  }

  function retry() {
    supervisor.slots.forEach(supervisor.retry);
    catalog.refresh();
    render();
  }

  function showHealth() {
    closeControls();
    dialog.showModal();
    render();
  }

  if (!Array.isArray(settings.pins)) settings.pins = [];
  selectLimit();
  mobile.addEventListener('change', () => { selectLimit(); page = 0; render(); });
  layout.onchange = () => {
    settings[mobile.matches ? 'mobile' : 'desktop'] = Number(layout.value);
    saveSettings();
    page = 0;
    nextRotation = Date.now() + 60000;
    render();
  };
  byId('rotate').setAttribute('aria-pressed', String(Boolean(settings.rotate)));
  byId('rotate').onclick = () => {
    settings.rotate = !settings.rotate;
    byId('rotate').setAttribute('aria-pressed', String(settings.rotate));
    nextRotation = Date.now() + 60000;
    saveSettings();
  };
  byId('prev').onclick = () => turn(-1);
  byId('next').onclick = () => turn(1);
  byId('fullscreen').hidden = !document.fullscreenEnabled && !document.webkitFullscreenEnabled;
  byId('fullscreen').onclick = toggleFullscreen;
  byId('health').onclick = showHealth;
  byId('retry').onclick = byId('retryFailed').onclick = retry;
  controls.addEventListener('focusout', event => {
    if (event.relatedTarget && !controls.contains(event.relatedTarget)) controls.open = false;
  });
  document.addEventListener('fullscreenchange', fullscreenChanged);
  document.addEventListener('webkitfullscreenchange', fullscreenChanged);
  document.addEventListener('keydown', event => {
    if (dialog.open || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.key === 'Escape') {
      if (focus) toggleCamera(focus);
      else closeControls();
    }
    if (event.target === layout) return;
    if (event.key === 'ArrowLeft') turn(-1);
    if (event.key === 'ArrowRight') turn(1);
    if (event.key.toLowerCase() === 'd') showHealth();
    if (event.key.toLowerCase() === 'f' && !byId('fullscreen').hidden) toggleFullscreen();
  });
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin']) {
    document.addEventListener(event, wake, { passive: true });
  }
  window.addEventListener('offline', render);
  window.addEventListener('online', retry);
  window.addEventListener('resize', render);
  document.addEventListener('visibilitychange', () => {
    lastHealthy = Date.now();
    nextRotation = lastHealthy + 60000;
    render();
  });
  wake();
  render();
  catalog.refresh();
  setInterval(render, 250);
})();
