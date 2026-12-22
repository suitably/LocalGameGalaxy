// Runs in the app's web view, started by RoomListenerDeviceTest: hosts over the RoomListener
// plugin and joins as a guest over WebRTC, as src/lib/webrtc/logic/directJoin.ts does.
window.roomTest = (() => {
  const plugin = window.Capacitor.registerPlugin('RoomListener');
  const test = { result: 'running', closed: false };
  const frames = [];
  let guest = null;
  let connection = null;

  const until = async (what, check) => {
    for (let i = 0; i < 200; i += 1) {
      const value = check();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`waited for ${what}; frames: ${JSON.stringify(frames)}`);
  };
  const frame = (t) => until(t, () => frames.find((entry) => entry.t === t));
  const send = (value) => plugin.send({ connection, data: JSON.stringify(value) });
  const connect = async (name) => {
    connection = name;
    frames.length = 0;
    await plugin.connect({ connection });
  };

  void plugin.addListener('frame', (event) => {
    if (event.connection === connection) frames.push(JSON.parse(event.data));
  });

  void plugin.addListener('closed', (event) => {
    if (event.connection === connection) test.closed = true;
  });

  test.start = (step) => {
    test.result = 'running';
    step().then(
      () => (test.result = 'ok'),
      (err) => (test.result = `failed: ${err}`),
    );
  };

  test.describeOnly = async () => {
    test.info = await plugin.describe();
    if (!test.info.available || test.info.addresses.length === 0) {
      throw new Error(`describe: ${JSON.stringify(test.info)}`);
    }
  };

  // Android 17 without the local network permission.
  test.describeUnavailable = async () => {
    const info = await plugin.describe();
    if (info.available !== false) throw new Error(`describe: ${JSON.stringify(info)}`);
  };

  test.hostAndJoin = async () => {
    await connect('first');
    await frame('roster');
    const { udpPort, certHash, addresses } = test.info;
    const pc = new RTCPeerConnection();
    const channel = pc.createDataChannel('room');
    guest = { pc, channel, received: [] };
    channel.onmessage = (event) => guest.received.push(event.data);
    await pc.setLocalDescription(await pc.createOffer());
    const password = /^a=ice-pwd:(\S+)/m.exec(pc.localDescription.sdp)[1];
    const hash = atob(certHash.replace(/-/g, '+').replace(/_/g, '/'));
    const fingerprint = Array.from(hash, (c) => c.charCodeAt(0).toString(16).padStart(2, '0'));
    const sdp = [
      'v=0',
      `o=- 0 0 IN IP4 ${addresses[0]}`,
      's=-',
      't=0 0',
      'a=ice-lite',
      `m=application ${udpPort} UDP/DTLS/SCTP webrtc-datachannel`,
      `c=IN IP4 ${addresses[0]}`,
      'a=mid:0',
      `a=ice-ufrag:wd1/${password}`,
      `a=ice-pwd:wd1/${password}`,
      `a=fingerprint:sha-256 ${fingerprint.join(':').toUpperCase()}`,
      'a=setup:passive',
      'a=sctp-port:5000',
      'a=max-message-size:262144',
      ...addresses.map((a, i) => `a=candidate:${i + 1} 1 UDP ${2130706431 - i} ${a} ${udpPort} typ host`),
      'a=end-of-candidates',
      '',
    ].join('\r\n');
    await pc.setRemoteDescription({ type: 'answer', sdp });
    await until('the open channel', () => channel.readyState === 'open');
    channel.send('hello from the guest');
    const hello = await frame('hello');
    await send({ t: 'admit', peer: hello.peer, id: 'anna' });
    await until('the welcome', () => guest.received.includes('{"t":"welcome"}'));
    channel.send('move 7');
    await until('the move', () => frames.some((f) => f.from === 'anna' && f.data === 'move 7'));
    // Many frames in a row arrive complete and in order.
    const many = Array.from({ length: 200 }, (_, i) => `state ${i} ${'x'.repeat(1000)}`);
    await Promise.all(many.map((data) => send({ t: 'send', data })));
    await until('200 frames', () => guest.received.length >= many.length + 1);
    if (guest.received.slice(1).join() !== many.join()) throw new Error('frames out of order');
  };

  // The page reloaded: the guest is still there.
  test.reconnectHost = async () => {
    await connect('second');
    const roster = await frame('roster');
    if (roster.ids.join() !== 'anna') throw new Error(`roster: ${roster.ids}`);
  };

  test.reconnectFails = async () => {
    try {
      await connect('while the port is in use');
    } catch {
      return;
    }
    throw new Error('connected');
  };

  test.leave = async () => {
    await plugin.disconnect({ connection });
    guest.pc.close();
  };
  return test;
})();
