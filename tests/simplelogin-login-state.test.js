const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const source = fs.readFileSync('content/simplelogin-mail.js', 'utf8');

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
  extractFunction('isSimpleLoginLoggedOutState'),
].join('\n');

const api = new Function(`${bundle}; return { isSimpleLoginLoggedOutState };`)();

test('does not treat an authenticated dashboard as logged out just because login words exist elsewhere', () => {
  assert.equal(
    api.isSimpleLoginLoggedOutState({
      pageText: 'Aliases Mailboxes Domains Settings Help ax4987@gmail.com Premium expires in a week Log in activity',
      hasPasswordInput: false,
      hasEmailInput: false,
      hasLoginButton: false,
      hasAuthenticatedUi: true,
    }),
    false
  );
});

test('treats an actual login form as logged out', () => {
  assert.equal(
    api.isSimpleLoginLoggedOutState({
      pageText: 'Sign in to SimpleLogin Continue with Proton Forgot password',
      hasPasswordInput: true,
      hasEmailInput: true,
      hasLoginButton: true,
      hasAuthenticatedUi: false,
    }),
    true
  );
});
