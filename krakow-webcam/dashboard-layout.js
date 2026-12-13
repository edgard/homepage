(function attachDashboardLayout(global) {
  function placeTiles(count, portrait, cols, rows) {
    // At most one spare cell per row. Give the first one to a tall camera
    // and share any others between rows so the last tile never fills a strip.
    let spare = cols * rows - count;
    const tall = spare > 0 && portrait >= 0;
    const tallRow = Math.min(Math.floor(portrait / cols) + 1, rows - 1);
    const tallCol = Math.min(cols, portrait - (tallRow - 1) * cols + 1);
    if (tall) spare--;

    const cells = [];
    for (let row = 1; row <= rows; row++) {
      const occupied = tall && (row === tallRow || row === tallRow + 1);
      const wide = !occupied && spare > 0;
      if (wide) spare--;
      for (let col = 1; col <= cols;) {
        if (occupied && col === tallCol) {
          col++;
          continue;
        }
        const colSpan = wide && col === 1 ? 2 : 1;
        cells.push({ col, row, colSpan, rowSpan: 1 });
        col += colSpan;
      }
    }
    if (tall) cells.splice(portrait, 0, { col: tallCol, row: tallRow, colSpan: 1, rowSpan: 2 });
    return cells;
  }

  function computeLayout(sources, { width, height }) {
    const count = sources.length;
    if (!count) return { cols: 1, rows: 1, cells: [] };

    const portrait = sources.findIndex(source => source.isVertical);
    const maxRows = count + (portrait >= 0 && count > 1 ? 1 : 0);
    const aspect = Math.max(width, 1) / Math.max(height, 1);
    let best;
    let bestScore = Infinity;

    for (let rows = 1; rows <= maxRows; rows++) {
      const cols = Math.ceil(count / rows);
      const cells = placeTiles(count, portrait, cols, rows);
      // Score the actual tile shapes. A squared log treats cropping by the
      // same factor horizontally and vertically alike, penalizing outliers.
      let score = 0;
      cells.forEach(({ colSpan, rowSpan }, i) => {
        const target = sources[i].isVertical ? 9 / 16 : 16 / 9;
        const ratio = aspect * rows * colSpan / (cols * rowSpan);
        score += Math.log(ratio / target) ** 2;
      });
      if (score < bestScore - 1e-8) {
        best = { cols, rows, cells };
        bestScore = score;
      }
    }
    return best;
  }

  global.KrakowDashboardLayout = { computeLayout };
})(typeof window !== 'undefined' ? window : self);
