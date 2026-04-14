const assert = require('assert');
const fs = require('fs');

const source = fs.readFileSync('background.js', 'utf8');

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) {
    throw new Error(`missing function ${name}`);
  }

  const paramsStart = source.indexOf('(', start);
  let paramsDepth = 0;
  let paramsEnd = paramsStart;
  for (; paramsEnd < source.length; paramsEnd += 1) {
    const ch = source[paramsEnd];
    if (ch === '(') paramsDepth += 1;
    if (ch === ')') {
      paramsDepth -= 1;
      if (paramsDepth === 0) break;
    }
  }

  const braceStart = source.indexOf('{', paramsEnd);
  let depth = 0;
  let end = braceStart;
  for (; end < source.length; end += 1) {
    const ch = source[end];
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        end += 1;
        break;
      }
    }
  }

  return source.slice(start, end);
}

const bundle = [
  extractFunction('isRetryableContentScriptTransportError'),
  extractFunction('shouldRecoverSimpleLoginReadAfterTransportError'),
].join('\n');

const api = new Function(`${bundle}; return { isRetryableContentScriptTransportError, shouldRecoverSimpleLoginReadAfterTransportError };`)();

assert.strictEqual(
  api.shouldRecoverSimpleLoginReadAfterTransportError(
    new Error('A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received'),
    { generateNew: true }
  ),
  true
);

assert.strictEqual(
  api.shouldRecoverSimpleLoginReadAfterTransportError(
    new Error('A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received'),
    { generateNew: false }
  ),
  false
);

assert.strictEqual(
  api.shouldRecoverSimpleLoginReadAfterTransportError(
    new Error('SimpleLogin page structure changed'),
    { generateNew: true }
  ),
  false
);

console.log('simplelogin recovery tests passed');
