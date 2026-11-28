const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomBytes } = require('node:crypto');
const { readFileSync, readdirSync, existsSync } = require('node:fs');
const { resolve, join } = require('node:path');
const ts = require('typescript');
const { NextRequest } = require('next/server');

const root = resolve(__dirname, '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

function load(path, stubs = {}) {
  const code = ts.transpileModule(read(path), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const mod = { exports: {} };
  const localRequire = (id) => {
    if (Object.hasOwn(stubs, id)) return stubs[id];
    if (id.startsWith('@/')) return load(`src/${id.slice(2)}.ts`, stubs);
    return require(id);
  };
  new Function('require', 'module', 'exports', code)(localRequire, mod, mod.exports);
  return mod.exports;
}

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const CUBOT = 'Mozilla/5.0 (Linux; Android 10; CUBOT Note 20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.210 Mobile Safari/537.36';
const KEY = 'synthetic-test-key';
const ORIGIN = 'https://www.koleexgroup.com';

const state = { cookie: undefined, draft: false, cookiesThrow: false };
const headerStub = {
  cookies: async () => {
    if (state.cookiesThrow) throw new Error('cookies unavailable');
    return {
      get: (name) => (name === 'kx_vs' && state.cookie ? { name, value: state.cookie } : undefined),
    };
  },
  draftMode: async () => {
    if (state.draft === 'throw') throw new Error('draft unavailable');
    return { isEnabled: state.draft === true };
  },
};

const envNames = ['WEBSITE_BRIDGE_KEY', 'HUB_URL', 'COMING_SOON'];
const originalEnv = Object.fromEntries(envNames.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;
const originalError = console.error;

function restoreEnv() {
  for (const key of envNames) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
}

beforeEach(() => {
  process.env.HUB_URL = 'https://hub.example.test';
  process.env.WEBSITE_BRIDGE_KEY = KEY;
  state.cookie = undefined;
  state.draft = false;
  state.cookiesThrow = false;
});

afterEach(() => {
  global.fetch = originalFetch;
  console.error = originalError;
  restoreEnv();
});

process.env.HUB_URL = 'https://hub.example.test/';
process.env.WEBSITE_BRIDGE_KEY = KEY;
const { POST, dynamic } = load('src/app/api/visit/route.ts', { 'next/headers': headerStub });

function silence() {
  console.error = () => {};
}

function request(body, headers = {}) {
  const h = new Headers(headers);
  if (!h.has('origin')) h.set('origin', ORIGIN);
  if (!h.has('x-forwarded-host') && !h.has('host')) h.set('x-forwarded-host', 'www.koleexgroup.com');
  if (!h.has('user-agent')) h.set('user-agent', CHROME);
  return new NextRequest(`${ORIGIN}/api/visit`, {
    method: 'POST',
    headers: h,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function armHub(status = 200) {
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (status === 'throw') throw new Error('offline');
    return new Response(status === 200 ? '{"ok":true}' : 'no', {
      status: status === 200 ? 200 : status,
      headers: { 'content-type': 'application/json' },
    });
  };
  return calls;
}

function forwarded(calls) {
  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, 'https://hub.example.test/api/website/v1/visits');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, `Bearer ${KEY}`);
  assert.equal(options.cache, 'no-store');
  const payload = JSON.parse(options.body);
  assert.deepEqual(Object.keys(payload).sort(), ['country', 'kind', 'path', 'placeHash', 'session']);
  return payload;
}

function cookieOf(response) {
  return response.headers.get('set-cookie');
}

test('POST /api/visit is dynamic and the beacon is mounted only on the Coming Soon tree', () => {
  assert.equal(dynamic, 'force-dynamic');
  const hits = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        walk(path);
      } else if (/\.(tsx?|css)$/.test(entry.name) && read(path.slice(root.length + 1)).includes('VisitBeacon')) {
        hits.push(path.slice(root.length + 1));
      }
    }
  };
  walk(resolve(root, 'src'));
  assert.deepEqual(hits.sort(), [
    'src/components/coming-soon/ComingSoon.tsx',
    'src/components/coming-soon/VisitBeacon.tsx',
  ]);
  const beacon = read('src/components/coming-soon/VisitBeacon.tsx');
  const route = read('src/app/api/visit/route.ts');
  assert.match(beacon, /credentials:\s*"include"/);
  assert.match(beacon, /keepalive:\s*true/);
  assert.match(beacon, /sendBeacon\("\/api\/visit"/);
  assert.match(beacon, /VISIT_HEARTBEAT_MS = 45_000/);
  assert.doesNotMatch(beacon, /NEXT_PUBLIC_|WEBSITE_BRIDGE_KEY|hub\.koleexgroup\.com|https?:\/\//);
  assert.match(route, /hubPost\("\/visits"/);
  assert.doesNotMatch(route, /NEXT_PUBLIC_|console\.|cron/);
  assert.doesNotMatch(read('src/lib/coming-soon.ts'), /\/api\/visit|\/visits/);
  assert.doesNotMatch(read('src/app/[lang]/coming-soon/page.tsx'), /VisitBeacon|\/api\/visit/);
  assert.equal(existsSync(resolve(root, 'vercel.json')), false);
});

test('a real start is forwarded once, with a new HttpOnly session and no raw address', async () => {
  const calls = armHub();
  const response = await POST(request(
    { kind: 'start', path: '/en/coming-soon', session: 'f'.repeat(32), country: 'US', ip: '203.0.113.9' },
    { 'x-vercel-ip-country': 'eg', 'x-forwarded-for': '203.0.113.9, 198.51.100.2', 'user-agent': CHROME },
  ));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), '');
  const setCookie = cookieOf(response);
  assert.match(setCookie, /^kx_vs=([a-f0-9]{32});/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=lax/);
  assert.match(setCookie, /Path=\//);
  assert.match(setCookie, /Max-Age=21600/);
  assert.doesNotMatch(setCookie, /Domain=/);
  const session = setCookie.match(/^kx_vs=([a-f0-9]{32})/)[1];
  const payload = forwarded(calls);
  assert.equal(payload.kind, 'start');
  assert.equal(payload.path, '/en/coming-soon');
  assert.equal(payload.session, session);
  assert.notEqual(payload.session, 'f'.repeat(32));
  assert.equal(payload.country, 'EG');
  assert.equal(payload.placeHash, createHmac('sha256', KEY).update('203.0.113.9').digest('hex'));
  assert.equal(calls[0].options.body.includes('203.0.113.9'), false);
  assert.equal(calls[0].options.body.includes(CHROME), false);
  assert.equal(Object.hasOwn(payload, 'ip'), false);
});

test('the same browser keeps its session for the cookie lifetime and does not remint it', async () => {
  const existing = randomBytes(16).toString('hex').toUpperCase();
  state.cookie = existing;
  for (const kind of ['heartbeat', 'end']) {
    const calls = armHub();
    const response = await POST(request({ kind, path: '/' }, { 'x-vercel-ip-country': 'CN' }));
    assert.equal(response.status, 204);
    assert.equal(cookieOf(response), null);
    const payload = forwarded(calls);
    assert.equal(payload.kind, kind);
    assert.equal(payload.path, '/');
    assert.equal(payload.session, existing.toLowerCase());
    assert.equal(payload.country, 'CN');
  }
});

test('an empty or garbage session is replaced; a still-empty session is not forwarded', async () => {
  state.cookie = 'not-a-session';
  const calls = armHub();
  const response = await POST(request({ kind: 'start', path: '/zh/coming-soon' }));
  assert.equal(response.status, 204);
  const session = cookieOf(response).match(/^kx_vs=([a-f0-9]{32})/)[1];
  assert.equal(forwarded(calls).session, session);
  assert.notEqual(session, 'not-a-session');
});

test('cross-site, oversize, bad JSON, and a bad kind or path are 204 and do not call the Hub', async () => {
  const cases = [
    request({ kind: 'start', path: '/' }, { origin: 'https://evil.test' }),
    request({ kind: 'start', path: '/' }, { origin: 'not a url' }),
    request({ kind: 'start', path: '/' }, { origin: '' }),
    request({ kind: 'start', path: '/' }, { 'x-forwarded-host': '', host: '' }),
    request('x'.repeat(2049)),
    request(''),
    request('null'),
    request('[1]'),
    request({ kind: 'look', path: '/' }),
    request({ kind: 'start' }),
    request({ kind: 'start', path: 'en/coming-soon' }),
    request({ kind: 'start', path: '//evil.test' }),
    request({ kind: 'start', path: '/en/coming-soon?x=1' }),
    request({ kind: 'start', path: `/${'a'.repeat(200)}` }),
  ];
  for (const req of cases) {
    const calls = armHub();
    const response = await POST(req);
    assert.equal(response.status, 204);
    assert.equal(cookieOf(response), null);
    assert.equal(calls.length, 0);
  }
});

test('a 2 KB body is accepted and unknown fields are not forwarded', async () => {
  const prefix = '{"kind":"start","path":"/","pad":"';
  const suffix = '"}';
  const body = prefix + 'x'.repeat(2048 - prefix.length - suffix.length) + suffix;
  assert.equal(body.length, 2048);
  const calls = armHub();
  const response = await POST(request(body));
  assert.equal(response.status, 204);
  const payload = forwarded(calls);
  assert.equal(payload.path, '/');
  assert.equal(payload.kind, 'start');
  assert.equal(Object.hasOwn(payload, 'pad'), false);
});

test('scripted clients are dropped; a normal browser and a Cubot phone are not', async () => {
  const bots = [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)',
    'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)',
    'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.0.0 Mobile Safari/537.36 (compatible; Bytespider)',
    'curl/8.4.0',
    'Wget/1.21',
    'python-requests/2.31.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36',
    'Scrapy/2.11.0',
  ];
  for (const ua of bots) {
    const calls = armHub();
    const response = await POST(request({ kind: 'start', path: '/' }, { 'user-agent': ua }));
    assert.equal(response.status, 204, ua);
    assert.equal(calls.length, 0, ua);
    assert.equal(cookieOf(response), null, ua);
  }
  for (const ua of [CHROME, CUBOT, '']) {
    const calls = armHub();
    const response = await POST(request({ kind: 'heartbeat', path: '/en/coming-soon' }, ua ? { 'user-agent': ua } : { 'user-agent': '' }));
    assert.equal(response.status, 204, ua || '(empty)');
    assert.equal(forwarded(calls).kind, 'heartbeat', ua || '(empty)');
  }
});

test('draft mode and a Hub preview iframe are dropped; a top-level visit from the Hub is not', async () => {
  state.draft = true;
  let calls = armHub();
  let response = await POST(request({ kind: 'start', path: '/en/coming-soon' }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 0);
  assert.equal(cookieOf(response), null);

  state.draft = false;
  calls = armHub();
  response = await POST(request({ kind: 'start', path: '/' }, {
    'sec-fetch-dest': 'iframe',
    referer: 'https://hub.koleexgroup.com/website',
  }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 0);

  calls = armHub();
  response = await POST(request({ kind: 'start', path: '/' }, {
    'sec-fetch-dest': 'document',
    referer: 'https://hub.koleexgroup.com/website',
  }));
  assert.equal(forwarded(calls).kind, 'start');

  calls = armHub();
  response = await POST(request({ kind: 'start', path: '/' }, {
    'sec-fetch-dest': 'iframe',
    referer: 'https://hub.koleexgroup.com.evil.test/website',
  }));
  assert.equal(forwarded(calls).kind, 'start');

  calls = armHub();
  response = await POST(request({ kind: 'start', path: '/' }, {
    'sec-fetch-dest': 'iframe',
    referer: 'https://www.koleexgroup.com/',
  }));
  assert.equal(forwarded(calls).kind, 'start');
});

test('a missing key, a Hub 5xx, a Hub outage, and a thrown read are 204 and do not retry', async () => {
  delete process.env.WEBSITE_BRIDGE_KEY;
  let calls = armHub();
  let response = await POST(request({ kind: 'start', path: '/' }, { 'x-real-ip': '2001:db8::1' }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 0);
  assert.match(cookieOf(response), /^kx_vs=[a-f0-9]{32};/);

  process.env.WEBSITE_BRIDGE_KEY = KEY;
  silence();
  calls = armHub(503);
  response = await POST(request({ kind: 'start', path: '/' }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 1);

  calls = armHub('throw');
  response = await POST(request({ kind: 'heartbeat', path: '/' }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 1);

  state.cookiesThrow = true;
  calls = armHub();
  response = await POST(request({ kind: 'start', path: '/' }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 0);
  assert.equal(cookieOf(response), null);

  state.cookiesThrow = false;
  state.draft = 'throw';
  calls = armHub();
  response = await POST(request({ kind: 'start', path: '/' }));
  assert.equal(response.status, 204);
  assert.equal(calls.length, 0);
});

test('country is the Vercel code or null, and a missing address hashes to null', async () => {
  let calls = armHub();
  await POST(request({ kind: 'start', path: '/' }, { 'x-vercel-ip-country': 'Egypt' }));
  assert.equal(forwarded(calls).country, null);

  calls = armHub();
  await POST(request({ kind: 'start', path: '/' }));
  const payload = forwarded(calls);
  assert.equal(payload.country, null);
  assert.equal(payload.placeHash, null);
});

test('hubPost still returns 503 without a key and 502 when the Hub does not answer, without retrying', async () => {
  delete process.env.WEBSITE_BRIDGE_KEY;
  process.env.HUB_URL = 'https://hub.example.test';
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    throw new Error('offline');
  };
  silence();
  const { hubPost } = load('src/lib/hub.ts', { 'next/headers': headerStub });
  assert.deepEqual(await hubPost('/visits', { kind: 'start' }), { status: 503, data: null });
  assert.equal(calls, 0);
  process.env.WEBSITE_BRIDGE_KEY = KEY;
  assert.deepEqual(await hubPost('/visits', { kind: 'start' }), { status: 502, data: null });
  assert.equal(calls, 1);
});

test('the beacon starts, heartbeats every 45s while visible, and ends once when the tab hides', async () => {
  const posts = [];
  const listeners = { document: new Map(), window: new Map() };
  let interval = null;
  let intervalMs = 0;
  const previous = {
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    fetch: global.fetch,
  };
  const restore = (name, descriptor) => {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  };
  global.window = {
    location: { pathname: '/en/coming-soon' },
    setInterval: (fn, ms) => {
      interval = fn;
      intervalMs = ms;
      return 7;
    },
    clearInterval: () => {
      interval = null;
    },
    addEventListener: (name, fn) => listeners.window.set(name, fn),
    removeEventListener: (name, fn) => {
      if (listeners.window.get(name) === fn) listeners.window.delete(name);
    },
  };
  global.document = {
    visibilityState: 'visible',
    addEventListener: (name, fn) => listeners.document.set(name, fn),
    removeEventListener: (name, fn) => {
      if (listeners.document.get(name) === fn) listeners.document.delete(name);
    },
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    writable: true,
    value: {
      sendBeacon: (url, blob) => {
        posts.push({ via: 'beacon', url, blob });
        return true;
      },
    },
  });
  global.fetch = async (url, options) => {
    posts.push({ via: 'fetch', url, options });
    return new Response(null, { status: 204 });
  };
  try {
    const effects = [];
    const { VisitBeacon, VISIT_HEARTBEAT_MS } = load('src/components/coming-soon/VisitBeacon.tsx', {
      react: { useEffect: (fn) => { effects.push(fn); } },
    });
    assert.equal(VisitBeacon(), null);
    const cleanup = effects[0]();
    assert.equal(posts.length, 1);
    assert.equal(posts[0].via, 'fetch');
    assert.equal(posts[0].url, '/api/visit');
    assert.equal(posts[0].options.method, 'POST');
    assert.equal(posts[0].options.credentials, 'include');
    assert.equal(posts[0].options.keepalive, true);
    assert.deepEqual(JSON.parse(posts[0].options.body), { kind: 'start', path: '/en/coming-soon' });
    assert.equal(intervalMs, VISIT_HEARTBEAT_MS);
    assert.equal(intervalMs, 45000);

    interval();
    assert.deepEqual(JSON.parse(posts[1].options.body), { kind: 'heartbeat', path: '/en/coming-soon' });

    global.document.visibilityState = 'hidden';
    listeners.document.get('visibilitychange')();
    assert.equal(interval, null);
    assert.equal(posts[2].via, 'beacon');
    assert.equal(posts[2].url, '/api/visit');
    assert.deepEqual(JSON.parse(await posts[2].blob.text()), { kind: 'end', path: '/en/coming-soon' });
    assert.equal(posts[2].blob.type, 'application/json');

    listeners.window.get('pagehide')();
    assert.equal(posts.length, 3);

    global.document.visibilityState = 'visible';
    listeners.document.get('visibilitychange')();
    assert.deepEqual(JSON.parse(posts[3].options.body), { kind: 'heartbeat', path: '/en/coming-soon' });
    assert.equal(typeof interval, 'function');

    globalThis.navigator.sendBeacon = () => false;
    global.document.visibilityState = 'hidden';
    listeners.document.get('visibilitychange')();
    assert.equal(posts.at(-1).via, 'fetch');
    assert.equal(JSON.parse(posts.at(-1).options.body).kind, 'end');

    global.document.visibilityState = 'visible';
    listeners.document.get('visibilitychange')();
    global.fetch = async () => {
      throw new Error('offline');
    };
    assert.doesNotThrow(() => interval());
    globalThis.navigator.sendBeacon = () => {
      throw new Error('beacon failed');
    };
    global.document.visibilityState = 'hidden';
    assert.doesNotThrow(() => listeners.document.get('visibilitychange')());
    assert.doesNotThrow(() => listeners.window.get('pagehide')());

    cleanup();
    assert.equal(listeners.document.has('visibilitychange'), false);
    assert.equal(listeners.window.has('pagehide'), false);
    assert.equal(interval, null);
  } finally {
    restore('window', previous.window);
    restore('document', previous.document);
    restore('navigator', previous.navigator);
    global.fetch = previous.fetch;
  }
});
