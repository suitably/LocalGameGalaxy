const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getLocalIp } = require('../dist/utils/lanInterface.js');

const entry = (address, extra) => ({ address, family: 'IPv4', internal: false, ...extra });

/** A folder like `/sys/class/net` (`add`) and a file like `/proc/net/route` (`route`). */
function fakeSystem(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-net-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const routeTable = path.join(dir, 'route');
  const sys = path.join(dir, 'sys');
  fs.mkdirSync(sys);
  return {
    add(name, type, uevent, device) {
      fs.mkdirSync(path.join(sys, name));
      fs.writeFileSync(path.join(sys, name, 'type'), `${type}\n`);
      fs.writeFileSync(path.join(sys, name, 'uevent'), uevent);
      if (device) fs.mkdirSync(path.join(sys, name, 'device'));
    },
    route(...defaults) {
      const rows = defaults.map(
        ([name, metric]) => `${name}\t00000000\t0101A8C0\t0003\t0\t0\t${metric}\t00000000\t0\t0\t0`,
      );
      const head = 'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU';
      const lan = 'eth9\t0001A8C0\t00000000\t0001\t0\t0\t1\t00FFFFFF\t0\t0\t0';
      fs.writeFileSync(routeTable, [head, lan, ...rows].join('\n'));
    },
    /** The address chosen from `{ name: address }`. */
    choose: (addresses) =>
      getLocalIp(
        Object.fromEntries(Object.entries(addresses).map(([name, ip]) => [name, [entry(ip)]])),
        sys,
        routeTable,
      ),
  };
}

test('the address for the other devices in the room (#1808)', (t) => {
  const system = fakeSystem(t);
  const wifi = { wlan0: '192.168.1.20' };
  const hotspot = { ap0: '192.168.43.1' };
  const cable = { eth0: '192.168.1.30' };
  const mobile = { rmnet0: '10.20.30.40' };
  const docker = { docker0: '172.17.0.1' };
  const vpn = { wg0: '10.8.0.2' };
  for (const [name, addresses, defaultName, expected] of [
    ['hotspot only', hotspot, null, hotspot.ap0],
    ['hotspot with mobile data', { ...mobile, ...hotspot }, 'rmnet0', hotspot.ap0],
    ['Wi-Fi with mobile data', { ...mobile, ...wifi }, 'wlan0', wifi.wlan0],
    ['Wi-Fi and own hotspot', { ...wifi, ...hotspot }, 'wlan0', hotspot.ap0],
    ['Docker bridge listed first', { ...docker, ...cable }, 'eth0', cable.eth0],
    ['VPN as default route', { ...vpn, ...wifi }, 'wg0', wifi.wlan0],
    ['two cables', { ...cable, eth1: '10.0.0.5' }, 'eth1', '10.0.0.5'],
    ['only a public address', { eth0: '203.0.113.7' }, 'eth0', '203.0.113.7'],
    ['public address, route unknown', { eth0: '203.0.113.7' }, null, '203.0.113.7'],
    ['only mobile data', mobile, 'rmnet0', 'localhost'],
    ['only a Docker bridge', docker, null, 'localhost'],
    ['offline', {}, null, 'localhost'],
  ]) {
    system.route(...(defaultName ? [[defaultName, 100]] : []));
    assert.strictEqual(system.choose(addresses), expected, name);
  }
});

test('interface kinds from /sys/class/net decide before the name (#1808)', (t) => {
  const system = fakeSystem(t);
  system.route();
  system.add('net0', 1, 'DEVTYPE=wlan\nINTERFACE=net0\n', true);
  system.add('net1', 1, 'INTERFACE=net1\n', true);
  system.add('br0', 1, 'DEVTYPE=bridge\nINTERFACE=br0\n', false);
  system.add('net3', 1, 'DEVTYPE=wwan\nINTERFACE=net3\n', true);
  system.add('net4', 65534, 'INTERFACE=net4\n', false);
  const all = {
    net4: '10.0.0.4',
    net3: '10.0.0.3',
    br0: '10.0.0.2',
    net1: '10.0.0.1',
    net0: '10.0.0.9',
  };
  assert.strictEqual(system.choose(all), all.net0, 'Wi-Fi first');
  const { net0: _wifi, ...noWifi } = all;
  assert.strictEqual(system.choose(noWifi), all.net1, 'then a cable');
  const { net1: _cable, ...noCable } = noWifi;
  assert.strictEqual(system.choose(noCable), all.br0, 'then a bridge that carries the LAN');
  const { br0: _bridge, ...remote } = noCable;
  assert.strictEqual(system.choose(remote), 'localhost', 'never a modem or tunnel');
  system.add('eth0', 1, 'INTERFACE=eth0\n', false);
  system.route(['eth0', 0]);
  assert.strictEqual(system.choose({ eth0: '172.17.0.2' }), '172.17.0.2', 'inside a container');
});

test('without /sys/class/net the name decides (#1808)', (t) => {
  const system = fakeSystem(t);
  system.route();
  const address = '192.168.1.9';
  for (const name of ['Wi-Fi', 'WLAN', 'wlp3s0']) {
    assert.strictEqual(system.choose({ eth0: '10.0.0.1', [name]: address }), address, name);
  }
  for (const name of ['en0', 'Ethernet']) {
    assert.strictEqual(system.choose({ [name]: address }), address, name);
    assert.strictEqual(system.choose({ [name]: address, wlan0: '10.0.0.1' }), '10.0.0.1', name);
  }
  for (const name of [
    'utun3',
    'rmnet_data0',
    'OpenVPN TAP-Windows6',
    'vEthernet (WSL)',
    'VMware Network Adapter VMnet8',
  ]) {
    assert.strictEqual(system.choose({ [name]: address }), 'localhost', name);
  }
});

test('interfaces and default route as the system lists them (#1808)', (t) => {
  const system = fakeSystem(t);
  assert.strictEqual(
    getLocalIp(
      {
        lo: [entry('127.0.0.1', { internal: true })],
        wlan0: [entry('fe80::1', { family: 'IPv6' }), entry('192.168.1.20')],
        gone: undefined,
      },
      '/nonexistent',
      '/nonexistent',
    ),
    '192.168.1.20',
  );
  system.route(['eth0', 600], ['eth1', 100]);
  const cables = { eth0: '192.168.1.30', eth1: '192.168.2.30' };
  assert.strictEqual(system.choose(cables), cables.eth1, 'the lowest metric is the default route');
  assert.match(getLocalIp(), /^(localhost|[\d.]+)$/, 'of this machine');
});
