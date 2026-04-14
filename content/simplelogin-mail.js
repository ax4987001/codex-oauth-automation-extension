// content/simplelogin-mail.js - Content script for SimpleLogin alias generation

console.log('[MultiPage:simplelogin-mail] Content script loaded on', location.href);

const SIMPLELOGIN_LOGIN_HINT_PATTERN = /sign\s*in|log\s*in|continue\s+with|forgot\s+password|magic\s+link/i;
const SIMPLELOGIN_RANDOM_ALIAS_PATTERN = /random\s+alias|new\s+random\s+alias|create\s+random\s+alias/i;
const SIMPLELOGIN_ALIAS_PAGE_HINT_PATTERN = /alias|aliases/i;
const SIMPLELOGIN_AUTHENTICATED_UI_PATTERN = /aliases|mailboxes|domains|directories|settings|premium\s+expires|upgrade|dashboard/i;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'FETCH_SIMPLELOGIN_EMAIL') return;

  resetStopState();
  fetchSimpleLoginEmail(message.payload).then((result) => {
    sendResponse(result);
  }).catch((err) => {
    if (isStopError(err)) {
      log('SimpleLogin mail: stopped by user.', 'warn');
      sendResponse({ stopped: true, error: err.message });
      return;
    }
    sendResponse({ error: err.message });
  });

  return true;
});

async function fetchSimpleLoginEmail(payload = {}) {
  const { generateNew = true } = payload;
  log(`SimpleLogin mail: ${generateNew ? 'generating' : 'reading'} alias...`);

  await waitForSimpleLoginPageReady();
  throwIfSimpleLoginLoggedOut();

  const initialAliases = collectVisibleAliasEmails();
  if (!generateNew && initialAliases.length > 0) {
    log(`SimpleLogin mail: reusing alias ${initialAliases[0]}`, 'ok');
    return { email: initialAliases[0], generated: false };
  }

  const randomAliasButton = await findRandomAliasButton();
  if (!randomAliasButton) {
    throw new Error('SimpleLogin page structure changed: random alias entry not found.');
  }

  await humanPause(500, 1300);
  simulateClick(randomAliasButton);
  log('SimpleLogin mail: clicked random alias button.');

  const email = await waitForNewAliasEmail(new Set(initialAliases));
  if (!email) {
    throw new Error('SimpleLogin created an alias but the result could not be read.');
  }

  log(`SimpleLogin mail: alias ready ${email}`, 'ok');
  return { email, generated: true };
}

async function waitForSimpleLoginPageReady(timeout = 20000) {
  const start = Date.now();

  while (Date.now() - start < timeout) {
    throwIfStopped();

    if (document.body && document.body.innerText.trim()) {
      const pageText = getSimpleLoginPageText();
      if (pageText) {
        return;
      }
    }

    await sleep(200);
  }

  throw new Error('SimpleLogin page load timed out. Check the page and try again.');
}

function throwIfSimpleLoginLoggedOut() {
  const pageText = getSimpleLoginPageText();
  const hasPasswordInput = Boolean(document.querySelector('input[type="password"]'));
  const hasEmailInput = Boolean(document.querySelector('input[type="email"], input[name*="email" i]'));
  const hasLoginButton = Boolean(findActionButton(SIMPLELOGIN_LOGIN_HINT_PATTERN));
  const hasAuthenticatedUi = hasAuthenticatedSimpleLoginUi(pageText);

  if (isSimpleLoginLoggedOutState({
    pageText,
    hasPasswordInput,
    hasEmailInput,
    hasLoginButton,
    hasAuthenticatedUi,
  })) {
    throw new Error('SimpleLogin is not logged in. Please log in at app.simplelogin.io and retry.');
  }
}

function hasAuthenticatedSimpleLoginUi(pageText = '') {
  if (SIMPLELOGIN_AUTHENTICATED_UI_PATTERN.test(pageText)) {
    return true;
  }

  const authenticatedSelectors = [
    '[href="/dashboard"]',
    '[href="/dashboard/"]',
    '[href="/dashboard/aliases"]',
    '[href="/dashboard/mailboxes"]',
    '[href="/dashboard/domains"]',
    '[href="/dashboard/directories"]',
    '[href="/dashboard/settings"]',
  ];

  return authenticatedSelectors.some((selector) => document.querySelector(selector));
}

function isSimpleLoginLoggedOutState({
  pageText = '',
  hasPasswordInput = false,
  hasEmailInput = false,
  hasLoginButton = false,
  hasAuthenticatedUi = false,
} = {}) {
  if (hasAuthenticatedUi) {
    return false;
  }

  if (hasPasswordInput) {
    return true;
  }

  if (hasEmailInput && hasLoginButton) {
    return true;
  }

  return SIMPLELOGIN_LOGIN_HINT_PATTERN.test(pageText);
}

async function findRandomAliasButton(timeout = 15000) {
  const start = Date.now();
  let aliasNavAttempted = false;

  while (Date.now() - start < timeout) {
    throwIfStopped();

    const button = findActionButton(SIMPLELOGIN_RANDOM_ALIAS_PATTERN);
    if (button) {
      return button;
    }

    if (!aliasNavAttempted && shouldOpenAliasPage()) {
      aliasNavAttempted = true;
      const aliasLink = findAliasNavigationLink();
      if (aliasLink) {
        log('SimpleLogin mail: moving to alias page...');
        await humanPause(350, 900);
        simulateClick(aliasLink);
      }
    }

    await sleep(250);
  }

  return null;
}

function shouldOpenAliasPage() {
  const path = `${location.pathname || ''} ${location.hash || ''}`.toLowerCase();
  if (path.includes('alias')) {
    return false;
  }

  const pageText = getSimpleLoginPageText();
  return !SIMPLELOGIN_ALIAS_PAGE_HINT_PATTERN.test(pageText);
}

function findAliasNavigationLink() {
  const candidates = Array.from(document.querySelectorAll('a, button, [role="button"], [role="link"]'));
  return candidates.find((element) => {
    if (!isVisibleElement(element)) return false;
    const text = getActionText(element);
    return SIMPLELOGIN_ALIAS_PAGE_HINT_PATTERN.test(text);
  }) || null;
}

function findActionButton(pattern) {
  const candidates = Array.from(document.querySelectorAll('button, a, [role="button"], [role="link"], input[type="button"], input[type="submit"]'));
  return candidates.find((element) => {
    if (!isVisibleElement(element)) return false;
    if (element.disabled || element.getAttribute('aria-disabled') === 'true') return false;
    return pattern.test(getActionText(element));
  }) || null;
}

function getActionText(element) {
  return [
    element?.textContent,
    element?.value,
    element?.getAttribute?.('aria-label'),
    element?.getAttribute?.('title'),
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSimpleLoginPageText() {
  return (document.body?.innerText || document.body?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectVisibleAliasEmails() {
  const found = new Set();
  const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/ig;
  const roots = [
    ...document.querySelectorAll('a[href^="mailto:"], code, td, span, div, p, input[readonly], input[type="text"]'),
  ];

  for (const root of roots) {
    if (!isVisibleElement(root)) continue;
    const values = [
      root.textContent,
      root.value,
      root.getAttribute?.('value'),
      root.getAttribute?.('href')?.replace(/^mailto:/i, ''),
    ].filter(Boolean);

    for (const value of values) {
      const matches = String(value).match(emailPattern) || [];
      for (const match of matches) {
        const email = match.trim().toLowerCase();
        if (isPlausibleAliasEmail(email)) {
          found.add(email);
        }
      }
    }
  }

  return [...found];
}

function isPlausibleAliasEmail(email) {
  if (!email || email.includes('example.com')) return false;
  const blockedDomains = [
    'simplelogin.io',
    'simplelogin.co',
    'proton.me',
    'protonmail.com',
  ];

  return !blockedDomains.some((domain) => email.endsWith(`@${domain}`));
}

async function waitForNewAliasEmail(existingEmails, timeout = 30000) {
  const start = Date.now();
  let lastKnownEmail = '';

  while (Date.now() - start < timeout) {
    throwIfStopped();

    throwIfSimpleLoginLoggedOut();

    const visibleEmails = collectVisibleAliasEmails();
    if (visibleEmails.length > 0) {
      lastKnownEmail = visibleEmails[0];
    }

    const nextEmail = visibleEmails.find((email) => !existingEmails.has(email));
    if (nextEmail) {
      return nextEmail;
    }

    await sleep(300);
  }

  if (lastKnownEmail) {
    return '';
  }

  throw new Error('SimpleLogin alias creation timed out. Check the page and retry.');
}

function isVisibleElement(el) {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  return style.display !== 'none'
    && style.visibility !== 'hidden'
    && rect.width > 0
    && rect.height > 0;
}
