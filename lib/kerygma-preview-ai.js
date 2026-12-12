'use strict';

const WORKERS_AI_JSON_SCHEMA_MODELS = new Set([
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-3-8b-instruct',
  '@cf/meta/llama-3.1-8b-instruct',
  '@hf/nousresearch/hermes-2-pro-mistral-7b',
  '@hf/thebloke/deepseek-coder-6.7b-instruct-awq',
  '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b'
]);

const TYPE_MAP = {
  OBJECT: 'object', ARRAY: 'array', STRING: 'string', INTEGER: 'integer',
  NUMBER: 'number', BOOLEAN: 'boolean',
  object: 'object', array: 'array', string: 'string', integer: 'integer',
  number: 'number', boolean: 'boolean'
};

function toJsonSchema(schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema) || depth > 12) {
    throw new Error('The requested Kerygma response schema is invalid or too deeply nested.');
  }
  const type = TYPE_MAP[schema.type] || (schema.properties ? 'object' : schema.items ? 'array' : '');
  if (!type) throw new Error('The requested Kerygma response schema has an unsupported type.');
  const result = { type };

  if (typeof schema.description === 'string') result.description = schema.description.slice(0, 500);
  if (type === 'object') {
    const source = schema.properties && typeof schema.properties === 'object' && !Array.isArray(schema.properties)
      ? schema.properties : {};
    const keys = Object.keys(source);
    if (keys.length > 60) throw new Error('The requested Kerygma response schema contains too many fields.');
    result.properties = {};
    for (const key of keys) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)) throw new Error('The requested Kerygma response schema contains an invalid field name.');
      result.properties[key] = toJsonSchema(source[key], depth + 1);
    }
    const requested = Array.isArray(schema.required) ? schema.required.filter(key => keys.includes(key)) : keys;
    result.required = Array.from(new Set(requested));
    result.additionalProperties = false;
  } else if (type === 'array') {
    result.items = toJsonSchema(schema.items || { type: 'STRING' }, depth + 1);
    if (Number.isInteger(schema.minItems)) result.minItems = Math.max(0, Math.min(100, schema.minItems));
    if (Number.isInteger(schema.maxItems)) result.maxItems = Math.max(0, Math.min(100, schema.maxItems));
  } else {
    if (Array.isArray(schema.enum) && schema.enum.length <= 100) {
      result.enum = schema.enum.filter(value => ['string', 'number', 'boolean'].includes(typeof value));
    }
    if (type === 'string') {
      if (Number.isInteger(schema.minLength)) result.minLength = Math.max(0, Math.min(5000, schema.minLength));
      if (Number.isInteger(schema.maxLength)) result.maxLength = Math.max(0, Math.min(50000, schema.maxLength));
    }
    if (['number', 'integer'].includes(type)) {
      if (Number.isFinite(schema.minimum)) result.minimum = schema.minimum;
      if (Number.isFinite(schema.maximum)) result.maximum = schema.maximum;
    }
  }

  if (schema.nullable === true) return { anyOf: [result, { type: 'null' }] };
  return result;
}

function createWorkersAiJsonResponseFormat(model, geminiSchema) {
  const modelName = String(model || '').trim();
  if (!WORKERS_AI_JSON_SCHEMA_MODELS.has(modelName) || !geminiSchema || typeof geminiSchema !== 'object') return null;
  const schema = toJsonSchema(geminiSchema);
  // Workers AI's documented JSON Schema mode accepts object roots. Array roots
  // still receive a JSON-only prompt and are validated by validateGeminiSchema.
  if (schema.type !== 'object') return null;
  return { type: 'json_schema', json_schema: schema };
}

function normalizeJsonText(value) {
  const text = String(value || '').trim();
  const fenced = text.match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i);
  return fenced ? fenced[1].trim() : text;
}

function validateGeminiSchema(value, schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 12) return false;
  const type = TYPE_MAP[schema.type] || (schema.properties ? 'object' : schema.items ? 'array' : '');
  if (type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const properties = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    const required = Array.isArray(schema.required) ? schema.required : Object.keys(properties);
    return required.every(key => Object.prototype.hasOwnProperty.call(value, key) &&
      validateGeminiSchema(value[key], properties[key], depth + 1));
  }
  if (type === 'array') {
    return Array.isArray(value) && value.every(item => validateGeminiSchema(item, schema.items || { type: 'STRING' }, depth + 1));
  }
  if (schema.nullable === true && value === null) return true;
  if (type === 'string' && typeof value !== 'string') return false;
  if (type === 'integer' && !Number.isInteger(value)) return false;
  if (type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) return false;
  if (type === 'boolean' && typeof value !== 'boolean') return false;
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  return Boolean(type);
}

module.exports = {
  WORKERS_AI_JSON_SCHEMA_MODELS,
  createWorkersAiJsonResponseFormat,
  normalizeJsonText,
  toJsonSchema,
  validateGeminiSchema
};
