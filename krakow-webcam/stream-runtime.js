(function attachStreamRuntime(global) {
  const STARTUP_MS = 30_000;
  const STALL_MS = 12_000;
  const VERIFY_MS = 8_000;

  // A seek can land on a single frame and freeze again. Only the next
  // advancing sample is proof of recovery, even when play() succeeded.
  function jumpToLive(video, hls) {
    const ranges = video.seekable;
    if (!ranges.length) return;
    const start = ranges.start(ranges.length - 1);
    const end = ranges.end(ranges.length - 1);
    const sync = hls?.liveSyncPosition;
    if (Number.isFinite(sync) && sync >= start && sync < end) {
      video.currentTime = sync;
    } else if (Number.isFinite(end) && end > start) {
      video.currentTime = end - Math.min(2, (end - start) / 2);
    }
  }

  function createPlayer(video, source, onChange) {
    const directMp4 = source.type === 'video/mp4';
    const supportsNative = Boolean(video.canPlayType('application/vnd.apple.mpegurl'));
    const canUseHlsJs = !directMp4 && !source.nativeHlsOnly && global.Hls?.isSupported();
    // WebCamera permits cross-origin playlists and can stall on native HLS.
    // TOYA works natively even when a JavaScript playlist request is denied.
    const preferHls = canUseHlsJs && /^https:\/\/[\w.-]+\.webcamera\.pl\//i.test(source.src);
    let useNative = directMp4 || (supportsNative && !preferHls);
    let lastMode = useNative ? 'Native' : 'hls.js';
    const frameCallbacks = typeof video.requestVideoFrameCallback === 'function';
    let active = null;
    let fullscreen = false;
    let lastFrameAt = 0;
    let fps = 0;

    function snapshot() {
      return {
        mode: directMp4 ? 'MP4' : lastMode,
        lastFrameAt,
        fps: active && Date.now() - lastFrameAt < 3000 ? fps : 0,
        width: video.videoWidth,
        height: video.videoHeight,
      };
    }

    function setFullScreen(value) {
      if (fullscreen === value) return;
      fullscreen = value;
      if (!active) return;
      if (source.previewSrc && source.previewSrc !== source.src) {
        start();
      } else if (active.hls) {
        active.hls.capLevelToPlayerSize = !fullscreen;
      }
    }

    function stop() {
      const current = active;
      if (!current) return;
      // Invalidate pending play promises, frame callbacks and HLS handlers
      // before detaching, since teardown itself can emit events.
      active = null;
      current.dispose();
    }

    function start() {
      stop();
      const session = { dispose, hls: null };
      active = session;
      let phase = 'connecting';
      let deadline = Date.now() + STARTUP_MS;
      let previous = null;
      let pendingFrame = null;
      let otherFullscreen = false;
      fps = 0;

      function fail(reason) {
        if (active !== session) return;
        // A browser may advertise HLS but stall on one provider. Try the
        // other engine on the next attempt and retain it if it works.
        if (supportsNative && canUseHlsJs) useNative = !useNative;
        stop();
        onChange('failed', reason);
      }

      function play() {
        if (active !== session) return;
        video.play()?.catch((error) => {
          if (error.name === 'AbortError') return;
          fail(error.name === 'NotAllowedError' ? 'Autoplay blocked' : 'Playback failed');
        });
      }

      function sample(position, count) {
        if (video.seeking || video.paused || document.hidden || otherFullscreen) return;
        const now = Date.now();
        const prior = previous;
        previous = { position, count, at: now };
        if (!prior || position <= prior.position) return;
        if (count !== undefined && count <= prior.count) return;

        if (now > prior.at && count > prior.count) {
          fps = Math.round(1000 * (count - prior.count) / (now - prior.at));
        }
        lastFrameAt = now;
        deadline = now + STALL_MS;
        if (phase !== 'playing') {
          phase = 'playing';
          onChange(phase);
        }
      }

      // Sample at most once per second per tile in steady state. The browser
      // supplies a cumulative frame count, so there's no need for a JS call
      // on every frame of every camera.
      function requestFrame() {
        if (pendingFrame !== null || active !== session) return;
        pendingFrame = video.requestVideoFrameCallback((_, metadata) => {
          if (active !== session) return;
          pendingFrame = null;
          sample(metadata.mediaTime, metadata.presentedFrames);
          if (phase !== 'playing' && previous) requestFrame();
        });
      }

      function resetSample() {
        previous = null;
      }

      function visibilityChanged(event) {
        if (event.type === 'webkitbeginfullscreen') otherFullscreen = event.target !== video;
        if (event.type === 'webkitendfullscreen') otherFullscreen = false;
        if (document.hidden || otherFullscreen) return;
        resetSample();
        deadline = Date.now() + (phase === 'connecting' ? STARTUP_MS : STALL_MS);
        if (video.paused) play();
      }

      function check() {
        if (active !== session || document.hidden || otherFullscreen) return;
        if (frameCallbacks) {
          requestFrame();
        } else if (video.readyState >= 2) {
          const quality = video.getVideoPlaybackQuality?.();
          // Some native players expose the quality API but always report
          // zero. Use the clock alone until a real frame count is available.
          const count = quality?.totalVideoFrames
            ? quality.totalVideoFrames - quality.droppedVideoFrames
            : undefined;
          sample(video.currentTime, count);
        }
        if (active !== session || Date.now() < deadline) return;
        if (phase !== 'playing') {
          fail(phase === 'connecting' ? 'Startup timed out' : 'Playback stalled');
          return;
        }
        phase = 'recovering';
        deadline = Date.now() + VERIFY_MS;
        resetSample();
        onChange(phase, 'No new frames');
        if (active !== session) return;
        try {
          jumpToLive(video, session.hls);
          play();
        } catch {
          fail('Could not resume live playback');
        }
      }

      function onError() {
        const reasons = ['Playback failed', 'Playback interrupted', 'Network error', 'Decode error', 'Stream unavailable'];
        fail(reasons[video.error?.code] || reasons[0]);
      }

      function onEnded() {
        fail('Stream ended');
      }

      function dispose() {
        clearInterval(watchdog);
        if (pendingFrame !== null) video.cancelVideoFrameCallback(pendingFrame);
        video.removeEventListener('seeking', resetSample);
        video.removeEventListener('error', onError);
        video.removeEventListener('ended', onEnded);
        document.removeEventListener('visibilitychange', visibilityChanged);
        document.removeEventListener('webkitbeginfullscreen', visibilityChanged, true);
        document.removeEventListener('webkitendfullscreen', visibilityChanged, true);
        video.pause();
        session.hls?.destroy();
        video.removeAttribute('src');
        video.load();
      }

      const watchdog = setInterval(check, 1000);
      video.addEventListener('seeking', resetSample);
      video.addEventListener('error', onError);
      video.addEventListener('ended', onEnded);
      document.addEventListener('visibilitychange', visibilityChanged);
      document.addEventListener('webkitbeginfullscreen', visibilityChanged, true);
      document.addEventListener('webkitendfullscreen', visibilityChanged, true);
      onChange(phase);
      if (active !== session) return;

      video.muted = true;
      video.playsInline = true;
      const url = fullscreen ? source.src : source.previewSrc || source.src;
      const Hls = global.Hls;
      try {
        lastMode = useNative ? 'Native' : 'hls.js';
        if (useNative) {
          // A native media request can succeed even when a cross-origin
          // playlist fetch is blocked, particularly for TOYA cameras.
          video.src = url;
          play();
        } else if (canUseHlsJs) {
          const hls = new Hls({
            capLevelToPlayerSize: !fullscreen,
            ignoreDevicePixelRatio: true,
            startLevel: 0,
            lowLatencyMode: false,
            maxBufferLength: 18,
            maxMaxBufferLength: 24,
            backBufferLength: 12,
            liveSyncDurationCount: 3,
            liveMaxLatencyDurationCount: 6,
          });
          session.hls = hls;
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (!data.fatal) return;
            const code = data.response?.code;
            fail(code ? 'HTTP ' + code : data.details || 'Playback failed');
          });
          hls.on(Hls.Events.MANIFEST_PARSED, play);
          hls.loadSource(url);
          if (active === session) hls.attachMedia(video);
        } else {
          fail('HLS unsupported');
          return;
        }
        if (frameCallbacks) requestFrame();
      } catch {
        fail('Could not start playback');
      }
    }

    return { start, stop, setFullScreen, snapshot };
  }

  global.KrakowStreamRuntime = { createPlayer };
})(window);
