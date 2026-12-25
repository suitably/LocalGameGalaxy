import test from 'node:test';
import assert from 'node:assert/strict';
import { findCrossGameImports } from './cross-game.mjs';

const GAMES = ['wordle', 'sudoku', 'kniffel', 'qwixx', 'cards'];
const targets = (source, file = 'src/games/wordle/probe.ts') =>
  findCrossGameImports(file, source, GAMES).map((v) => v.targetGame);

test('finds static, side-effect, dynamic, multi-line and re-export imports of another game', () => {
  assert.deepEqual(targets("export const l = () => import('../sudoku/logic/types');"), ['sudoku']);
  assert.deepEqual(targets("import '../sudoku/index';"), ['sudoku']);
  assert.deepEqual(targets("import x from\n  '../kniffel/index';"), ['kniffel']);
  assert.deepEqual(targets("export { a } from '../qwixx';"), ['qwixx']);
  assert.deepEqual(targets("import a from '@/games/qwixx/a';"), ['qwixx']);
  assert.deepEqual(targets("import a from 'src/games/qwixx/a';"), ['qwixx']);
});

test('accepts the own game, shared code and folders that merely share a game id', () => {
  assert.deepEqual(targets("import a from './logic/a';"), []);
  assert.deepEqual(targets("import a from '../wordle/a';"), []);
  assert.deepEqual(targets("import a from '../../modules/playing-cards';"), []);
  assert.deepEqual(targets("import a from './cards/Card';"), []);
  assert.deepEqual(targets("import a from '../cards/Card';", 'src/games/wordle/ui/a.tsx'), []);
  assert.deepEqual(targets("// import '../sudoku';"), []);
  assert.deepEqual(targets("import a from '../sudoku';", 'src/components/a.ts'), []);
});

test('reports the line of the specifier', () => {
  const [hit] = findCrossGameImports('src/games/wordle/a.ts', "\n\nimport '../sudoku';\n", GAMES);
  assert.equal(hit.line, 3);
});
