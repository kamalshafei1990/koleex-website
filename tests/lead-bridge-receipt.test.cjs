const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const { createServer } = require("node:http");
const { once } = require("node:events");
const crypto = require("node:crypto");
const path = require("node:path");

function load(file, deps, env) {
  const filename = path.join(__dirname, "..", file);
  const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require(id) { assert.ok(Object.hasOwn(deps, id), id); return deps[id]; },
    process: { env }, fetch, URL, AbortSignal, console: { error() {} },
  }, { filename });
  return exports;
}

test("visitor sees success only when the configured Hub confirms the receipt", async () => {
  let mode, redirected = 0, received = 0;
  const key = "synthetic-test-bridge";
  const fixture = createServer(async (req, res) => {
    if (req.url === "/login") {
      redirected++;
      res.writeHead(200, { "Content-Type": "text/html" }).end("<h1>Sign in</h1>");
      return;
    }
    assert.equal(req.url, "/api/website/v1/leads");
    assert.equal(req.method, "POST");
    assert.equal(req.headers.authorization, "Bearer " + key);
    let body = "";
    for await (const chunk of req) body += chunk;
    assert.equal(JSON.parse(body).submissionId, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    received++;
    if (mode === "redirect302" || mode === "redirect307") {
      res.writeHead(mode === "redirect302" ? 302 : 307, { Location: "/login" }).end();
    } else if (mode === "html") {
      res.writeHead(200, { "Content-Type": "text/html" }).end("<h1>Sign in</h1>");
    } else {
      const [status, data] =
        mode === "valid" ? [200, { ok: true }] :
        mode === "false" ? [200, { ok: false }] :
        mode === "unrelated" ? [200, { state: "healthy" }] :
        mode === "conflict" ? [409, { code: "conflict" }] :
        mode === "rate_limited" ? [429, { code: "too_many" }] :
        [503, { code: "failed" }];
      res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    }
  });
  fixture.listen(0, "127.0.0.1");
  await once(fixture, "listening");
  try {
    const env = { HUB_URL: "http://127.0.0.1:" + fixture.address().port, WEBSITE_BRIDGE_KEY: key };
    const hub = load("src/lib/hub.ts", { react: { cache: fn => fn }, "node:crypto": crypto, "./asset-links": {} }, env);
    const route = load("src/app/api/leads/route.ts", {
      "next/server": { NextResponse: Response }, "@/lib/hub": hub, "@/i18n/config": { isLang: x => x === "en" },
    }, env);
    const statuses = [
      ["redirect302", 502], ["redirect307", 502], ["html", 502], ["false", 502],
      ["unrelated", 502], ["failure", 502], ["conflict", 409], ["rate_limited", 429], ["valid", 200],
    ];
    for (const [scenario, expectedStatus] of statuses) {
      mode = scenario;
      const result = await route.POST(new Request("https://website.test/api/leads", {
        method: "POST",
        headers: { origin: "https://website.test", host: "website.test", "content-type": "application/json" },
        body: JSON.stringify({ elapsed: 5000, lang: "en", submissionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }),
      }));
      assert.equal(result.status, expectedStatus, scenario);
      const json = await result.json();
      if (scenario === "valid") assert.equal(json.ok, true);
      else assert.equal(json.ok, undefined, scenario);
    }
    assert.equal(redirected, 0, "no redirect is replayed with visitor data");
    assert.equal(received, statuses.length, "one bridge request per visitor attempt");
  } finally {
    fixture.closeAllConnections();
    await new Promise(resolve => fixture.close(resolve));
  }
});
