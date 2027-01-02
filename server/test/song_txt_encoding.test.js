const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { parseSongFile } = require('../dist/plugins/melodiq/services/scanner.js');
const { updateSongTxt } = require('../dist/plugins/melodiq/services/songTxtFile.js');
const { alignSongTxt } = require('../dist/plugins/melodiq/services/lyricsAlignment.js');
const { setHeaders } = require('../dist/plugins/melodiq/services/ultrastarTxt.js');

const TXT =
  '#TITLE:Männer sind Schweine\r\n#ARTIST:Die Ärzte\r\n#MP3:Die Ärzte - Männer.mp3\r\n' +
  '#BPM:100\r\n: 0 4 60 für\r\nE\r\n';
const BOM = '\uFEFF';
const withVideo = (now) => setHeaders(now, { VIDEO: 'clip.mp4' });

/** A song folder with its recording and the `.txt` of these bytes. */
function songFolder(t, bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-encoding-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const txt = path.join(dir, 'song.txt');
  const audio = path.join(dir, 'Die Ärzte - Männer.mp3');
  fs.writeFileSync(txt, bytes);
  fs.writeFileSync(audio, 'mix');
  return { txt, audio, read: () => fs.readFileSync(txt, 'utf-8') };
}

for (const [name, bytes] of [
  ['Windows-1252', Buffer.from(TXT, 'latin1')],
  ['UTF-8', Buffer.from(TXT)],
  ['UTF-8 with BOM', Buffer.from(BOM + TXT)],
]) {
  test(`a song text in ${name} shows its umlauts and finds its recording (#2604)`, async (t) => {
    const { txt, audio } = songFolder(t, bytes);
    const song = await parseSongFile(txt);
    assert.strictEqual(song.title, 'Männer sind Schweine');
    assert.strictEqual(song.artist, 'Die Ärzte');
    assert.strictEqual(song.audio, audio);
    assert.strictEqual(song.txtContent, TXT);
  });
}

test('a change keeps the umlauts of a Windows-1252 text, now as UTF-8 (#2604)', async (t) => {
  const { txt, read } = songFolder(t, Buffer.from(TXT, 'latin1'));
  await updateSongTxt(txt, withVideo);
  assert.strictEqual(read(), withVideo(TXT));
});

test('a change leaves a UTF-8 text as it is, with its byte order mark (#2604)', async (t) => {
  const plain = songFolder(t, TXT);
  await updateSongTxt(plain.txt, withVideo);
  assert.strictEqual(plain.read(), withVideo(TXT));
  const marked = songFolder(t, BOM + TXT);
  await updateSongTxt(marked.txt, withVideo);
  assert.strictEqual(marked.read(), BOM + withVideo(TXT));
});

test('the characters Windows-1252 has and Latin-1 has not are read (#2604)', async (t) => {
  // ’ and … are usual in lyrics
  const bytes = Buffer.concat([
    Buffer.from('#TITLE:Don'),
    Buffer.from([0x92]),
    Buffer.from('t'),
    Buffer.from([0x85]),
    Buffer.from('\n#ARTIST:A\nE\n'),
  ]);
  const { txt } = songFolder(t, bytes);
  assert.strictEqual((await parseSongFile(txt)).title, 'Don’t…');
});

test('a text that names its encoding says UTF8 once it is written (#2604)', async (t) => {
  const named = (value) => TXT.replace('#BPM', `#ENCODING:${value}\r\n#BPM`);
  const western = songFolder(t, Buffer.from(named('CP1252'), 'latin1'));
  await updateSongTxt(western.txt, withVideo);
  assert.strictEqual(western.read(), withVideo(named('UTF8')));

  // "Żółć" in Windows-1250, which only the header tells
  const polish = Buffer.concat([
    Buffer.from('#ENCODING:CP1250\n#TITLE:'),
    Buffer.from([0xaf, 0xf3, 0xb3, 0xe6]),
    Buffer.from('\n#ARTIST:A\nE\n'),
  ]);
  const central = songFolder(t, polish);
  assert.strictEqual((await parseSongFile(central.txt)).title, 'Żółć');
  await updateSongTxt(central.txt, (now) => now);
  assert.strictEqual(central.read(), '#ENCODING:UTF8\n#TITLE:Żółć\n#ARTIST:A\nE\n');
});

test('an AI sync of a Windows-1252 text keeps its umlauts (#2604)', async (t) => {
  const { txt, audio, read } = songFolder(t, Buffer.from(TXT, 'latin1'));
  await alignSongTxt(txt, audio, async (copy) => {
    const now = fs.readFileSync(copy, 'utf-8');
    assert.strictEqual(now, TXT);
    fs.writeFileSync(copy, now.replace(': 0 4', ': 2 4'));
  });
  assert.match(read(), /^: 2 4 60 für/m);
  assert.match(read(), /^#ARTIST:Die Ärzte/m);
});
