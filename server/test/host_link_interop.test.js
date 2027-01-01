/**
 * The host link's certificates are hand-written DER. Other software has to read them: OpenSSL here,
 * Go's crypto/x509 in listener/hostcert_test.go (from the fixtures this file keeps honest).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const { selfSignedCertificate } = require('../dist/core/hostLink/certificate');

const hasOpenssl = (() => {
  try {
    execFileSync('openssl', ['version']);
    return true;
  } catch {
    return false;
  }
})();

const newKey = () => crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
const certificate = (key, notAfter) =>
  selfSignedCertificate(key, {
    notBefore: new Date(Date.now() - 24 * 60 * 60 * 1000),
    notAfter: new Date(notAfter),
  });

/** Tags and nesting of a DER value, without the values that differ from certificate to certificate. */
function shape(der) {
  const parts = [];
  for (let at = 0; at < der.length;) {
    const tag = der[at++];
    let length = der[at++];
    if (length & 0x80) {
      let count = length & 0x7f;
      for (length = 0; count > 0; count--) length = length * 256 + der[at++];
    }
    const body = der.subarray(at, at + length);
    at += length;
    parts.push(tag & 0x20 ? [tag, shape(body)] : tag);
  }
  return parts;
}
const rawOf = (pem) => new crypto.X509Certificate(pem).raw;

test('the fixtures Go reads still have the shape of what the server writes', () => {
  for (const [name, notAfter] of [
    ['utctime', '2049-01-01T00:00:00Z'],
    ['generalizedtime', '2060-01-01T00:00:00Z'],
  ]) {
    const file = path.join(__dirname, `../../listener/testdata/host-cert-${name}.pem`);
    assert.deepEqual(
      shape(rawOf(fs.readFileSync(file, 'utf8'))),
      shape(rawOf(certificate(newKey(), notAfter))),
      name,
    );
  }
});

test('openssl reads and verifies the certificate', { skip: !hasOpenssl }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-cert-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const notAfter of ['2049-01-01T00:00:00Z', '2060-01-01T00:00:00Z']) {
    const file = path.join(dir, 'cert.pem');
    fs.writeFileSync(file, certificate(newKey(), notAfter));
    const text = execFileSync('openssl', ['x509', '-in', file, '-noout', '-text']).toString();
    assert.match(text, /Version: 3/);
    assert.match(text, /CN ?= ?nexumia-host/);
    assert.match(text, /CA:FALSE/);
    const verified = execFileSync('openssl', ['verify', '-CAfile', file, '-check_ss_sig', file]);
    assert.match(verified.toString(), /OK/);
  }
});

test('openssl s_client completes a TLS 1.3 handshake with it', { skip: !hasOpenssl }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-cert-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const key = newKey();
  const cert = certificate(key, '2049-01-01T00:00:00Z');
  const pem = key.export({ type: 'pkcs8', format: 'pem' }).toString();
  const file = path.join(dir, 'cert.pem');
  fs.writeFileSync(file, cert);
  const server = https.createServer({ key: pem, cert, minVersion: 'TLSv1.3' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const running = promisify(execFile)('openssl', [
    's_client',
    '-connect',
    `127.0.0.1:${server.address().port}`,
    '-tls1_3',
    '-CAfile',
    file,
    '-verify_return_error',
  ]);
  running.child.stdin.end();
  const { stdout } = await running;
  assert.match(stdout, /TLSv1\.3/);
  assert.match(stdout, /Verify return code: 0 \(ok\)/);
});
