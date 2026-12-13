import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const window = {};
const script = fs.readFileSync(new URL('./dashboard-layout.js', import.meta.url), 'utf8');
vm.runInNewContext(script, { window }, { filename: 'dashboard-layout.js' });
const { computeLayout } = window.KrakowDashboardLayout;

const desktop = { width: 1920, height: 1080 };
const phone = { width: 390, height: 844 };

function cameras(count, portrait = -1) {
  return Object.freeze(Array.from({ length: count }, (_, i) => Object.freeze({ isVertical: i === portrait })));
}

test('a naturally fitting grid uses evenly sized tiles in source order', () => {
  for (const [count, columns, rows] of [[4, 2, 2], [6, 3, 2], [9, 3, 3], [12, 4, 3], [20, 5, 4]]) {
    const wall = computeLayout(cameras(count), { width: 320 * columns, height: 180 * rows });
    assert.deepEqual([wall.cols, wall.rows], [columns, rows]);
    assert.equal(wall.cells?.length, count);
    wall.cells.forEach(({ col, row, colSpan, rowSpan }, i) => {
      assert.deepEqual([col, row, colSpan, rowSpan], [i % columns + 1, Math.floor(i / columns) + 1, 1, 1]);
    });
  }
});

test('portrait cameras use the same landscape-shaped slots, including when pinned', () => {
  for (const count of [4, 12, 19, 20, 21]) {
    const regular = computeLayout(cameras(count), desktop);
    for (const index of [0, 1, Math.floor(count / 2), count - 1]) {
      const wall = computeLayout(cameras(count, index), desktop);
      assert.deepEqual(wall, regular);
      assert.equal(wall.cells[index].colSpan, wall.cells[index].rowSpan);
    }
  }
});

test('a portrait beside a pinned camera leaves the pin in the first position', () => {
  const { cells } = computeLayout(cameras(19, 1), desktop);
  assert.deepEqual([cells[0].col, cells[0].row], [1, 1]);
  assert.deepEqual([cells[1].col, cells[1].row], [1 + cells[0].colSpan, 1]);
});

test('the main camera counts fit 16:9 screens without losing any of the frame', () => {
  for (const count of [4, 6, 9, 12, 19, 20, 21]) {
    const { cols, rows } = computeLayout(cameras(count), desktop);
    assert.equal(cols, rows, String(count));
  }
});

test('the 21-camera wall leaves little space between full frames on wide windows and laptops', () => {
  for (const [width, height] of [[1920, 900], [2560, 1080], [1600, 846], [1512, 928], [1366, 600], [1024, 714]]) {
    const { cols, rows, cells } = computeLayout(cameras(21, 8), { width, height });
    const ratio = (width / cols) / (height / rows) / (16 / 9);
    assert.ok(1 - Math.min(ratio, 1 / ratio) < 0.03, width + '×' + height);
    const sizes = cells.map(cell => cell.colSpan);
    assert.ok(Math.max(...sizes) <= 2 * Math.min(...sizes));
  }
});

test('four landscape cameras on a phone get the full available width', () => {
  const { cols, rows } = computeLayout(cameras(4), phone);
  assert.deepEqual([cols, rows], [1, 4]);
});

test('all tiles stay inside the grid without overlap as cameras leave and return', () => {
  for (const screen of [desktop, phone, { width: 2560, height: 1080 }, { width: 240, height: 192 }]) {
    for (let count = 1; count <= 21; count++) {
      for (let index = -1; index < count; index++) {
        const { cols, rows, cells } = computeLayout(cameras(count, index), screen);
        assert.equal(cells?.length, count);
        const occupied = new Set();
        for (const { col, row, colSpan, rowSpan } of cells) {
          assert.equal(colSpan, rowSpan);
          assert.ok([col, row, colSpan, rowSpan].every(n => Number.isInteger(n) && n > 0));
          assert.ok(col + colSpan - 1 <= cols && row + rowSpan - 1 <= rows);
          for (let x = col; x < col + colSpan; x++) {
            for (let y = row; y < row + rowSpan; y++) {
              const key = x + ',' + y;
              assert.ok(!occupied.has(key), 'overlap at ' + key);
              occupied.add(key);
            }
          }
        }
        assert.equal(occupied.size, cols * rows);
      }
    }
  }
});

test('an empty wall has no tiles and safe CSS dimensions', () => {
  const { cols, rows, cells } = computeLayout([], desktop);
  assert.deepEqual([cols, rows, cells?.length], [1, 1, 0]);
});
