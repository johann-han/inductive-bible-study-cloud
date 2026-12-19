'use strict';

const { Duplex } = require('node:stream');

function safeSocketError(error) {
  const name = error && error.name ? String(error.name).slice(0, 32) : 'Error';
  const code = error && error.code ? String(error.code).slice(0, 32) : 'unknown';
  return name + ' (' + code + ')';
}

/**
 * Adapt a Cloudflare native TLS TCP socket to the Node Duplex interface
 * expected by Tedious. Only stream byte counts are reported; bytes are never
 * inspected, decoded, retained or logged.
 */
function createCloudflareSqlDuplex(socket, onTrace = () => {}) {
  if (!socket || !socket.readable || !socket.writable ||
      typeof socket.close !== 'function') {
    throw new TypeError('A connected Cloudflare TCP socket is required.');
  }
  if (typeof onTrace !== 'function') {
    throw new TypeError('The SQL stream trace callback must be a function.');
  }

  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  let reading = false;
  let readableEnded = false;
  let closeStarted = false;
  let bytesRead = 0;
  let bytesWritten = 0;
  let readChunks = 0;
  let writeChunks = 0;
  let writeAttempts = 0;

  const trace = message => {
    try { onTrace(message); } catch (_) {}
  };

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
              trace('TLS stream EOF (bytesRead=' + bytesRead + ', bytesWritten=' + bytesWritten + ')');
              this.push(null);
              return;
            }

            const value = result.value;
            if (value && value.byteLength) {
              // Copy the chunk so the Node stream owns stable bytes after the
              // Cloudflare reader advances to its next read.
              const chunk = Buffer.from(value);
              bytesRead += chunk.byteLength;
              readChunks += 1;
              if (readChunks <= 6) {
                trace('TLS stream read #' + readChunks + ': ' + chunk.byteLength +
                  ' bytes (total=' + bytesRead + ')');
              }
              if (!this.push(chunk)) return;
            }
          }
        } catch (error) {
          trace('TLS stream read error: ' + safeSocketError(error));
          this.destroy(error);
        } finally {
          reading = false;
        }
      };

      void pump();
    }

    _write(chunk, encoding, callback) {
      // Copy the Node buffer before handing it to the Web Streams writer.
      // This avoids retaining a pooled/reused Node buffer while the Cloudflare
      // socket's asynchronous write is pending.
      const value = typeof chunk === 'string' ? Buffer.from(chunk, encoding) : Buffer.from(chunk);
      const length = value.byteLength;
      const attempt = ++writeAttempts;
      if (attempt <= 8) {
        const desiredSize = Number.isFinite(writer.desiredSize) ? writer.desiredSize : 'unknown';
        trace('TLS stream write #' + attempt + ' queued: ' + length +
          ' bytes (writerDesiredSize=' + desiredSize + ')');
      }
      writer.write(value).then(() => {
        bytesWritten += length;
        writeChunks += 1;
        if (attempt <= 8) {
          trace('TLS stream write #' + attempt + ' accepted: ' + length +
            ' bytes (total=' + bytesWritten + ')');
        }
        callback();
      }, error => {
        trace('TLS stream write #' + attempt + ' rejected: ' + safeSocketError(error));
        callback(error);
      });
    }

    _final(callback) {
      writer.close().then(() => callback(), error => {
        trace('TLS stream writer close error: ' + safeSocketError(error));
        callback(error);
      });
    }

    _destroy(error, callback) {
      if (closeStarted) {
        callback(error);
        return;
      }
      closeStarted = true;
      trace('TLS stream closing (bytesRead=' + bytesRead +
        ', bytesWritten=' + bytesWritten +
        ', readChunks=' + readChunks +
        ', writeChunks=' + writeChunks + ')');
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

  // Normal EOF is delivered by reader.read(). A fulfilled socket.closed
  // promise may settle while buffered readable bytes remain pending.
  socket.closed.then(
    () => trace('TLS native socket closed (bytesRead=' + bytesRead +
      ', bytesWritten=' + bytesWritten + ')'),
    error => {
      trace('TLS native socket error: ' + safeSocketError(error));
      if (!duplex.destroyed) duplex.destroy(error);
    }
  );

  return duplex;
}

module.exports = { createCloudflareSqlDuplex };
