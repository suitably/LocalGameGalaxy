const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.resolve(__dirname, '../src/scripts/align_lyrics.py');

// Stands in for the real package: "transcribes" the words in `WORDS` without a model or audio and
// prints the language it is asked for. `tokenizer` is an excerpt of openai-whisper's tables; like the
// real `base` model this one knows all of its languages but the last.
const WHISPER_STUB = `
import json, os

class tokenizer:
    LANGUAGES = {'en': 'english', 'zh': 'chinese', 'de': 'german', 'tr': 'turkish', 'yue': 'cantonese'}
    TO_LANGUAGE_CODE = {**{name: code for code, name in LANGUAGES.items()}, 'mandarin': 'zh'}

class Model:
    num_languages = 4

def load_model(*args, **kwargs):
    return Model()

def load_audio(path):
    return None

def transcribe(model, audio, **kwargs):
    print('asked for', kwargs['language'])
    return {'segments': [{'words': json.loads(os.environ['WORDS'])}], 'language': kwargs['language'] or 'tr'}
`;

const HEADERS = ['#TITLE:Söng', '#ARTIST:Band', '#MP3:s.mp3', '#BPM:300'];
const word = (text, start, end) => ({ text, start, end });

test('align_lyrics.py with a stub for whisper_timestamped', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-aligner-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.writeFileSync(path.join(tmp, 'whisper_timestamped.py'), WHISPER_STUB);
  const txtPath = path.join(tmp, 's.txt');
  const audioPath = path.join(tmp, 's.mp3');
  fs.writeFileSync(audioPath, 'x');

  /** Runs the script on a `.txt` with these lines; `lines` are those of the file afterwards. */
  const align = (txtLines, words) => {
    fs.writeFileSync(txtPath, txtLines.join('\n'));
    const { status, stdout, stderr } = spawnSync('python3', ['-B', SCRIPT, txtPath, audioPath], {
      encoding: 'utf-8',
      env: { ...process.env, PYTHONPATH: tmp, WORDS: JSON.stringify(words) },
    });
    const lines = fs.readFileSync(txtPath, 'utf-8').split('\n');
    return { status, output: `${stdout}${stderr}`, lines };
  };

  // #BPM:300 is 20 beats per second
  await t.test('a song without notes gets the transcribed words as notes (#1323)', () => {
    const { status, output, lines } = align(
      [...HEADERS, '#GAP:500', 'E'],
      [word('Grüße', 1, 1.5), word(' an', 1.5, 1.7), word('...', 1.7, 1.8), word('alle', 4, 4.5)],
    );
    assert.strictEqual(status, 0, output);
    assert.deepStrictEqual(lines, [
      ...HEADERS,
      '#GAP:0',
      ': 20 10 10  Grüße',
      ': 30 4 10  an',
      '- 36',
      ': 80 10 10  alle',
      'E',
      '',
    ]);
  });

  await t.test('generated notes do not overlap when words are shorter than a beat', () => {
    const { status, output, lines } = align(
      [...HEADERS, '#GAP:0', 'E'],
      [word('a', 1, 1.01), word('b', 1.01, 1.02), word('c', 1.02, 1.5)],
    );
    assert.strictEqual(status, 0, output);
    assert.deepStrictEqual(
      lines.filter((l) => l.startsWith(':')),
      [': 20 1 10  a', ': 21 1 10  b', ': 22 8 10  c'],
    );
  });

  await t.test('generated notes can be synced again', () => {
    const words = [word('one', 1, 1.5), word('two', 1.5, 2), word('three', 4, 4.5)];
    const first = align([...HEADERS, '#GAP:0', 'E'], words);
    const second = align(first.lines, words);
    assert.strictEqual(second.status, 0, second.output);
    assert.match(second.output, /Found 3 words/);
  });

  await t.test('a song without notes stays as it is when only noise is heard', () => {
    const txt = [...HEADERS, '#GAP:500', 'E'];
    const { status, lines } = align(txt, [word('...', 1, 2)]);
    assert.strictEqual(status, 1);
    assert.deepStrictEqual(lines, txt);
  });

  await t.test('a song with notes keeps its lyrics and gets the heard times', () => {
    const { status, output, lines } = align(
      [...HEADERS, '#GAP:0', 'P1', ': 0 4 60 one', '* 4 4 62  two', '- 8', ': 10 4 64  three', 'E'],
      [word('one', 1, 1.2), word('two', 1.2, 1.4), word('three', 1.4, 1.6)],
    );
    assert.strictEqual(status, 0, output);
    assert.deepStrictEqual(lines, [
      ...HEADERS,
      '#GAP:0',
      'P1',
      ': 20 4 60 one',
      '* 24 4 62  two',
      '- 28',
      ': 28 4 64  three',
      'E',
      '',
    ]);
  });

  /** The language Whisper is asked for with this `#LANGUAGE` line, `None` when it has to detect it. */
  const askedFor = (languageLine) => {
    const header = languageLine === null ? [] : [languageLine];
    const { status, output } = align([...HEADERS, ...header, 'E'], [word('one', 1, 1.5)]);
    assert.strictEqual(status, 0, output);
    return { language: /^asked for (.*)$/m.exec(output)?.[1].trim(), output };
  };

  await t.test(
    'Whisper detects the language when #LANGUAGE does not name a known one (#1344)',
    () => {
      // `yue` is in the table, but the model does not know it
      for (const line of [
        null,
        '#LANGUAGE:',
        '#LANGUAGE:Klingon',
        '#LANGUAGE:xx',
        '#LANGUAGE:Cantonese',
      ]) {
        const { language, output } = askedFor(line);
        assert.strictEqual(language, 'None', `${line}: ${output}`);
        assert.match(output, /Detected language: tr/);
      }
    },
  );

  await t.test('Whisper gets the first known language of #LANGUAGE (#1344)', () => {
    const cases = {
      German: 'de',
      ' TURKISH ': 'tr',
      de: 'de',
      Mandarin: 'zh',
      'German, English': 'de',
      'Klingon / English': 'en',
      'Chinese (Mandarin)': 'zh',
      'de-AT': 'de',
    };
    for (const [value, code] of Object.entries(cases)) {
      const { language, output } = askedFor(`#LANGUAGE:${value}`);
      assert.strictEqual(language, code, `${value}: ${output}`);
      assert.doesNotMatch(output, /Detected language/);
    }
  });
});
