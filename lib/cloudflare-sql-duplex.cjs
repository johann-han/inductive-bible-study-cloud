'use strict';

const { Duplex } = require('node:stream');

/**
 * Adapt a Cloudflare native TCP socket (including its native TLS transport)
 * to the Node.js Duplex interface expected by Tedious.
 *
 * TLS is established by cloudflare:sockets before this adapter is created.
 * Tedious therefore writes TDS 8.0 packets directly to the already-encrypted
 * stream and must not attempt a second Node.js TLS upgrade.
 */
function createCloudflareSqlDuplex(socket) {
  if (!socket || !socket.readable || !socket.writable ||
      typeof socket.close !== 'function') {
    throw new TypeError('A connected Cloudflare TCP socket is required.');
  }

  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  let reading = false;
  let readableEnded = false;
  let closeStarted = false;

  class CloudflareSqlDuplex extends Duplex {
    constructor() {
      super({
        allowHalfOpen: true,
        autoDestroy: true,
        readableHighWaterMark: 64 * 1024,
        writableHighWaterMark: 64 * 1024
      });
    }

    _read() {
      if (reading || readableEnded || this.destroyed) return;
      reading = true;

      const pump = async () => {
        try {
          while (!this.destroyed && !readableEnded) {
            const result = await reader.read();
            if (result.done) {
              readableEnded = true;
              this.push(null);
              return;
            }

            const value = result.value;
            if (value && value.byteLength) {
              const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
              // Stop reading when Node's backpressure threshold is reached.
              // Node will call _read again when the consumer drains the buffer.
              if (!this.push(chunk)) return;
            }
          }
        } catch (error) {
          this.destroy(error);
        } finally {
          reading = false;
        }
      };

      void pump();
    }

    _write(chunk, encoding, callback) {
      const value = typeof chunk === 'string' ? Buffer.from(chunk, encoding) : chunk;
      writer.write(value).then(() => callback(), callback);
    }

    _final(callback) {
      writer.close().then(() => callback(), callback);
    }

    _destroy(error, callback) {
      if (closeStarted) {
        callback(error);
        return;
      }
      closeStarted = true;
      Promise.resolve(socket.close())
        .catch(() => undefined)
        .then(() => callback(error));
    }

    // Tedious calls these TCP tuning methods. Cloudflare's socket API manages
    // transport tuning and does not expose equivalent per-socket controls.
    setNoDelay() {
      return this;
    }

    setKeepAlive() {
      return this;
    }
  }

  const duplex = new CloudflareSqlDuplex();

  // Propagate native socket termination to Tedious. The read loop consumes
  // stream EOF and remains the source of normal readable completion.
  // Normal EOF is delivered by reader.read(). A fulfilled socket.closed
  // promise may settle while buffered readable bytes are still pending, so
  // do not synthesize EOF from it. Only propagate transport rejection here.
  socket.closed.catch(error => {
    if (!duplex.destroyed) duplex.destroy(error);
  });

  return duplex;
}

module.exports = { createCloudflareSqlDuplex };
