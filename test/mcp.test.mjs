// Runs against MCP_URL (default: local wrangler dev).
import test from "node:test";
import assert from "node:assert/strict";

const URL_ = process.env.MCP_URL ?? "http://localhost:8788/mcp";
let n = 0;
async function rpc(method, params) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }),
  });
  assert.equal(r.status, 200);
  return r.json();
}
const call = async (name, args) => (await rpc("tools/call", { name, arguments: args })).result;

test("initialize echoes a supported protocol and names the server", async () => {
  const r = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(r.result.protocolVersion, "2025-06-18");
  assert.equal(r.result.serverInfo.name, "devlms");
  assert.ok(r.result.capabilities.tools);
});

test("unknown protocol falls back to the newest", async () => {
  const r = await rpc("initialize", { protocolVersion: "1999-01-01", capabilities: {} });
  assert.equal(r.result.protocolVersion, "2025-11-25");
});

test("notifications get 202 and no body", async () => {
  const r = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  assert.equal(r.status, 202);
});

test("three read-only tools", async () => {
  const { result } = await rpc("tools/list");
  assert.deepEqual(result.tools.map((t) => t.name).sort(), ["find_payment_gateway", "get_moodle_plugin", "search_moodle_plugins"]);
  for (const t of result.tools) assert.equal(t.annotations.readOnlyHint, true);
});

test("search finds the wiki download plugin", async () => {
  const r = await call("search_moodle_plugins", { query: "download wiki" });
  assert.equal(r.structuredContent.results[0].component, "report_wikidownload");
});

test("version filter drops plugins outside the range", async () => {
  const r = await call("search_moodle_plugins", { moodle_version: "3.11" });
  assert.equal(r.structuredContent.total, 0);
  const bad = await call("search_moodle_plugins", { moodle_version: "latest" });
  assert.equal(bad.isError, true);
});

test("type filter", async () => {
  const r = await call("search_moodle_plugins", { plugin_type: "paygw" });
  assert.ok(r.structuredContent.results.length >= 4);
  assert.ok(r.structuredContent.results.every((p) => p.component.startsWith("paygw_")));
});

test("get plugin gives the subplugin install path", async () => {
  const r = await call("get_moodle_plugin", { component: "paygw_chargily" });
  assert.equal(r.structuredContent.install_path, "payment/gateway/chargily");
  assert.match(r.content[0].text, /Site administration > Notifications/);
});

test("unknown plugin is a tool error with suggestions", async () => {
  const r = await call("get_moodle_plugin", { component: "report_wiki" });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /report_wikidownload/);
});

test("Algeria gateways include Chargily with its plugin and skip ones that exclude Algeria", async () => {
  const r = await call("find_payment_gateway", { country: "Algeria" });
  const list = [...r.structuredContent.local, ...r.structuredContent.international];
  const names = list.map((g) => g.name);
  assert.ok(names.includes("Chargily Pay"));
  assert.ok(!names.includes("Stripe Managed Payments"));
  const c = list.find((g) => g.name === "Chargily Pay");
  assert.equal(c.moodle_plugin_available, true);
});

test("country code and method", async () => {
  const r = await call("find_payment_gateway", { country: "KE", method: "M-Pesa" });
  assert.ok(r.structuredContent.local.some((g) => /M-Pesa/i.test(g.methods)));
});

test("gateway needs some input", async () => {
  assert.equal((await call("find_payment_gateway", {})).isError, true);
});

test("unknown method is a JSON-RPC error", async () => {
  const r = await rpc("nope/nope");
  assert.equal(r.error.code, -32601);
});

test("common words alone do not match; Studio is offered", async () => {
  const r = await call("search_moodle_plugins", { query: "stop students sharing accounts" });
  assert.equal(r.structuredContent.total, 0);
  assert.match(r.content[0].text, /studio\.devlms\.com/);
});

test("every tool declares an output schema and explicit hints", async () => {
  const { result } = await rpc("tools/list");
  for (const t of result.tools) {
    assert.equal(t.outputSchema.type, "object", t.name);
    for (const k of ["readOnlyHint", "destructiveHint", "openWorldHint"]) assert.equal(typeof t.annotations[k], "boolean");
  }
});

test("UK maps to GB and US finds Stripe among international options", async () => {
  const uk = await call("find_payment_gateway", { country: "UK" });
  assert.ok(uk.structuredContent.total > 0);
  const us = await call("find_payment_gateway", { country: "United States" });
  const all = [...us.structuredContent.local, ...us.structuredContent.international].map((g) => g.name);
  assert.ok(all.includes("Stripe"), "Stripe missing for US");
});

test("gateways that only claim wide coverage are kept apart from ones naming the country", async () => {
  const r = await call("find_payment_gateway", { country: "Algeria" });
  assert.ok(r.structuredContent.local.some((g) => g.name === "Chargily Pay"));
  assert.ok(!r.structuredContent.local.some((g) => /PayPal/.test(g.name)));
  assert.match(r.content[0].text, /check/i);
});

test("DE and IN return local gateways", async () => {
  for (const c of ["DE", "IN"]) {
    const r = await call("find_payment_gateway", { country: c });
    assert.ok(r.structuredContent.local.length > 0, c);
  }
});

test("a plugin without a release says the download is the latest code", async () => {
  const r = await call("get_moodle_plugin", { component: "antivirus_activecontent" });
  assert.match(r.structuredContent.download, /refs\/(heads|tags)\//);
  if (!r.structuredContent.release_tag) assert.match(r.content[0].text, /no tagged release/i);
});

test("a failed report upload does not count as failed tests", async () => {
  // message_ntfy's last CI run failed only in "Publish reports"; its test jobs passed.
  const r = await call("get_moodle_plugin", { component: "message_ntfy" });
  assert.equal(r.structuredContent.tests_passing, true);
  assert.match(r.content[0].text, /automated tests .*pass/i);
});

test("'Algeria NOT listed' is an exclusion, 'NOT on exclusion list' is not", async () => {
  const r = await call("find_payment_gateway", { country: "Algeria" });
  const names = [...r.structuredContent.local, ...r.structuredContent.international].map((g) => g.name);
  assert.ok(!names.includes("Creem"));
  assert.ok(!names.some((n) => n.startsWith("Dodo")));
  assert.ok(names.includes("Paddle"));
});
