import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const runtime = fs.readFileSync(new URL('./stream-runtime.js', import.meta.url), 'utf8');
const src = 'https://camera.example/live.m3u8';

// Only the browser's clock, media and frame delivery are simulated.
function setup({ native = true, frames = true, previewSrc, Hls, onChange, url = src, type, nativeHlsOnly } = {}) {
  const timers = new Map();
  const callbacks = new Map();
  const document = new EventTarget();
  let time = 1_000_000;
  let id = 0;
  const window = { Hls };
  vm.runInNewContext(runtime, {
    window, document, Date: { now: () => time },
    setInterval(fn, ms) {
      timers.set(++id, { fn, ms, next: time + ms });
      return id;
    },
    clearInterval(key) { timers.delete(key); },
  });
  const video = Object.assign(new EventTarget(), {
    src: '', currentTime: 0, readyState: 4, videoWidth: 1920, videoHeight: 1080,
    seekable: { length: 1, start: () => 10, end: () => 60 },
    canPlayType: () => native ? 'maybe' : '',
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    removeAttribute(key) { this[key] = ''; },
    load() { this.currentTime = 0; },
  });
  if (frames) {
    video.requestVideoFrameCallback = (fn) => { callbacks.set(++id, fn); return id; };
    video.cancelVideoFrameCallback = (key) => callbacks.delete(key);
  }

  const changes = [];
  const player = window.KrakowStreamRuntime.createPlayer(video, { src: url, previewSrc, type, nativeHlsOnly }, (phase, reason) => {
    changes.push({ phase, reason });
    onChange?.(phase, reason);
  });
  function tick(seconds) {
    for (let i = 0; i < seconds; i++) {
      time += 1000;
      for (const timer of timers.values()) {
        if (time >= timer.next) {
          timer.next += timer.ms;
          timer.fn();
        }
      }
    }
  }
  function frame(mediaTime, presentedFrames) {
    video.currentTime = mediaTime;
    for (const [key, fn] of [...callbacks]) {
      callbacks.delete(key);
      fn(time, { mediaTime, presentedFrames });
    }
  }

  return { player, video, document, changes, timers, callbacks, tick, frame };
}

test('direct MP4 works with or without native HLS and stays on MP4 after an interruption', () => {
  const url = 'https://camera.example/stream1.cgi';
  for (const native of [true, false]) {
    const { player, video, frame, changes } = setup({
      url, native, type: 'video/mp4', Hls: { isSupported: () => true },
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      player.start();
      assert.equal(video.src, url);
      assert.equal(player.snapshot().mode, 'MP4');
      frame(0.1, 1);
      frame(0.2, 2);
      assert.equal(changes.at(-1).phase, 'playing');
      video.dispatchEvent(new Event('ended'));
      assert.equal(changes.at(-1).phase, 'failed');
    }
  }
});

test('a native-only HLS feed never falls back to a blocked JavaScript request', () => {
  const { player, video } = setup({ nativeHlsOnly: true, Hls: { isSupported: () => true } });
  player.start();
  video.dispatchEvent(new Event('error'));
  player.start();
  assert.equal(video.src, src);
  assert.equal(player.snapshot().mode, 'Native');
  player.stop();
});

test('native HLS starts directly and needs moving frames before declaring playback', () => {
  const { player, video, tick, frame, changes } = setup();
  player.start();
  assert.equal(video.src, src);
  assert.equal(video.muted, true);
  assert.equal(video.playsInline, true);
  video.dispatchEvent(new Event('playing'));
  frame(10, 1);
  assert.equal(changes.at(-1).phase, 'connecting');
  tick(1);
  frame(11, 26);
  assert.equal(changes.at(-1).phase, 'playing');
  assert.deepEqual({ ...player.snapshot() }, {
    mode: 'Native', lastFrameAt: 1_001_000, fps: 25, width: 1920, height: 1080,
  });
});

test('growing buffers, a moving media clock and a seek do not mask a frozen picture', () => {
  const { player, video, tick, frame, changes } = setup();
  player.start();
  frame(11, 1);
  tick(1);
  frame(12, 26);
  video.buffered = { length: 1, end: () => video.currentTime + 10 };
  for (let i = 0; i < 13; i++) {
    video.currentTime += 1;
    video.dispatchEvent(new Event('timeupdate'));
    tick(1);
  }
  assert.equal(changes.at(-1).phase, 'recovering');
  assert.ok(video.currentTime > 55 && video.currentTime < 60);
  frame(video.currentTime, 27);
  video.dispatchEvent(new Event('playing'));
  tick(10);
  assert.equal(changes.at(-1).phase, 'failed');
  assert.equal(player.snapshot().fps, 0);
  assert.equal(player.snapshot().lastFrameAt, 1_001_000);
  assert.equal(video.src, '');
});

test('two advancing frames after live-edge recovery avoid a full reconnect', () => {
  const { player, video, tick, frame, changes } = setup();
  player.start();
  frame(10, 1);
  tick(1);
  frame(11, 26);
  tick(13);
  frame(58, 27);
  tick(1);
  frame(59, 52);
  assert.deepEqual(changes.map(c => c.phase), ['connecting', 'playing', 'recovering', 'playing']);
  assert.equal(video.src, src);
});

test('fallback playback time must advance after a seek before declaring recovery', () => {
  const { player, video, tick, changes } = setup({ frames: false });
  player.start();
  for (const t of [10, 11, 12]) {
    video.currentTime = t;
    tick(1);
  }
  assert.equal(changes.at(-1).phase, 'playing');
  tick(13);
  assert.equal(changes.at(-1).phase, 'recovering');
  tick(10);
  assert.equal(changes.at(-1).phase, 'failed');
});

test('startup without frames times out once and releases all media resources', () => {
  const { player, video, timers, callbacks, changes, tick } = setup();
  player.start();
  tick(15);
  assert.equal(changes.at(-1).phase, 'connecting');
  tick(60);
  assert.deepEqual(changes.map(c => c.phase), ['connecting', 'failed']);
  assert.equal(video.paused, true);
  assert.equal(video.src, '');
  assert.equal(timers.size + callbacks.size, 0);
  assert.equal(getEventListeners(video, 'error').length, 0);
});

test('background tabs and another fullscreen video cannot trigger a false timeout', () => {
  const { player, video, document, changes, tick, frame } = setup();
  player.start();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  tick(120);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  tick(2);
  document.dispatchEvent(new Event('webkitbeginfullscreen'));
  tick(120);
  document.dispatchEvent(new Event('webkitendfullscreen'));
  tick(2);
  frame(5, 1);
  tick(1);
  frame(6, 25);
  assert.deepEqual(changes.map(c => c.phase), ['connecting', 'playing']);
  assert.equal(video.paused, false);
});

test('late play failures from a stopped attempt cannot affect the next attempt', async () => {
  const { player, video, changes, timers, callbacks } = setup();
  let rejectPlay;
  const play = video.play;
  video.play = () => new Promise((resolve, reject) => { rejectPlay = reject; });
  player.start();
  player.stop();
  video.play = play;
  player.start();
  rejectPlay(new Error('interrupted'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(changes.map(c => c.phase), ['connecting', 'connecting']);
  player.stop();
  video.dispatchEvent(new Event('ended'));
  assert.equal(changes.length, 2);
  assert.equal(timers.size + callbacks.size, 0);
});

test('a configured low-bandwidth preview yields to full resolution only while focused', () => {
  const previewSrc = 'https://camera.example/preview.m3u8';
  const { player, video } = setup({ previewSrc });
  player.start();
  assert.equal(video.src, previewSrc);
  player.setFullScreen(true);
  assert.equal(video.src, src);
  player.setFullScreen(false);
  assert.equal(video.src, previewSrc);
  player.stop();
  player.setFullScreen(true);
  assert.equal(video.src, '');
});

test('hls.js caps grid size, uncaps fullscreen, and ignores stale errors after destruction', () => {
  let hls;
  class Hls {
    static isSupported() { return true; }
    static Events = { MANIFEST_PARSED: 'parsed', ERROR: 'error' };
    static ErrorTypes = { MEDIA_ERROR: 'mediaError' };
    constructor(config) {
      hls = this;
      this.capLevelToPlayerSize = config.capLevelToPlayerSize;
      this.bufferLimit = config.maxMaxBufferLength ?? 600;
    }
    on(event, handler) { this[event] = handler; }
    loadSource(url) { this.src = url; }
    attachMedia(video) { this.video = video; }
    destroy() { this.video = null; }
  }
  const { player, changes, video } = setup({ native: false, Hls });
  player.start();
  assert.equal(hls.src, src);
  assert.equal(hls.video, video);
  assert.equal(hls.capLevelToPlayerSize, true);
  assert.ok(hls.bufferLimit < 60);
  hls.parsed();
  player.setFullScreen(true);
  assert.equal(hls.capLevelToPlayerSize, false);
  player.setFullScreen(false);
  assert.equal(hls.capLevelToPlayerSize, true);
  hls.error(null, { fatal: false, type: 'networkError' });
  assert.equal(changes.at(-1).phase, 'connecting');
  hls.error(null, { fatal: true, type: 'networkError', response: { code: 404 } });
  assert.equal(changes.at(-1).phase, 'failed');
  assert.match(changes.at(-1).reason, /404/);
  assert.equal(hls.video, null);
  const old = hls;
  player.start();
  old.error(null, { fatal: true, type: 'networkError' });
  assert.equal(changes.at(-1).phase, 'connecting');
});

test('fallback uses presented-frame counts where available even when the audio clock advances', () => {
  const { player, video, changes, tick } = setup({ frames: false });
  let decoded = 0;
  video.getVideoPlaybackQuality = () => ({ totalVideoFrames: decoded, droppedVideoFrames: 0 });
  player.start();
  for (let second = 1; second <= 18; second++) {
    video.currentTime = second;
    if (second <= 3) decoded += 25;
    tick(1);
  }
  assert.equal(changes.at(-1).phase, 'recovering');
  assert.equal(player.snapshot().fps, 0);
});

test('24 simulated hours of hourly outages and frozen cameras recover without accumulating players', () => {
  const window = {};
  const math = Object.create(Math);
  math.random = () => 0.5;
  vm.runInNewContext(fs.readFileSync(new URL('./stream-supervisor.js', import.meta.url), 'utf8'),
    { window, Math: math });
  const fixtures = [];
  let now = 1_000_000;
  const wall = window.KrakowStreamSupervisor.createSupervisor((slot, onChange) => {
    const fixture = setup({ onChange, url: slot.source.src });
    fixtures.push(fixture);
    return fixture.player;
  }, () => now);
  wall.setSources(['steady', 'freeze', 'error'].map(name => ({ src: 'https://camera.example/' + name })));
  const [steady, frozen, broken] = wall.slots;

  for (let second = 0; second < 24 * 3600; second++) {
    const minute = (second % 3600) / 60;
    const online = minute >= 0.5;
    now += 1000;
    for (const fixture of fixtures) fixture.tick(1);
    wall.tick({ online });
    for (const [i, fixture] of fixtures.entries()) {
      if (i === 2 && minute >= 15 && minute < 18) {
        fixture.video.dispatchEvent(new Event('error'));
      } else if (!(i === 1 && minute >= 2 && minute < 7)) {
        fixture.frame(second, second * 25);
      }
      const active = wall.slots[i].active;
      assert.equal(fixture.timers.size, active ? 1 : 0);
      assert.ok(fixture.callbacks.size <= (active ? 1 : 0));
      if (!online) assert.equal(active, false);
    }
    if (minute === 6) assert.ok(frozen.hidden);
    if (minute === 17) assert.ok(broken.hidden);
    if (minute >= 1) assert.equal(steady.phase, 'playing');
    if (minute === 14 || minute === 30) {
      assert.ok(wall.slots.every(s => !s.hidden && s.phase === 'playing'));
    }
  }

  assert.equal(steady.reconnects, 0);
  assert.ok(frozen.reconnects >= 24 && broken.reconnects >= 24);
  wall.setSources([]);
  assert.equal(fixtures.length, 3);
  for (const { timers, callbacks, video, document } of fixtures) {
    assert.equal(timers.size + callbacks.size, 0);
    assert.equal(getEventListeners(video, 'error').length, 0);
    assert.equal(getEventListeners(document, 'visibilitychange').length, 0);
  }
});

test('a native playback stall can switch engines, and a failed fallback returns to native', () => {
  let fallback;
  class Hls {
    static isSupported() { return true; }
    static Events = { MANIFEST_PARSED: 'parsed', ERROR: 'error' };
    constructor() { fallback = this; }
    on(event, handler) { this[event] = handler; }
    loadSource(url) { this.src = url; }
    attachMedia(video) { this.video = video; }
    destroy() { this.video = null; }
  }
  const { player, tick, frame } = setup({ Hls });
  player.start();
  assert.equal(player.snapshot().mode, 'Native');
  frame(10, 1);
  tick(1);
  frame(11, 26);
  tick(22);
  player.start();
  assert.equal(player.snapshot().mode, 'hls.js');
  assert.equal(fallback.src, src);
  fallback.error(null, {fatal: true, details: 'manifestLoadError'});
  player.start();
  assert.equal(player.snapshot().mode, 'Native');
  player.stop();
});

test('WebCamera can start on hls.js while TOYA retains its working native path', () => {
  class Hls {
    static isSupported() { return true; }
    static Events = { MANIFEST_PARSED: 'parsed', ERROR: 'error' };
    on() {}
    loadSource() {}
    attachMedia() {}
    destroy() {}
  }
  for (const [url, mode] of [
    ['https://hoktastream1.webcamera.pl/example/stream.m3u8', 'hls.js'],
    ['https://cdn-13-go.toya.net.pl/example.m3u8', 'Native'],
  ]) {
    const { player } = setup({ Hls, url });
    player.start();
    assert.equal(player.snapshot().mode, mode);
    player.stop();
  }
});
