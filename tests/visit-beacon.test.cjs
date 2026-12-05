const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomBytes } = require('node:crypto');
const { readFileSync, readdirSync, existsSync } = require('node:fs');
const { resolve, join, dirname } = require('node:path');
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
    if (id.startsWith('.')) return load(`${resolve(dirname(path), id)}.ts`, stubs);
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
  assert.deepEqual(Object.keys(payload).sort(), ['city', 'country', 'device', 'kind', 'path', 'placeHash', 'region', 'session']);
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
  assert.doesNotMatch(route, /@vercel\/functions|ua-parser|Bowser|GeoIP|x-vercel-ip-latitude|x-vercel-ip-longitude|x-vercel-ip-postal|Accept-CH|Critical-CH/);
  assert.doesNotMatch(read('package.json'), /@vercel\/functions|ua-parser|bowser|geoip/i);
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
  assert.equal(payload.city, null);
  assert.equal(payload.region, null);
  assert.equal(payload.device, 'desktop');
  assert.equal(payload.placeHash, createHmac('sha256', KEY).update('203.0.113.9').digest('hex'));
  assert.equal(calls[0].options.body.includes('203.0.113.9'), false);
  assert.equal(calls[0].options.body.includes(CHROME), false);
  assert.equal(Object.hasOwn(payload, 'ip'), false);
  assert.equal(Object.hasOwn(payload, 'userAgent'), false);
  assert.equal(Object.hasOwn(payload, 'latitude'), false);
  assert.equal(Object.hasOwn(payload, 'longitude'), false);
  assert.equal(Object.hasOwn(payload, 'postal'), false);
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

test('city is decoded from the Vercel header, plus becomes a space, and malformed or overlong values are omitted', async () => {
  const cases = [
    ['Beijing', 'Beijing'],
    ['  Los+Angeles  ', 'Los Angeles'],
    ['New+++York', 'New York'],
    ['%E5%8C%97%E4%BA%AC', '北京'],
    ['28', '28'],
    ['  ', null],
    ['+++', null],
    ['%', null],
    ['%ZZ', null],
    ['%E5%8C', null],
    ['A'.repeat(80), 'A'.repeat(80)],
    ['A'.repeat(81), null],
    ['Foo\u0001Bar', null],
  ];
  for (const [header, expected] of cases) {
    const calls = armHub();
    const response = await POST(request({ kind: 'start', path: '/' }, { 'x-vercel-ip-city': header }));
    assert.equal(response.status, 204, header);
    const payload = forwarded(calls);
    assert.equal(payload.city, expected, header);
    if (header !== expected && header.trim() !== '') {
      assert.equal(calls[0].options.body.includes(header.trim()), expected === header.trim());
    }
  }

  const encoded = '%E5%8C%97%E4%BA%AC';
  const calls = armHub();
  const response = await POST(request({ kind: 'start', path: '/' }, { 'x-vercel-ip-city': encoded }));
  assert.equal(response.status, 204);
  assert.equal(forwarded(calls).city, '北京');
  assert.equal(calls[0].options.body.includes(encoded), false);
});

test('an IP-like city, including a port, is omitted', async () => {
  const cases = [
    '203.0.113.9',
    '203.0.113.9:8080',
    '2001:db8::1',
    '[2001:db8::1]:443',
    '::1',
    '::ffff:192.0.2.1',
  ];
  for (const header of cases) {
    const calls = armHub();
    const response = await POST(request({ kind: 'start', path: '/' }, { 'x-vercel-ip-city': header }));
    assert.equal(response.status, 204, header);
    assert.equal(forwarded(calls).city, null, header);
    assert.equal(calls[0].options.body.includes(header), false, header);
  }
});

test('region is a 1–3 character ISO 3166-2 portion, otherwise omitted', async () => {
  const cases = [
    ['bj', 'BJ'],
    ['  zj  ', 'ZJ'],
    ['13', '13'],
    ['A', 'A'],
    ['AB1', 'AB1'],
    ['England', null],
    ['ABCD', null],
    ['b j', null],
    ['', null],
    ['BJ-1', null],
  ];
  for (const [header, expected] of cases) {
    const calls = armHub();
    const response = await POST(request({ kind: 'start', path: '/' }, { 'x-vercel-ip-country-region': header }));
    assert.equal(response.status, 204, header);
    assert.equal(forwarded(calls).region, expected, header);
  }
});

test('device is tablet, mobile, desktop, or omitted, and an iPad desktop site is desktop', async () => {
  const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const IPADOS = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 iPadOS/17.0 Safari/605.1.15';
  const ANDROID_TABLET = 'Mozilla/5.0 (Linux; Android 12; SM-T870) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  const ANDROID_PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
  const SILK = 'Mozilla/5.0 (Linux; Android 9; KFMAWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/86.3.13 like Chrome/86.0.4240.198 Safari/537.36';
  const PLAYBOOK = 'Mozilla/5.0 (PlayBook; U; RIM Tablet OS 2.1.0; en-US) AppleWebKit/536.1+ (KHTML, like Gecko) Version/7.2.1.0 Safari/536.2+';
  const GENERIC_TABLET = 'Mozilla/5.0 (Linux; Android 10; Some Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.0.0 Safari/537.36';
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const IPOD = 'Mozilla/5.0 (iPod touch; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0 Mobile/15E148 Safari/604.1';
  const WEBOS = 'Mozilla/5.0 (webOS/2.0; U; en-US) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36 Pre/1.0';
  const IEMOBILE = 'Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; Trident/6.0; IEMobile/10.0; ARM; Touch)';
  const OPERA_MINI = 'Opera/9.80 (iPhone; Opera Mini/7.0.5/27.1572; U; en) Presto/2.8.119 Version/11.10';
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Safari/605.1.15';
  const X11 = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0';
  const CROS = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  const LINUX_DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  const UNKNOWN = 'FooClient/1.0';

  const cases = [
    [{ 'user-agent': IPAD }, 'tablet'],
    [{ 'user-agent': IPADOS }, 'tablet'],
    [{ 'user-agent': ANDROID_TABLET }, 'tablet'],
    [{ 'user-agent': SILK }, 'tablet'],
    [{ 'user-agent': PLAYBOOK }, 'tablet'],
    [{ 'user-agent': GENERIC_TABLET }, 'tablet'],
    [{ 'user-agent': IPAD, 'sec-ch-ua-mobile': '?0' }, 'tablet'],
    [{ 'user-agent': ANDROID_PHONE }, 'mobile'],
    [{ 'user-agent': CUBOT }, 'mobile'],
    [{ 'user-agent': IPHONE }, 'mobile'],
    [{ 'user-agent': IPOD }, 'mobile'],
    [{ 'user-agent': WEBOS }, 'mobile'],
    [{ 'user-agent': IEMOBILE }, 'mobile'],
    [{ 'user-agent': OPERA_MINI }, 'mobile'],
    [{ 'user-agent': MAC, 'sec-ch-ua-mobile': '?1' }, 'mobile'],
    [{ 'user-agent': MAC, 'sec-ch-ua-mobile': '"?1"' }, 'mobile'],
    [{ 'user-agent': CHROME }, 'desktop'],
    [{ 'user-agent': MAC }, 'desktop'],
    [{ 'user-agent': X11 }, 'desktop'],
    [{ 'user-agent': CROS }, 'desktop'],
    [{ 'user-agent': LINUX_DESKTOP }, 'desktop'],
    [{ 'user-agent': MAC, 'sec-ch-ua-mobile': '?0' }, 'desktop'],
    [{ 'user-agent': MAC, 'sec-ch-ua-mobile': '"?0"' }, 'desktop'],
    [{ 'user-agent': CHROME, 'sec-ch-ua-mobile': '?0' }, 'desktop'],
    [{ 'user-agent': UNKNOWN }, null],
    [{ 'user-agent': '' }, null],
    [{ 'user-agent': UNKNOWN, 'sec-ch-ua-mobile': '1' }, null],
  ];
  for (const [headers, expected] of cases) {
    const calls = armHub();
    const response = await POST(request({ kind: 'start', path: '/' }, {
      ...headers,
      'x-vercel-ip-latitude': '39.9',
      'x-vercel-ip-longitude': '116.4',
      'x-vercel-ip-postal-code': '100000',
      'sec-ch-ua': '"Chromium";v="120"',
    }));
    const label = `${headers['user-agent'] || '(empty)'} ${headers['sec-ch-ua-mobile'] || ''}`.trim();
    assert.equal(response.status, 204, label);
    const payload = forwarded(calls);
    assert.equal(payload.device, expected, label);
    const body = calls[0].options.body;
    assert.equal(body.includes(headers['user-agent'] || 'unused'), false, label);
    assert.equal(body.includes('sec-ch-ua'), false, label);
    assert.equal(body.includes('39.9'), false, label);
    assert.equal(body.includes('116.4'), false, label);
    assert.equal(body.includes('100000'), false, label);
    assert.equal(Object.hasOwn(payload, 'userAgent'), false, label);
  }
});

test('a full place and device payload is forwarded together, still 204', async () => {
  const calls = armHub();
  const response = await POST(request({ kind: 'start', path: '/zh/coming-soon' }, {
    'x-vercel-ip-country': 'cn',
    'x-vercel-ip-city': 'Bei+jing',
    'x-vercel-ip-country-region': 'bj',
    'user-agent': CUBOT,
  }));
  assert.equal(response.status, 204);
  const payload = forwarded(calls);
  assert.equal(payload.country, 'CN');
  assert.equal(payload.city, 'Bei jing');
  assert.equal(payload.region, 'BJ');
  assert.equal(payload.device, 'mobile');
  assert.equal(payload.path, '/zh/coming-soon');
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
