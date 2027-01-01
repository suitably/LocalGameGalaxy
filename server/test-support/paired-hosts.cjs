// Pairing for tests in which this process is one host and calls another one over its TLS port.
const net = require('node:net');

const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

/** This process's side of a pairing, with its identity and trust store in `stateDir`. */
function pairingOf(stateDir) {
  const { GrantStore } = require('../dist/plugins/share/grants.js');
  const { HostPairing } = require('../dist/plugins/share/pairing.js');
  const { TrustStore } = require('../dist/core/hostLink/trustStore.js');
  const { loadHostIdentity } = require('../dist/core/hostLink/identity.js');
  return new HostPairing(new GrantStore(() => stateDir), new TrustStore(() => stateDir), () => ({
    port: 1,
    fingerprint: loadHostIdentity(stateDir).fingerprint,
  }));
}

/**
 * Pairs `manager` (state in `stateDir`) with the server on `port`, whose owner calls go through
 * `owner(route, method, body)`; the check code is confirmed there. Returns that grant.
 */
async function pairHosts({ manager, stateDir, owner, port }) {
  const { code } = await owner('/api/share/open', 'POST', { remember: true });
  const pairing = pairingOf(stateDir);
  await manager.connect(`127.0.0.1:${port}`, code, pairing, true);
  manager.disconnect();
  const { grants } = await owner('/api/share/grants');
  const grant = grants.find((g) => g.link?.state === 'pending');
  if (!grant) throw new Error(`no pairing waits: ${JSON.stringify(grants)}`);
  await owner(`/api/share/grants/${grant.id}/confirm`, 'POST', { check: grant.link.check });
  // the same code stands on this side, and its user confirms it here too
  for (const host of manager.hosts.list()) {
    const link = pairing.status('host', host.id);
    if (link.state === 'pending') await pairing.confirmHost(host.id, link.check);
  }
  return grant;
}

module.exports = { freePort, pairingOf, pairHosts };
