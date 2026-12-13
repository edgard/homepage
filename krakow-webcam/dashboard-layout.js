(function attachDashboardLayout(global) {
  function placeTiles(count, cols, rows, wide) {
    const cells = [];
    let spare = cols * rows - count;
    const lead = spare >= 3;
    if (lead) spare -= 3;

    // Enlarge a short final column or row to fit flush against the rest.
    // For example, four tiles of five tracks each align with five of four.
    const side = spare > 0 && wide;
    const edge = side ? rows : cols;
    const unit = spare ? edge - spare : 1;
    const mainCols = cols - (side ? 1 : 0);
    const mainRows = rows - (spare && !side ? 1 : 0);
    function add(x, y, span) {
      cells.push({ col: x + 1, row: y + 1, colSpan: span, rowSpan: span });
    }

    if (lead) add(0, 0, 2 * unit);
    for (let y = 0; y < mainRows; y++) {
      for (let x = lead && y < 2 ? 2 : 0; x < mainCols; x++) {
        add(x * unit, y * unit, unit);
      }
    }
    const width = mainCols * unit;
    const height = mainRows * unit;
    if (!spare) return { cols: width, rows: height, cells };
    for (let i = 0; i < unit; i++) {
      if (side) add(width, i * edge, edge);
      else add(i * edge, height, edge);
    }
    cells.sort((a, b) => a.row - b.row || a.col - b.col);
    return { cols: side ? width + edge : width, rows: side ? height : height + edge, cells };
  }

  function computeLayout(sources, { width, height }) {
    const count = sources.length;
    if (!count) return { cols: 1, rows: 1, cells: [] };

    // Maximize the size of a complete 16:9 frame in each grid slot.
    let bestWidth = 0;
    let best;
    for (let rows = 1; rows <= count; rows++) {
      const cols = Math.ceil(count / rows);
      const frameWidth = Math.min(Math.max(1, width) / cols, Math.max(1, height) / rows * 16 / 9);
      if (frameWidth > bestWidth) {
        bestWidth = frameWidth;
        best = { cols, rows };
      }
    }
    const wide = width * best.rows * 9 >= height * best.cols * 16;
    return placeTiles(count, best.cols, best.rows, wide);
  }

  global.KrakowDashboardLayout = { computeLayout };
})(typeof window !== 'undefined' ? window : self);
