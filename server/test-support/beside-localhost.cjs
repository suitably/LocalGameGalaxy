// Preloaded by port_taken.test.js on Linux, which refuses to listen on all addresses while another
// program has the port on 127.0.0.1. macOS and Windows allow it (#2480). On an address of its own
// the server gets the port on Linux, too.
const net = require('node:net');

const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (port, host, ...rest) {
  return listen.call(this, port, host ?? '127.0.0.2', ...rest);
};
