// The Android app's backup rules (#1478): the WebView storage holds the server token and the GitHub
// token, so no app data goes into the cloud backup; a direct transfer to a new phone keeps everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const MAIN = new URL('../../android/app/src/main/', import.meta.url);

/** A file without its XML comments, so that a rule that is commented out does not count. */
const read = (file) =>
  readFileSync(new URL(file, MAIN), 'utf8')
    .split('<!--')
    .map((part, i) => (i === 0 ? part : part.split('-->').slice(1).join('-->')))
    .join('');

/** Every storage area Android backs up on its own; one that is not named would be copied. */
const DOMAINS = [
  'database',
  'device_database',
  'device_file',
  'device_root',
  'device_sharedpref',
  'external',
  'file',
  'root',
  'sharedpref',
];

/** The rules of a file as `{ kind, domain, path, requireFlags }`. */
function rules(xml) {
  return [...xml.matchAll(/<(include|exclude)\s([^>]*)\/>/g)].map(([, kind, attributes]) => ({
    kind,
    ...Object.fromEntries([...attributes.matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, v])),
  }));
}

const sorted = (list) => list.toSorted((a, b) => a.domain.localeCompare(b.domain));
const excludeAll = DOMAINS.map((domain) => ({ kind: 'exclude', domain, path: '.' }));

test('the manifest names the backup rules for every Android version', () => {
  const manifest = read('AndroidManifest.xml');
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);
});

test('Android 12+: nothing in the cloud backup, a direct transfer is not restricted', () => {
  const xml = read('res/xml/data_extraction_rules.xml');
  const cloud = xml.match(/<cloud-backup>([\s\S]*)<\/cloud-backup>/)?.[1] ?? '';
  assert.deepEqual(sorted(rules(cloud)), excludeAll);
  assert.equal(rules(xml).length, DOMAINS.length, 'no rule outside cloud-backup');
});

test('Android 9 to 11: app data only with a direct transfer', () => {
  assert.deepEqual(
    sorted(rules(read('res/xml-v28/backup_rules.xml'))),
    DOMAINS.map((domain) => ({
      kind: 'include',
      domain,
      path: '.',
      requireFlags: 'deviceToDeviceTransfer',
    })),
  );
});

test('Android 8, which knows no such flag: no app data at all', () => {
  assert.deepEqual(sorted(rules(read('res/xml/backup_rules.xml'))), excludeAll);
});
