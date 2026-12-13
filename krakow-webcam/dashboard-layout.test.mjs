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

test('standard landscape pages use evenly sized tiles in source order', () => {
  for (const [count, columns, rows] of [[4, 2, 2], [6, 3, 2], [9, 3, 3], [12, 4, 3], [20, 5, 4]]) {
    const wall = computeLayout(cameras(count), desktop);
    assert.deepEqual([wall.cols, wall.rows], [columns, rows]);
    assert.equal(wall.cells?.length, count);
    wall.cells.forEach(({ col, row, colSpan, rowSpan }, i) => {
      assert.deepEqual([col, row, colSpan, rowSpan], [i % columns + 1, Math.floor(i / columns) + 1, 1, 1]);
    });
  }
});

test('the portrait camera gets the spare slot in a 19-camera wall, even when pinned or last', () => {
  for (const index of [0, 8, 18]) {
    const { cols, rows, cells } = computeLayout(cameras(19, index), desktop);
    assert.deepEqual([cols, rows], [5, 4]);
    assert.equal(cells[index].rowSpan, 2);
    assert.equal(cells[index].colSpan, 1);
    if (index === 0) assert.deepEqual([cells[0].col, cells[0].row], [1, 1]);
  }
});

test('a portrait beside a pinned camera leaves the pin in the first position', () => {
  const { cells } = computeLayout(cameras(19, 1), desktop);
  assert.deepEqual([cells[0].col, cells[0].row], [1, 1]);
  assert.deepEqual([cells[1].col, cells[1].row], [2, 1]);
});

test('the 21-camera desktop wall enlarges the lead view without cropping landscapes into strips', () => {
  const { cols, rows, cells } = computeLayout(cameras(21, 8), desktop);
  assert.deepEqual([cols, rows], [5, 5]);
  assert.deepEqual({ ...cells[0] }, { col: 1, row: 1, colSpan: 2, rowSpan: 2 });
  assert.deepEqual({ ...cells[8] }, { col: 2, row: 3, colSpan: 1, rowSpan: 2 });
  assert.ok(cells.every(({ colSpan, rowSpan }, i) => i === 8 || colSpan === rowSpan));
});

test('pinning the portrait first keeps it tall and in the lead position', () => {
  const { cells } = computeLayout(cameras(21, 0), desktop);
  assert.deepEqual({ ...cells[0] }, { col: 1, row: 1, colSpan: 1, rowSpan: 2 });
});

test('four landscape cameras on a phone get the full available width', () => {
  const { cols, rows } = computeLayout(cameras(4), phone);
  assert.deepEqual([cols, rows], [1, 4]);
});

test('every tile occupies distinct, complete CSS grid tracks as cameras leave and return', () => {
  for (const screen of [desktop, phone, { width: 2560, height: 1080 }, { width: 240, height: 192 }]) {
    for (let count = 1; count <= 21; count++) {
      for (let index = -1; index < count; index++) {
        const { cols, rows, cells } = computeLayout(cameras(count, index), screen);
        assert.equal(cells?.length, count);
        const occupied = new Set();
        for (const { col, row, colSpan, rowSpan } of cells) {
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
