(function attachDashboardLayout(global) {
  function computeLayout(sources, { width, height }) {
    const count = sources.length;
    if (!count) return { cols: 1, rows: 1, cells: [] };
    const target = Math.max(1, width) / Math.max(1, height) * 9 / 16;
    let best;
    let bestScore = Infinity;

    // Minimize the space between full frames. When two arrangements use
    // almost the same amount of space, prefer similarly sized tiles.
    function consider(cols, rows, sizeRatio, draw) {
      if (sizeRatio > 2) return;
      for (const transpose of [false, true]) {
        const aspect = transpose ? rows / cols : cols / rows;
        const unused = 1 - Math.min(aspect / target, target / aspect);
        const score = unused + 0.02 * (sizeRatio - 1);
        if (score >= bestScore - 1e-8) continue;
        bestScore = score;
        best = { cols, rows, transpose, draw };
      }
    }

    // Two bands can have different numbers of cameras per row. Use a
    // common track count so their edges align, even after transposing.
    for (const lead of [false, true]) {
      const slots = count + (lead ? 3 : 0);
      for (let cols = lead ? 2 : 1; cols <= slots; cols++) {
        for (let rows = lead ? 2 : 1; rows * cols <= slots; rows++) {
          const rest = slots - cols * rows;
          if (!rest) {
            consider(cols, rows, lead ? 2 : 1, add => add(cols, rows, 1, { lead }));
            continue;
          }
          for (let across = 1; across <= rest; across++) {
            if (rest % across || across === cols) continue;
            const sizeRatio = Math.max(lead ? 2 * across : across, cols) / Math.min(across, cols);
            const lowerRows = rest / across;
            consider(cols * across, rows * across + lowerRows * cols, sizeRatio, add => {
              add(cols, rows, across, { lead });
              add(across, lowerRows, cols, { top: rows * across });
            });
          }
        }
      }
    }

    // Subdividing a corner of a square grid adds three (1×1 to 2×2) or
    // five cameras (2×2 to 3×3). The reverse also fits five fewer feeds.
    for (const [from, to] of [[1, 2], [2, 3], [3, 2]]) {
      const size = Math.sqrt(count + from * from - to * to);
      if (!Number.isInteger(size) || size < from) continue;
      consider(size * to, size * to, Math.max(to / from, from / to), add => {
        const offset = (size - from) * to;
        add(size, size, to, { corner: from });
        add(to, to, from, { top: offset, left: offset });
      });
    }

    const cells = [];
    function add(cols, rows, span, { top = 0, left = 0, lead = false, corner = 0 }) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (x >= cols - corner && y >= rows - corner) continue;
          if (lead && x < 2 && y < 2 && (x || y)) continue;
          const size = lead && !x && !y ? 2 * span : span;
          const col = left + x * span + 1;
          const row = top + y * span + 1;
          cells.push({ col: best.transpose ? row : col, row: best.transpose ? col : row, colSpan: size, rowSpan: size });
        }
      }
    }
    best.draw(add);
    cells.sort((a, b) => a.row - b.row || a.col - b.col);
    return { cols: best.transpose ? best.rows : best.cols, rows: best.transpose ? best.cols : best.rows, cells };
  }

  global.KrakowDashboardLayout = { computeLayout };
})(typeof window !== 'undefined' ? window : self);
