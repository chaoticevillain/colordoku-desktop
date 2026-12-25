const { test } = require('node:test');
const assert = require('node:assert/strict');
const Sudoku = require('../sudoku.js');
const Palette = require('../palette.js');

// Keep generated cases repeatable across runs.
function seedRandom(t) {
  let seed = 42;
  t.mock.method(Math, 'random', () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
}

const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const cells = Array.from({ length: 81 }, (_, i) => i);
const units = cells.slice(0, 9).flatMap(n => [
  cells.filter(i => Math.floor(i / 9) === n),
  cells.filter(i => i % 9 === n),
  cells.filter(i => 3 * Math.floor(i / 27) + Math.floor(i % 9 / 3) === n),
]);
const peers = cells.map(i => [...new Set(units.filter(unit => unit.includes(i)).flat())]);

// Independent solver using sets instead of the generator's bit masks.
function count(board) {
  let index, choices;
  for (const i of cells) {
    if (board[i]) continue;
    const used = new Set(peers[i].map(j => board[j]));
    const options = digits.filter(n => !used.has(n));
    if (!options.length) return 0;
    if (!choices || options.length < choices.length) {
      index = i;
      choices = options;
      if (choices.length === 1) break;
    }
  }
  if (!choices) return 1;
  let total = 0;
  for (const value of choices) {
    board[index] = value;
    total += count(board);
    board[index] = 0;
    if (total >= 2) break;
  }
  return total;
}

for (const [level, min, max] of [['easy', 41, 44], ['medium', 33, 36], ['hard', 27, 30]]) {
  test(`${level} puzzles have all nine colors and one valid solution`, t => {
    seedRandom(t);
    for (let i = 0; i < 12; i++) {
      const { puzzle, solution } = Sudoku.generate(level);
      assert.equal(puzzle.length, 81);
      assert.equal(solution.length, 81);
      for (const unit of units) assert.deepEqual(unit.map(j => solution[j]).sort(), digits);
      assert.ok(puzzle.every((value, j) => value === 0 || value === solution[j]));
      assert.ok(digits.every(n => puzzle.includes(n)));
      const clues = puzzle.filter(Boolean).length;
      assert.ok(clues >= min && clues <= max, `${clues} clues`);
      assert.equal(count(puzzle.slice()), 1);
      assert.equal(Sudoku.countSolutions(puzzle), 1);
    }
  });
}

test('solution counting rejects invalid grids and respects the limit', () => {
  const empty = Array(81).fill(0);
  assert.equal(Sudoku.countSolutions([]), 0);
  for (const value of [10, -1, 1.5, '1']) assert.equal(Sudoku.countSolutions(empty.with(0, value)), 0);
  for (const i of [8, 72, 10]) assert.equal(Sudoku.countSolutions(empty.with(0, 1).with(i, 1)), 0);
  assert.equal(Sudoku.countSolutions(empty, 0), 0);
  assert.equal(Sudoku.countSolutions(empty), 2);
  assert.equal(Sudoku.countSolutions(empty, 3), 3);
  assert.deepEqual(empty, Array(81).fill(0));
});

test('palettes vary and keep all nine colors perceptually distinct', t => {
  seedRandom(t);
  assert.ok(Palette.distance('#f07e4e', '#f07e50') < 14);
  const palettes = new Set();
  for (let i = 0; i < 100; i++) {
    const colors = Palette.generate();
    assert.equal(colors.length, 9);
    assert.equal(new Set(colors).size, 9);
    for (const color of colors) assert.match(color, /^#[0-9a-f]{6}$/i);
    colors.forEach((color, j) => {
      for (const other of colors.slice(j + 1)) assert.ok(Palette.distance(color, other) >= 14);
    });
    palettes.add(colors.slice().sort().join(''));
  }
  assert.ok(palettes.size > 1);
});
