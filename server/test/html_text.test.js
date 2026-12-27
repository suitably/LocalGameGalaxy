const test = require('node:test');
const assert = require('node:assert');
const { htmlToText } = require('../dist/plugins/melodiq/services/htmlText.js');
const { parseUsdbSearch } = require('../dist/plugins/melodiq/services/usdbHtml.js');

test('htmlToText', async (t) => {
  await t.test('removes tags and decodes the known entities', () => {
    assert.strictEqual(
      htmlToText(' <b>AC&amp;DC</b>&nbsp;&quot;Live&quot; &#39;92 '),
      'AC&DC "Live" \'92',
    );
  });

  await t.test('leaves no tag behind for nested or broken markup', () => {
    assert.strictEqual(htmlToText('<scr<b>ipt>alert(1)</scr<i>ipt>'), 'ipt>alert(1)ipt>');
    assert.strictEqual(htmlToText('a<<<b>b>b>c'), 'ab>b>c');
    for (const input of ['<<b>i>x', '<a<b>c>d<e>', '<<<>>>', '<b><i>x</i></b>']) {
      assert.doesNotMatch(htmlToText(input), /<[^>]+>/);
    }
  });

  await t.test('decodes each entity once', () => {
    assert.strictEqual(htmlToText('&amp;lt;b&amp;gt;'), '&lt;b&gt;');
    assert.strictEqual(htmlToText('&amp;amp;'), '&amp;');
    assert.strictEqual(htmlToText('1 &lt; 2 &amp; 3 &gt; 2'), '1 < 2 & 3 > 2');
  });

  await t.test('leaves unknown entities and plain text alone', () => {
    assert.strictEqual(htmlToText('caf&eacute; & more'), 'caf&eacute; & more');
  });
});

test('parseUsdbSearch decodes cell text once', () => {
  const html =
    '<table><tr class="list" data-songid="123">' +
    '<td><b>Tom</b> &amp;amp; Jerry</td>' +
    '<td><a href="?link=detail&id=123">Song &lt;live&gt;</a></td>' +
    '<td>Pop</td><td>1999</td>' +
    '</tr></table>';
  const { songs } = parseUsdbSearch(html);
  assert.strictEqual(songs.length, 1);
  assert.strictEqual(songs[0].usdbId, '123');
  assert.strictEqual(songs[0].artist, 'Tom &amp; Jerry');
  assert.strictEqual(songs[0].title, 'Song <live>');
  assert.strictEqual(songs[0].genre, 'Pop');
});
