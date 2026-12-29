const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PIECES = ['Aria', 'Ballad', 'Canon', 'Dirge', 'Etude'];

/** An old Notes library with unlinked pieces, and an empty song library to move them into. */
function setUp(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-notes-parallel-'));
  const notesDir = path.join(base, 'notes');
  const library = path.join(base, 'songs');
  fs.mkdirSync(notesDir);
  fs.mkdirSync(library);
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const addPiece = (title) => {
    const dir = path.join(notesDir, title);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'piece.json'), JSON.stringify({ title, artist: 'Solo' }));
    fs.writeFileSync(path.join(dir, `${title}.mxl`), `PK ${title}`);
  };
  return { notesDir, library, addPiece, options: { notesDir, songs: [], root: library } };
}

const songFolders = (titles) => titles.map((title) => `Solo - ${title}`);

test('Notes migration: runs at the same time (#2302)', async (t) => {
  const {
    MIGRATION_MARKER,
    confirmNotesMigration,
    migrateNotesPieces,
    migrateNotesPiecesOnce,
    notesMigrationStatus,
  } = require('../dist/plugins/melodiq/services/notesMigration.js');
  const readMarker = (notesDir) =>
    JSON.parse(fs.readFileSync(path.join(notesDir, MIGRATION_MARKER), 'utf-8'));

  await t.test('two runs make one song folder per piece and report no failure', async (t) => {
    const { notesDir, library, addPiece, options } = setUp(t);
    PIECES.forEach(addPiece);
    const [first, second] = await Promise.all([
      migrateNotesPieces(options),
      migrateNotesPieces(options),
    ]);
    assert.deepStrictEqual(fs.readdirSync(library).sort(), songFolders(PIECES));
    assert.deepStrictEqual([first.failed, second.failed], [0, 0]);
    assert.deepStrictEqual([first.migrated, first.skipped], [PIECES.length, 0]);
    assert.deepStrictEqual([second.migrated, second.skipped], [0, PIECES.length]);
    assert.deepStrictEqual(Object.keys(readMarker(notesDir).migrated).sort(), PIECES);
  });

  await t.test('the startup migration skips what a running one has completed', async (t) => {
    const { notesDir, library, addPiece, options } = setUp(t);
    PIECES.forEach(addPiece);
    const [run, startup] = await Promise.all([
      migrateNotesPieces(options),
      migrateNotesPiecesOnce(notesDir),
    ]);
    assert.strictEqual(run.failed, 0);
    assert.strictEqual(startup, null);
    assert.deepStrictEqual(fs.readdirSync(library).sort(), songFolders(PIECES));
  });

  for (const confirmFirst of [false, true]) {
    const order = confirmFirst ? 'before' : 'after';
    await t.test(`a confirmation called ${order} a run keeps the marker complete`, async (t) => {
      const { notesDir, library, addPiece, options } = setUp(t);
      addPiece('Early');
      await migrateNotesPieces(options);
      PIECES.forEach(addPiece);
      const calls = [() => migrateNotesPieces(options), () => confirmNotesMigration(notesDir)];
      if (confirmFirst) calls.reverse();
      await Promise.all(calls.map((call) => call()));

      const marker = readMarker(notesDir);
      assert.deepStrictEqual(Object.keys(marker.migrated).sort(), [...PIECES, 'Early'].sort());
      assert.ok(marker.confirmedAt);
      assert.strictEqual((await notesMigrationStatus(notesDir)).pending, 0);
      // the next run copies nothing again
      assert.strictEqual((await migrateNotesPieces(options)).migrated, 0);
      const all = songFolders([...PIECES, 'Early'].sort());
      assert.deepStrictEqual(fs.readdirSync(library).sort(), all);
    });
  }

  await t.test('a run that throws does not hold up the next one', async (t) => {
    const { library, addPiece, options } = setUp(t);
    addPiece('Aria');
    const broken = {
      get root() {
        throw new Error('no root');
      },
      notesDir: options.notesDir,
    };
    const [failed, next] = await Promise.allSettled([
      migrateNotesPieces(broken),
      migrateNotesPieces(options),
    ]);
    assert.strictEqual(failed.status, 'rejected');
    assert.strictEqual(next.value.migrated, 1);
    assert.deepStrictEqual(fs.readdirSync(library), songFolders(['Aria']));
  });
});
