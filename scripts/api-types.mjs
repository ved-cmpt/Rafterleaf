// Writes the website's API types from server/openapi.json. With --check, fails if they are out of date.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'apps/web/src/live/api-types.ts';
const PREFIX = '/api/v1';
const spec = JSON.parse(readFileSync('server/openapi.json', 'utf8'));

const nameOf = (ref) => ref.split('/').at(-1);
const quote = (value) => `'${value}'`;
const comment = (text, indent) => (text ? `${indent}/** ${text.replaceAll('\n', ' ')} */\n` : '');

function type(schema) {
  if (schema.$ref) return nameOf(schema.$ref);
  if (schema.const !== undefined) return JSON.stringify(schema.const).replaceAll('"', "'");
  if (schema.enum) return schema.enum.map(quote).join(' | ');
  if (schema.anyOf) return schema.anyOf.map(type).join(' | ');
  switch (schema.type) {
    case 'string':
    case 'boolean':
    case 'null':
      return schema.type;
    case 'integer':
    case 'number':
      return 'number';
    case 'array': {
      const item = type(schema.items);
      return item.includes(' ') ? `(${item})[]` : `${item}[]`;
    }
    default:
      // Better to stop here than to write a type that is quietly wrong.
      throw new Error(`No rule for this schema: ${JSON.stringify(schema)}`);
  }
}

function declare([name, schema]) {
  if (schema.type !== 'object') return `export type ${name} = ${type(schema)};\n`;
  const fields = Object.entries(schema.properties ?? {}).map(([key, value]) => {
    const optional = schema.required?.includes(key) ? '' : '?';
    return `${comment(value.description, '  ')}  ${key}${optional}: ${type(value)};\n`;
  });
  return `${comment(schema.description, '')}export interface ${name} {\n${fields.join('')}}\n`;
}

const json = (part) => part?.content?.['application/json']?.schema;

function route([path, methods]) {
  if (!path.startsWith(PREFIX)) return '';
  return Object.entries(methods)
    .map(([method, operation]) => {
      const [, success] = Object.entries(operation.responses).find(([status]) => status.startsWith('2'));
      const reply = json(success);
      const body = json(operation.requestBody);
      return `  '${method.toUpperCase()} ${path.slice(PREFIX.length)}': { body: ${body ? type(body) : 'undefined'}; reply: ${reply ? type(reply) : 'undefined'} };\n`;
    })
    .join('');
}

const schemas = Object.entries(spec.components.schemas).filter(([name]) => !name.startsWith('HTTPValidation') && name !== 'ValidationError');
const text = `// Written by scripts/api-types.mjs from server/openapi.json. Do not edit: run npm run api:types.

${schemas.map(declare).join('\n')}
/** Every route under ${PREFIX}, with what it takes and what it returns. */
export interface Routes {
${Object.entries(spec.paths).map(route).join('')}}
`;

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n');
  } catch {
    // A missing file is out of date too.
  }
  if (current !== text) {
    console.error(`${FILE} does not match server/openapi.json. Run: npm run api:types`);
    process.exit(1);
  }
  console.log('API types match server/openapi.json.');
} else {
  writeFileSync(FILE, text);
  console.log(`Wrote ${FILE}`);
}
