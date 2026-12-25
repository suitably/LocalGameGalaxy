const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  chooseLanAddress,
  defaultRouteInterface,
  interfaceKind,
  kindFromName,
  lanInterfaces,
} = require('../dist/utils/lanInterface.js');

const wifi = { name: 'wlan0', kind: 'wifi', address: '192.168.1.20' };
const hotspot = { name: 'ap0', kind: 'wifi', address: '192.168.43.1' };
const cable = { name: 'eth0', kind: 'ethernet', address: '192.168.1.30' };
const mobile = { name: 'rmnet0', kind: 'remote', address: '10.20.30.40' };
const docker = { name: 'docker0', kind: 'other', address: '172.17.0.1' };
const vpn = { name: 'wg0', kind: 'remote', address: '10.8.0.2' };

test('the address for the other devices in the room (#1808)', () => {
  const cases = [
    ['hotspot only', [hotspot], null, hotspot],
    ['hotspot with mobile data as the way to the internet', [mobile, hotspot], 'rmnet0', hotspot],
    ['Wi-Fi with mobile data', [mobile, wifi], 'wlan0', wifi],
    ['Wi-Fi and own hotspot', [wifi, hotspot], 'wlan0', hotspot],
    ['Docker bridge listed first', [docker, cable], 'eth0', cable],
    ['VPN as default route', [vpn, wifi], 'wg0', wifi],
    ['two cables', [cable, { ...cable, name: 'eth1', address: '10.0.0.5' }], 'eth1', '10.0.0.5'],
    ['only a public address', [{ ...cable, address: '203.0.113.7' }], 'eth0', '203.0.113.7'],
    ['public address, route unknown', [{ ...cable, address: '203.0.113.7' }], null, '203.0.113.7'],
    [
      'LAN on a bridge',
      [docker, { ...docker, name: 'br0', address: '10.1.1.2' }],
      null,
      '10.1.1.2',
    ],
    ['inside a container', [{ ...docker, name: 'eth0' }], 'eth0', docker],
    ['only mobile data', [mobile], 'rmnet0', null],
    ['only a Docker bridge', [docker], null, null],
    ['offline', [], null, null],
  ];
  for (const [name, interfaces, defaultName, expected] of cases) {
    const address = expected === null || typeof expected === 'string' ? expected : expected.address;
    assert.strictEqual(chooseLanAddress(interfaces, defaultName), address, name);
  }
});

test('interface kinds from /sys/class/net, else from the name (#1808)', (t) => {
  const sys = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-sys-net-'));
  t.after(() => fs.rmSync(sys, { recursive: true, force: true }));
  const add = (name, type, uevent, device) => {
    fs.mkdirSync(path.join(sys, name));
    fs.writeFileSync(path.join(sys, name, 'type'), `${type}\n`);
    fs.writeFileSync(path.join(sys, name, 'uevent'), uevent);
    if (device) fs.mkdirSync(path.join(sys, name, 'device'));
  };
  add('net0', 1, 'DEVTYPE=wlan\nINTERFACE=net0\n', true);
  add('net1', 1, 'INTERFACE=net1\n', true);
  add('net2', 1, 'DEVTYPE=bridge\nINTERFACE=net2\n', false);
  add('net3', 1, 'DEVTYPE=wwan\nINTERFACE=net3\n', true);
  add('net4', 65534, 'INTERFACE=net4\n', false);
  assert.deepStrictEqual(
    ['net0', 'net1', 'net2', 'net3', 'net4'].map((name) => interfaceKind(name, sys)),
    ['wifi', 'ethernet', 'other', 'remote', 'remote'],
  );
  assert.strictEqual(interfaceKind('wlan0', sys), 'wifi', 'no folder: the name decides');

  const names = {
    en0: 'ethernet',
    Ethernet: 'ethernet',
    'Wi-Fi': 'wifi',
    WLAN: 'wifi',
    wlp3s0: 'wifi',
    utun3: 'remote',
    rmnet_data0: 'remote',
    'OpenVPN TAP-Windows6': 'remote',
    'vEthernet (WSL)': 'other',
    'VMware Network Adapter VMnet8': 'other',
  };
  for (const [name, kind] of Object.entries(names)) {
    assert.strictEqual(kindFromName(name), kind, name);
  }
});

test('interfaces and default route as the system lists them (#1808)', () => {
  const entry = (address, extra) => ({ address, family: 'IPv4', internal: false, ...extra });
  assert.deepStrictEqual(
    lanInterfaces(
      {
        lo: [entry('127.0.0.1', { internal: true })],
        wlan0: [entry('192.168.1.20'), entry('fe80::1', { family: 'IPv6' })],
        gone: undefined,
      },
      kindFromName,
    ),
    [wifi],
  );

  const table = [
    'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT',
    'wlan0\t0001A8C0\t00000000\t0001\t0\t0\t600\t00FFFFFF\t0\t0\t0',
    'wlan0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0',
    'eth0\t00000000\t0102A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0',
  ].join('\n');
  assert.strictEqual(defaultRouteInterface(table), 'eth0');
  assert.strictEqual(defaultRouteInterface(''), null);
});
