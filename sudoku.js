(() => {
  'use strict';

  const ALL = 0x1ff;
  const bits = new Uint8Array(ALL + 1);
  for (let i = 1; i <= ALL; i++) bits[i] = bits[i >> 1] + (i & 1);

  // The first nine masks track rows, the next nine columns, then boxes.
  const groups = Array.from({ length: 81 }, (_, i) => [
    Math.floor(i / 9),
    9 + i % 9,
    18 + 3 * Math.floor(i / 27) + Math.floor((i % 9) / 3),
  ]);

  function randomBit(mask) {
    let skip = Math.floor(Math.random() * bits[mask]);
    while (skip-- > 0) mask &= mask - 1;
    return mask & -mask;
  }

  function search(grid, limit, randomize = false) {
    const board = grid.slice();
    const used = new Uint16Array(27);
    for (let i = 0; i < 81; i++) {
      const value = board[i];
      if (value === 0) continue;
      if (!Number.isInteger(value) || value < 1 || value > 9) return { count: 0 };
      const bit = 1 << (value - 1);
      const [row, col, box] = groups[i];
      if ((used[row] | used[col] | used[box]) & bit) return { count: 0 };
      used[row] |= bit;
      used[col] |= bit;
      used[box] |= bit;
    }

    let count = 0;
    let singlesOnly = true;
    function visit() {
      // Fill the most constrained cell first. One candidate is a forced move.
      let index = -1;
      let choices = ALL;
      for (let i = 0; i < 81; i++) {
        if (board[i]) continue;
        const [row, col, box] = groups[i];
        const mask = ALL & ~(used[row] | used[col] | used[box]);
        if (!mask) return false;
        if (index === -1 || bits[mask] < bits[choices]) {
          index = i;
          choices = mask;
          if (bits[mask] === 1) break;
        }
      }
      if (index === -1) return ++count >= limit;
      if (bits[choices] > 1) singlesOnly = false;

      const [row, col, box] = groups[index];
      while (choices) {
        const bit = randomize ? randomBit(choices) : choices & -choices;
        choices ^= bit;
        board[index] = 32 - Math.clz32(bit);
        used[row] |= bit;
        used[col] |= bit;
        used[box] |= bit;
        if (visit()) return true;
        used[row] ^= bit;
        used[col] ^= bit;
        used[box] ^= bit;
        board[index] = 0;
      }
      return false;
    }
    visit();
    return { count, board, singlesOnly };
  }

  function countSolutions(grid, limit = 2) {
    if (grid?.length !== 81 || !Number.isInteger(limit) || limit < 1) return 0;
    return search(grid, limit).count;
  }

  function shuffledIndices(length) {
    const indices = Array.from({ length }, (_, i) => i);
    for (let i = length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices;
  }

  function generate(level = 'medium') {
    const easy = level === 'easy';
    const hard = level === 'hard';
    const target = (easy ? 41 : hard ? 27 : 33) + Math.floor(Math.random() * 4);
    const solution = search(Array(81).fill(0), 1, true).board;
    let best;
    for (let attempt = 0; attempt < 6; attempt++) {
      const puzzle = solution.slice();
      let clues = 81;
      let singlesOnly = true;

      function remove(i, j = i) {
        puzzle[i] = puzzle[j] = 0;
        const result = search(puzzle, 2);
        const allColorsRemain = puzzle.includes(solution[i]) && puzzle.includes(solution[j]);
        if (allColorsRemain && result.count === 1 && (!easy || result.singlesOnly)) {
          clues -= i === j ? 1 : 2;
          singlesOnly = result.singlesOnly;
        } else {
          puzzle[i] = solution[i];
          puzzle[j] = solution[j];
        }
      }

      // Prefer 180-degree symmetry. Remove individual clues if pairs run out.
      if (target % 2 === 0) remove(40);
      for (const i of shuffledIndices(40)) {
        if (clues <= target) break;
        remove(i, 80 - i);
      }
      if (clues > target) {
        for (const i of shuffledIndices(81)) {
          if (clues <= target) break;
          if (puzzle[i]) remove(i);
        }
      }
      if (!best || clues < best.clues) best = { puzzle, clues };
      if (clues === target && (!hard || !singlesOnly)) return { puzzle, solution };
    }
    return { puzzle: best.puzzle, solution };
  }

  const Sudoku = { generate, countSolutions };
  globalThis.Sudoku = Sudoku;
  if (typeof module !== 'undefined' && module.exports) module.exports = Sudoku;
})();
