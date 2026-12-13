import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const window = {};
vm.runInNewContext(fs.readFileSync(new URL('./stream-supervisor.js', import.meta.url), 'utf8'),
  { window, Math }, { filename: 'stream-supervisor.js' });
const { createSupervisor, selectPage, shouldReload } = window.KrakowStreamSupervisor;
const cameras = Array.from({ length: 10 }, (_, i) => ({ src: 'cam-' + i }));

function setup(count = 3) {
  const events = [];
  let now = 100000;
  const wall = createSupervisor((slot, change) => ({
    start() { events.push('start ' + slot.source.src); change('connecting'); },
    stop() { events.push('stop ' + slot.source.src); },
    change,
  }), () => now);
  wall.setSources(cameras.slice(0, count));
  const tick = (delta = 250, options = {}) => {
    now += delta;
    return wall.tick(options);
  };
  return { wall, events, tick };
}

test('startups are staggered and a refreshed list keeps healthy players', () => {
  const { wall, events, tick } = setup();
  tick();
  tick(1);
  assert.deepEqual(events, ['start cam-0']);
  tick();
  tick();
  wall.slots[0].player.change('playing');
  wall.setSources([cameras[0], cameras[2], cameras[3]]);
  tick();
  assert.deepEqual(events, ['start cam-0', 'start cam-1', 'start cam-2', 'stop cam-1', 'start cam-3']);
  assert.equal(wall.slots[0].phase, 'playing');
});

test('pinned cameras stay live across pages and fullscreen stops other decoders', () => {
  const { wall, events, tick } = setup(5);
  const options = { limit: 3, pins: ['cam-4'] };
  for (let i = 0; i < 3; i++) tick(250, options);
  events.length = 0;
  let view = tick(250, { ...options, page: 1 });
  assert.equal(view.pages, 2);
  assert.deepEqual(Array.from(view.visible, s => s.source.src), ['cam-4', 'cam-2', 'cam-3']);
  assert.ok(!events.includes('stop cam-4'));
  view = tick(250, { ...options, focus: wall.slots[2] });
  assert.equal(view.visible.length, 1);
  assert.equal(wall.slots.filter(s => s.active).length, 1);
  assert.ok(wall.slots[2].active);
});

test('excess stored pins never make other cameras unreachable on a small screen', () => {
  const slots = cameras.map(source => ({source}));
  const view = selectPage(slots, {limit: 2, page: 8, pins: cameras.map(c => c.src)});
  assert.equal(view.pages, 9);
  assert.deepEqual(Array.from(view.visible, s => s.source.src), ['cam-0', 'cam-9']);
  assert.equal(selectPage(slots, {limit: 1, pins: ['cam-1']}).pages, 10);
});

test('failed feeds leave the grid, retry one at a time, and rejoin only on playback', () => {
  const { wall, tick } = setup();
  const [a, b, good] = wall.slots;
  tick(); tick(); tick();
  good.player.change('playing');
  for (let i = 0; i < 3; i++) {
    a.player.change('failed', 'bad stream');
    b.player.change('failed', 'timeout');
    tick(500);
    assert.ok(!a.active);
    const view = tick(20000);
    if (i === 2) {
      assert.deepEqual(Array.from(view.visible), [good]);
      assert.equal([a,b].filter(s => s.active).length, 1);
    }
    tick();
  }
  const [first, second] = a.active ? [a, b] : [b, a];
  assert.ok(!second.active);
  first.player.change('playing');
  const view = tick();
  assert.ok(view.visible.includes(first));
  assert.ok(second.active);
  assert.equal(b.error, 'timeout');
  assert.equal(good.reconnects, 0);
});

test('a brief recovery does not reset backoff and stable playback does', () => {
  const { wall, tick } = setup(1);
  const [a] = wall.slots;
  tick();
  for (let i = 0; i < 10; i++) {
    a.player.change('playing');
    tick(1000);
    a.player.change('failed', 'lost');
    tick(301000);
  }
  a.player.change('failed', 'lost');
  tick(120000);
  assert.equal(a.active, false);
  tick(181000);
  assert.equal(a.active, true);
  a.player.change('playing');
  tick(60000);
  a.player.change('failed', 'lost');
  tick(3000);
  assert.equal(a.active, true);
});

test('offline suspends attempts, reconnect and manual retry bypass backoff', () => {
  const { wall, tick } = setup(1);
  const [slot] = wall.slots;
  tick();
  slot.player.change('failed');
  tick(60000, {online:false});
  assert.equal(slot.active, false);
  tick(250, {online:true});
  assert.equal(slot.active, true);
  slot.player.change('failed');
  wall.retry(slot);
  tick();
  assert.equal(slot.active, true);
  assert.equal(slot.reconnects, 2);
});

test('an all-camera outage is recoverable and a full reload has a cooldown', () => {
  const { wall, tick } = setup(1);
  const [slot] = wall.slots;
  tick();
  for (let i = 0; i < 3; i++) {
    slot.player.change('failed');
    tick(20000);
  }
  assert.equal(tick().visible.length, 0);
  slot.player.change('playing');
  assert.equal(tick().visible.length, 1);
  const now = 3600000;
  assert.equal(shouldReload(now, now - 90000, 0), false);
  assert.equal(shouldReload(now, now - 360000, 0), true);
  assert.equal(shouldReload(now, now - 360000, now - 600000), false);
});

test('older failed cameras get their turn even if earlier cameras time out every attempt', () => {
  const { wall, tick } = setup(10);
  for (let i = 0; i < 10; i++) tick();
  // Repeatedly time out the current probe before it can recover.
  for (let i = 0; i < 25; i++) {
    for (const slot of wall.slots) {
      if (slot.active) slot.player.change('failed', 'timeout');
    }
    for (let j = 0; j < 10; j++) tick(j === 0 ? 30000 : 250);
  }
  assert.ok(wall.slots.every(s => s.reconnects >= 4), wall.slots.map(s => s.reconnects).join(','));
});

test('a newly pinned camera stays in view even with excess pins', () => {
  const slots = cameras.map(source => ({source}));
  const pins = ['cam-9', 'cam-8', 'cam-1'];
  const first = selectPage(slots, {limit: 2, pins});
  const next = selectPage(slots, {limit: 2, pins, page: 1});
  assert.deepEqual(Array.from(first.visible, s => s.source.src), ['cam-9', 'cam-8']);
  assert.deepEqual(Array.from(next.visible, s => s.source.src), ['cam-9', 'cam-1']);
});

test('a requested retry can probe a failed camera after changing pages', () => {
  const { wall, tick } = setup(2);
  tick(250, {limit: 1});
  const [slot] = wall.slots;
  slot.player.change('failed', 'timeout');
  tick(250, {limit: 1, page: 1});
  wall.retry(slot);
  tick(250, {limit: 1, page: 1});
  assert.ok(slot.active);
  slot.player.change('playing');
  tick(250, {limit: 1, page: 1});
  assert.ok(!slot.active);
});

test('backgrounding the wall releases decoders and does not start probes until visible', () => {
  const { wall, tick } = setup(2);
  tick(); tick();
  const [a] = wall.slots;
  a.player.change('failed', 'offline');
  tick(60000, { background: true });
  assert.equal(wall.slots.filter(s => s.active).length, 0);
  tick(60000, { background: true });
  assert.equal(wall.slots.filter(s => s.active).length, 0);
  tick(); tick();
  assert.ok(wall.slots.every(s => s.active));
});
