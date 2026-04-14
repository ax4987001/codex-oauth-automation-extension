const assert = require('assert');
const fs = require('fs');

const source = fs.readFileSync('content/qq-mail.js', 'utf8');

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
  extractFunction('extractVerificationCode'),
  extractFunction('matchesVerificationMailCandidate'),
].join('\n');

const api = new Function(`${bundle}; return { extractVerificationCode, matchesVerificationMailCandidate };`)();

assert.strictEqual(
  api.matchesVerificationMailCandidate({
    sender: 'mouth_herbs089@simplelogin.com',
    subject: '你的 ChatGPT 代码为 541804',
    digest: 'noreply_at_tm_openai_com_mscxtvm@simplelogin.co 由 simplelogin.co 代发',
    rowText: '',
    senderFilters: ['openai', 'noreply', 'verify', 'auth'],
    subjectFilters: ['verify', 'verification', 'code', 'confirm', 'login'],
  }),
  true
);

assert.strictEqual(
  api.matchesVerificationMailCandidate({
    sender: 'newsletter@example.com',
    subject: 'Weekly digest 541804',
    digest: 'No OpenAI or ChatGPT markers here',
    rowText: '',
    senderFilters: ['openai', 'noreply', 'verify', 'auth'],
    subjectFilters: ['verify', 'verification', 'code', 'confirm', 'login'],
  }),
  false
);

assert.strictEqual(
  api.matchesVerificationMailCandidate({
    sender: '',
    subject: '',
    digest: '',
    rowText: 'OpenAI - otp at tm1.openai.com 你的 ChatGPT 代码为 541804 输入此临时验证码以继续：541804',
    senderFilters: ['openai', 'noreply', 'verify', 'auth'],
    subjectFilters: ['verify', 'verification', 'code', 'confirm', 'login'],
  }),
  true
);

console.log('qq mail matching tests passed');
