(function (global) {
  function selectPage(slots, { limit = 0, page = 0, pins = [], focus } = {}) {
    if (focus) return { visible: [focus], page: 0, pages: 1 };

    const available = slots.filter(s => !s.hidden);
    const capacity = limit || available.length || 1;
    // Leave room to page through unpinned cameras even after rotating a phone.
    const pinned = pins.map(id => available.find(s => s.source.src === id)).filter(Boolean);
    const fixed = pinned.slice(0, available.length > capacity ? capacity - 1 : capacity);
    const others = pinned.slice(fixed.length).concat(available.filter(s => !pinned.includes(s)));
    const perPage = Math.max(1, capacity - fixed.length);
    const pages = Math.max(1, Math.ceil(others.length / perPage));
    page = Math.max(0, Math.min(page, pages - 1));
    return { visible: fixed.concat(others.slice(page * perPage, (page + 1) * perPage)), page, pages };
  }

  function shouldReload(now, lastHealthy, lastReload) {
    return now - lastHealthy >= 300000 && now - lastReload >= 1800000;
  }

  function createSupervisor(makePlayer, clock = Date.now) {
    let slots = [];
    let nextStart = 0;

    function createSlot(source) {
      const slot = {
        source, active: false, hidden: false, probe: false, phase: 'idle',
        failures: 0, retryAt: 0, reconnects: 0, error: '', playingSince: 0,
      };
      slot.player = makePlayer(slot, (phase, reason) => {
        if (!slot.active) return;
        slot.phase = phase;
        if (reason) slot.error = reason;
        if (phase === 'playing') {
          slot.hidden = false;
          slot.probe = false;
          slot.playingSince = clock();
        } else if (phase === 'failed') {
          slot.active = false;
          slot.failures++;
          slot.hidden = slot.failures >= 3;
          const delay = 1500 * (2 ** Math.min(slot.failures - 1, 8));
          slot.retryAt = clock() + Math.min(delay + Math.random() * 1000, 300000);
        }
      });
      return slot;
    }

    function stop(slot) {
      slot.active = false;
      slot.phase = 'idle';
      slot.player.stop();
    }

    function setSources(sources) {
      const existing = new Map(slots.map(s => [s.source.src, s]));
      slots = sources.map(source => {
        const previous = existing.get(source.src);
        if (!previous) return createSlot(source);
        existing.delete(source.src);
        Object.assign(previous.source, source);
        return previous;
      });
      existing.forEach(stop);
    }

    function retry(slot) {
      if (!slot.active && (slot.phase === 'failed' || slot.hidden)) {
        slot.retryAt = 0;
        slot.probe = true;
      }
    }

    function tick(options = {}) {
      const now = clock();
      const view = selectPage(slots, options);
      const suspended = options.online === false || options.background;
      const wanted = suspended ? [] : [...view.visible];
      if (!suspended && !options.focus) {
        // Keep one probe in the document so WebKit can present real frames.
        // Oldest deadline first. A series of slow failures at the front of
        // the catalog must not starve cameras farther down the list.
        const probe = slots.filter(s => (s.hidden || s.probe) && !wanted.includes(s) && s.retryAt <= now)
          .sort((a, b) => Number(b.active) - Number(a.active) || a.retryAt - b.retryAt)[0];
        if (probe) wanted.push(probe);
      }
      for (const slot of slots) {
        if (slot.active && !wanted.includes(slot)) stop(slot);
        if (slot.phase === 'playing' && now - slot.playingSince >= 30000) slot.failures = 0;
      }
      if (now >= nextStart) {
        const next = wanted.find(s => !s.active && s.retryAt <= now);
        if (next) {
          nextStart = now + 220;
          if (next.phase === 'failed') next.reconnects++;
          next.active = true;
          next.retryAt = 0;
          next.player.start();
        }
      }
      return view;
    }

    return { setSources, retry, tick, get slots() { return slots; } };
  }

  global.KrakowStreamSupervisor = { createSupervisor, selectPage, shouldReload };
})(window);
