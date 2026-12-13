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

test('the 21-camera wall fills the right edge on desktops and the bottom edge on laptops', () => {
  for (const [screen, columns, rows] of [[desktop, 21, 20], [{ width: 1512, height: 928 }, 20, 21]]) {
    const grid = computeLayout(cameras(21, 8), screen);
    assert.deepEqual([grid.cols, grid.rows], [columns, rows]);
    assert.deepEqual({ ...grid.cells[0] }, { col: 1, row: 1, colSpan: 8, rowSpan: 8 });
    assert.equal(grid.cells.filter(cell => cell.colSpan === 5).length, 4);
    assert.equal(grid.cells[8].rowSpan, 4);
  }
});

test('ultrawide screens fit 21 cameras without stretching any individual tile', () => {
  const { cols, rows, cells } = computeLayout(cameras(21, 8), { width: 2560, height: 1080 });
  assert.deepEqual([cols, rows], [6, 4]);
  assert.ok(cells.every(({ colSpan, rowSpan }) => colSpan === rowSpan));
  assert.equal(cells.reduce((used, cell) => used + cell.colSpan * cell.rowSpan, 0), 24);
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
