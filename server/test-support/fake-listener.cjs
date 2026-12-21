#!/usr/bin/env node
// Stand-in for nexumia-listener in tests: prints the ready line, exits when stdin closes.
// FAKE_LISTENER_MODE=crash exits right after the ready line; FAKE_LISTENER_LINE replaces the line.
const args = process.argv.slice(2);
if (process.env.FAKE_LISTENER_LINE) {
  console.log(process.env.FAKE_LISTENER_LINE);
  process.stdin.resume();
  process.stdin.on('end', () => process.exit(0));
  return;
}
const udp = Number(args[args.indexOf('--udp') + 1]);
console.log(
  JSON.stringify({
    ready: true,
    udp,
    control: 41234,
    certHash: 'A'.repeat(43),
    hostToken: 'b'.repeat(48),
  }),
);
if (process.env.FAKE_LISTENER_MODE === 'crash') process.exit(3);
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
