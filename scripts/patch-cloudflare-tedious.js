'use strict';

const fs = require('node:fs');
const path = require('node:path');

const EXPECTED_TEDIOUS_VERSION = '20.6.0';
const STRICT_TLS_PATTERN = /if \(this\.config\.options\.encrypt === 'strict'\) \{/g;
const PATCHED_STRICT_TLS = "if (this.config.options.encrypt === 'strict' && process.env.IBS_CLOUDFLARE_WORKERS !== 'true') {";

function patchTediousSource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('Tedious connection source must be a string.');
  }
  if (source.includes(PATCHED_STRICT_TLS)) return source;

  const matches = source.match(STRICT_TLS_PATTERN) || [];
  if (matches.length !== 1) {
    throw new Error(
      'Expected exactly one Tedious strict TLS wrapping condition; found ' + matches.length +
      '. Refusing to alter an unexpected Tedious version.'
    );
  }
  return source.replace(STRICT_TLS_PATTERN, PATCHED_STRICT_TLS);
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
  process.stdout.write('Applied native Cloudflare TLS socket compatibility patch to Tedious.\n');
}

if (require.main === module) {
  try {
    applyPatch();
  } catch (error) {
    process.stderr.write('Unable to patch Tedious for native Cloudflare TLS sockets: ' + (error.stack || error) + '\n');
    process.exitCode = 1;
  }
}

module.exports = { patchTediousSource };
