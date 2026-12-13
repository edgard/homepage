(function (global) {
  function createCatalog(onSources, onUnavailable) {
    const nativeHls = document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
    let timer;
    let request;
    let delay = 2000;

    function stop() {
      clearTimeout(timer);
      request?.abort();
      request = null;
    }

    async function refresh() {
      stop();
      const controller = request = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      let sources;
      try {
        const response = await fetch('streams.json', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Catalog unavailable');
        const payload = await response.json();
        if (!Array.isArray(payload)) throw new Error('Invalid catalog');
        const unique = new Map();
        for (const source of payload) {
          // A playlist without cross-origin read access cannot fall back to hls.js.
          if (source?.nativeHlsOnly && !nativeHls) continue;
          if (typeof source?.src === 'string' && /^https?:\/\//i.test(source.src)) {
            unique.set(source.src, source);
          }
        }
        if (!unique.size) throw new Error('Empty catalog');
        sources = [...unique.values()];
      } catch {
        if (request !== controller) return;
        timer = setTimeout(refresh, delay);
        onUnavailable(delay);
        delay = Math.min(delay * 2, 60000);
        return;
      } finally {
        clearTimeout(timeout);
      }
      if (request !== controller) return;
      delay = 2000;
      timer = setTimeout(refresh, 15 * 60 * 1000);
      onSources(sources);
    }

    return { refresh, stop };
  }

  global.KrakowCatalog = { createCatalog };
})(window);
