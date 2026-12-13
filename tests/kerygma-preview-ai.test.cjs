'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createWorkersAiJsonResponseFormat,
  normalizeJsonText,
  toJsonSchema,
  validateGeminiSchema
} = require('../lib/kerygma-preview-ai');

const supported = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

test('Kerygma Gemini-style object schemas convert to Workers AI JSON Schema', () => {
  const source = {
    type: 'OBJECT',
    properties: {
      exeSubject: { type: 'STRING' },
      exeComplement: { type: 'STRING' },
      outline: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { reference: { type: 'STRING' }, statement: { type: 'STRING' } },
          propertyOrdering: ['reference', 'statement']
        }
      }
    },
    propertyOrdering: ['exeSubject', 'exeComplement', 'outline']
  };
  const result = toJsonSchema(source);
  assert.equal(result.type, 'object');
  assert.deepEqual(result.required, ['exeSubject', 'exeComplement', 'outline']);
  assert.equal(result.additionalProperties, false);
  assert.equal(result.properties.outline.items.properties.reference.type, 'string');
  assert.equal(createWorkersAiJsonResponseFormat(supported, source).type, 'json_schema');
  assert.equal(createWorkersAiJsonResponseFormat('@cf/google/gemma-4-26b-a4b-it', source), null);
});

test('Kerygma array response schemas are prompted and validated without forcing object-root JSON mode', () => {
  const schema = { type: 'ARRAY', items: { type: 'STRING' } };
  assert.equal(createWorkersAiJsonResponseFormat(supported, schema), null);
  assert.equal(validateGeminiSchema(['first', 'second'], schema), true);
  assert.equal(validateGeminiSchema(['first', 2], schema), false);
});

test('Kerygma structured response validation rejects missing keys and wrong value types', () => {
  const schema = {
    type: 'OBJECT',
    properties: { title: { type: 'STRING' }, count: { type: 'INTEGER' } }
  };
  assert.equal(validateGeminiSchema({ title: 'Romans', count: 2 }, schema), true);
  assert.equal(validateGeminiSchema({ title: 'Romans' }, schema), false);
  assert.equal(validateGeminiSchema({ title: 'Romans', count: 'two' }, schema), false);
});

test('Kerygma JSON schema conversion rejects invalid field names, unsupported types and deep schemas', () => {
  assert.throws(() => toJsonSchema({ type: 'OBJECT', properties: { 'unsafe/name': { type: 'STRING' } } }), /invalid field name/);
  assert.throws(() => toJsonSchema({ type: 'FILE' }), /unsupported type/);
  let deep = { type: 'STRING' };
  for (let i = 0; i < 14; i++) deep = { type: 'ARRAY', items: deep };
  assert.throws(() => toJsonSchema(deep), /deeply nested/);
});

test('Kerygma normalizes fenced JSON before validating structured generation', () => {
  assert.equal(normalizeJsonText('```json' + String.fromCharCode(10) + '{"title":"Romans"}' + String.fromCharCode(10) + '```'), '{"title":"Romans"}');
  assert.equal(normalizeJsonText('{"title":"Romans"}'), '{"title":"Romans"}');
});

test('Kerygma preview AI is admin-gated and cannot fall back to production providers', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const routeStart = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/kerygma/sermon-ai')");
  const productionRoute = server.indexOf("if (req.method === 'POST' && (url.pathname === '/api/sermon-ai'", routeStart);
  assert.ok(routeStart >= 0 && productionRoute > routeStart, 'expected an isolated preview AI handler before the production AI handler');
  const previewRoute = server.slice(routeStart, productionRoute);
  assert.match(previewRoute, /previewConfig\.ai\?\.enabled/);
  assert.match(previewRoute, /verifySupabaseRequestUser\(req, \{/);
  assert.match(previewRoute, /supabaseUrl: previewConfig\.supabaseUrl/);
  assert.match(previewRoute, /supabaseAnonKey: previewConfig\.supabaseAnonKey/);
  assert.match(previewRoute, /!auth\.passwordAuthenticated \|\| !isConfiguredIbsAdmin\(auth\.user\)/);
  assert.match(previewRoute, /previewConfig\.ai\.apiToken/);
  assert.match(previewRoute, /consumePreviewAiRequest\(auth\.user\.id\)/);
  assert.doesNotMatch(previewRoute, /GEMINI_API_KEY|OPENROUTER_API_KEY|authorizeAIMentor/);
});


test('Kerygma preview AI uses actual prompt newlines and validates chapter-number errors as bad requests', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(server.includes(String.raw`? '\n\nSTRUCTURED RESPONSE REQUIREMENT:`));
  assert.match(server, /has \\d\+ chapters/);
});
