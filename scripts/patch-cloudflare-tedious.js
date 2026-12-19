'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Workers' native TLS socket does not expose ALPNProtocols. MS-TDS 8.0\n// requires the server to assume TDS 8.0 when the ALPN extension is absent.\nconst EXPECTED_TEDIOUS_VERSION = '20.6.0';\nconst ALPN_PATTERN = /ALPNProtocols:\s*\[\s*(['"])tds\/8\.0\1\s*\],/g;
const PATCHED_ALPN = "ALPNProtocols: process.env.IBS_CLOUDFLARE_WORKERS === 'true' ? undefined : ['tds/8.0'],";

function patchTediousSource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('Tedious connection source must be a string.');
  }
  if (source.includes(PATCHED_ALPN)) return source;

  const matches = source.match(ALPN_PATTERN) || [];
  if (matches.length !== 1) {
    throw new Error(
      'Expected exactly one Tedious TDS 8.0 ALPN option; found ' + matches.length +
      '. Refusing to alter an unexpected Tedious version.'
    );
  }
  return source.replace(ALPN_PATTERN, PATCHED_ALPN);
}

function applyPatch() {
  const entry = require.resolve('tedious');
  const packageJson = JSON.parse(fs.readFileSync(
    path.join(path.dirname(entry), '..', 'package.json'),
    'utf8'
  ));
  if (packageJson.version !== EXPECTED_TEDIOUS_VERSION) {
    throw new Error(
      'Expected Tedious ' + EXPECTED_TEDIOUS_VERSION + ' but found ' + packageJson.version + '.'
    );
  }
  const connectionFile = path.join(path.dirname(entry), 'connection.js');
  const source = fs.readFileSync(connectionFile, 'utf8');
  const patched = patchTediousSource(source);
  if (patched !== source) fs.writeFileSync(connectionFile, patched);
  process.stdout.write('Applied Cloudflare Workers TDS 8.0 ALPN compatibility patch to Tedious.\n');
}

if (require.main === module) {
  try {
    applyPatch();
  } catch (error) {
    process.stderr.write('Unable to patch Tedious for Cloudflare Workers: ' + (error.stack || error) + '\n');
    process.exitCode = 1;
  }
}

module.exports = { patchTediousSource };
