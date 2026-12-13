import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(t, fetch) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const window = {};
  vm.runInNewContext(fs.readFileSync(new URL('./camera-catalog.js', import.meta.url), 'utf8'),
    { window, fetch, setTimeout, clearTimeout, AbortController });
  const results = [];
  const catalog = window.KrakowCatalog.createCatalog(sources => results.push(sources), () => results.push('retry'));
  return { results, catalog };
}
const source = { src: 'https://example.test/one.m3u8', title: 'Market' };
const response = body => ({ ok: true, json: async () => body });
const flush = () => new Promise(resolve => setImmediate(resolve));

test('a failed or empty catalog retries without the network changing and ignores duplicates', async t => {
  const fixtures = [{ ok: false }, response([]), response([null, {}, source, source])];
  const { results, catalog } = load(t, () => fixtures.shift());
  await catalog.refresh();
  assert.deepEqual(results, ['retry']);
  t.mock.timers.tick(5000);
  await flush();
  assert.deepEqual(results, ['retry', 'retry']);
  t.mock.timers.tick(10000);
  await flush();
  assert.deepEqual(Array.from(results[2]), [source]);
  catalog.stop();
});

test('the startup deadline covers a stalled response body', async t => {
  const { results, catalog } = load(t, (_, { signal }) => ({
    ok: true, json: () => new Promise((_, reject) => signal.addEventListener('abort', reject)),
  }));
  const pending = catalog.refresh();
  await flush();
  t.mock.timers.tick(12000);
  await pending;
  assert.deepEqual(results, ['retry']);
  catalog.stop();
});

test('reconnect discards an older request and stopping cancels scheduled refreshes', async t => {
  let resume;
  const slow = new Promise(resolve => { resume = resolve; });
  let first = true;
  const { results, catalog } = load(t, () => {
    if (first) { first = false; return slow; }
    return response([source]);
  });
  const previous = catalog.refresh();
  await catalog.refresh();
  resume(response([{src:'https://example.test/old.m3u8'}]));
  await previous;
  catalog.stop();
  t.mock.timers.tick(3600000);
  await flush();
  assert.equal(results.length, 1);
  assert.equal(results[0][0].title, 'Market');
});
