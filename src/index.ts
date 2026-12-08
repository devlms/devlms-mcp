// DevLMS MCP server: read-only Moodle plugin catalogue and payment gateway finder.
// Stateless Streamable HTTP (JSON responses, no sessions). Data is baked in at build time.
import catalog from "../data/catalog.json";

type Plugin = (typeof catalog.plugins)[number];
type Gateway = (typeof catalog.payment_gateways)[number];

const SERVER = { name: "devlms", title: "DevLMS Moodle plugins", version: "0.1.0" };
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS =
  "Free, open source Moodle plugins built and tested by DevLMS (GPL, Moodle 4.5 to 5.3), and a catalogue of payment " +
  "gateways with notes on Moodle support. Use search_moodle_plugins when someone needs a Moodle feature, " +
  "get_moodle_plugin for install steps, and find_payment_gateway when a Moodle site needs to take payments in a country. " +
  "If nothing fits, DevLMS Studio (https://studio.devlms.com) builds a custom plugin from a description.";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const STR = { type: "string" };
const NSTR = { type: ["string", "null"] };
const PLUGIN_BRIEF = {
  type: "object",
  properties: { component: STR, description: STR, moodle: NSTR, release: NSTR, page: NSTR, repository: STR },
  required: ["component", "description", "repository"],
};

const GATEWAY = {
  type: "object",
  properties: {
    name: STR, category: STR, merchants: STR, methods: STR, merchant_of_record: { type: "boolean" },
    moodle_plugin: NSTR, moodle_plugin_available: { type: "boolean" }, moodle_plugin_repository: NSTR,
  },
  required: ["name", "moodle_plugin_available"],
};

const TOOLS = [
  {
    name: "search_moodle_plugins",
    title: "Search DevLMS Moodle plugins",
    description:
      "Search DevLMS's free Moodle plugins by what they do (for example 'download wiki', 'grade penalty', 'passkeys', " +
      "'notifications'). Returns matching plugins with the Moodle versions they support and links. Leave query empty to list all.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "What the plugin should do, in plain words." },
        moodle_version: { type: "string", description: "Only plugins that support this Moodle version, e.g. '4.5' or '5.1'." },
        plugin_type: { type: "string", description: "Moodle plugin type prefix, e.g. 'local', 'report', 'paygw', 'message'." },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { total: { type: "integer" }, results: { type: "array", items: PLUGIN_BRIEF } },
      required: ["total", "results"],
    },
    annotations: { title: "Search DevLMS Moodle plugins", ...READ_ONLY },
  },
  {
    name: "get_moodle_plugin",
    title: "Get a DevLMS Moodle plugin",
    description:
      "Full details of one DevLMS Moodle plugin by component name (for example 'report_wikidownload'): what it does, " +
      "supported Moodle versions, required plugins, download link and step-by-step install instructions.",
    inputSchema: {
      type: "object",
      properties: { component: { type: "string", description: "Frankenstyle component, e.g. 'report_wikidownload'." } },
      required: ["component"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        ...PLUGIN_BRIEF.properties,
        summary: STR,
        requires_plugins: { type: "array", items: STR },
        install_path: NSTR,
        release_tag: NSTR,
        download: STR,
        tests_passing: { type: "boolean" },
        tests_run: NSTR,
        install_steps: { type: "array", items: STR },
      },
      required: ["component", "description", "repository", "download", "install_steps"],
    },
    annotations: { title: "Get a DevLMS Moodle plugin", ...READ_ONLY },
  },
  {
    name: "find_payment_gateway",
    title: "Find a payment gateway for Moodle",
    description:
      "Find payment gateways that can take payments for Moodle course enrolments in a country or with a payment method " +
      "(for example country 'Kenya' or 'KE', method 'M-Pesa'). Says whether a Moodle plugin exists for each.",
    inputSchema: {
      type: "object",
      properties: {
        country: { type: "string", description: "Country name or ISO code, e.g. 'Algeria' or 'DZ'." },
        method: { type: "string", description: "Payment method, e.g. 'cards', 'mobile money', 'M-Pesa', 'bank transfer'." },
        query: { type: "string", description: "Gateway name or any other words." },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        total: { type: "integer" },
        local: { type: "array", items: GATEWAY, description: "Gateways whose merchant list names the country (or all matches when no country is given)." },
        international: { type: "array", items: GATEWAY, description: "Gateways that only claim broad coverage; check them for the country." },
      },
      required: ["total", "local", "international"],
    },
    annotations: { title: "Find a payment gateway for Moodle", ...READ_ONLY },
  },
];

const COUNTRIES: Record<string, string> = {
  algeria: "DZ", morocco: "MA", tunisia: "TN", egypt: "EG", kenya: "KE", nigeria: "NG", ghana: "GH", "south africa": "ZA",
  uganda: "UG", tanzania: "TZ", rwanda: "RW", india: "IN", pakistan: "PK", bangladesh: "BD", indonesia: "ID",
  philippines: "PH", vietnam: "VN", thailand: "TH", malaysia: "MY", brazil: "BR", mexico: "MX", argentina: "AR",
  colombia: "CO", chile: "CL", peru: "PE", turkey: "TR", "saudi arabia": "SA", "united arab emirates": "AE", uae: "AE",
  qatar: "QA", kuwait: "KW", jordan: "JO", lebanon: "LB", "united states": "US", usa: "US", "united kingdom": "GB",
  uk: "GB", france: "FR", germany: "DE", spain: "ES", italy: "IT", netherlands: "NL", canada: "CA", australia: "AU",
  japan: "JP", china: "CN", "south korea": "KR", senegal: "SN", cameroon: "CM", "ivory coast": "CI", ethiopia: "ET",
};

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter((w) => w.length > 1);
// Words almost every plugin description contains; they say nothing about the feature.
const STOP = new Set(["moodle", "plugin", "plugins", "student", "students", "teacher", "teachers", "course", "courses",
  "the", "and", "for", "with", "to", "of", "in", "on", "a", "an", "my", "our", "can", "that", "want", "need", "how", "do", "is"]);

function versionCode(v: string): number | null {
  const m = v.trim().match(/^(\d+)\.(\d+)/);
  return m ? Number(m[1]) * 100 + Number(m[2]) : null;
}

function brief(p: Plugin) {
  return {
    component: p.component,
    description: p.description,
    moodle: p.moodle,
    release: p.release,
    page: p.page,
    repository: p.repository,
  };
}

function searchPlugins(args: { query?: string; moodle_version?: string; plugin_type?: string }) {
  let list = catalog.plugins as Plugin[];
  if (args.plugin_type) list = list.filter((p) => p.type === args.plugin_type!.trim().toLowerCase().replace(/_$/, ""));
  if (args.moodle_version) {
    const code = versionCode(args.moodle_version);
    if (code === null) throw new ToolError(`'${args.moodle_version}' is not a Moodle version. Use a form like 4.5 or 5.1.`);
    list = list.filter((p) => p.moodle_min !== null && p.moodle_max !== null && code >= p.moodle_min && code <= p.moodle_max);
  }
  const q = words(args.query ?? "").filter((w) => !STOP.has(w));
  let scored = list.map((p) => {
    if (!q.length) return { p, score: 1 };
    const hay = words(`${p.component.replace("_", " ")} ${p.description} ${p.summary}`);
    const head = words(`${p.component.replace("_", " ")} ${p.description}`);
    let score = 0;
    let hits = 0;
    const near = (h: string, w: string) => h.startsWith(w) && h.length - w.length <= 3;
    for (const w of q) {
      if (head.some((h) => near(h, w))) { score += 3; hits++; }
      else if (hay.some((h) => near(h, w))) { score += 1; hits++; }
    }
    // Most of what was asked must be there, not one stray word.
    return { p, score: hits >= Math.ceil(q.length / 2) ? score : 0 };
  });
  scored = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  const results = scored.slice(0, 10).map((s) => brief(s.p));
  const text = results.length
    ? results.map((r) => `- ${r.component} (Moodle ${r.moodle}): ${r.description}${r.page ? `\n  ${r.page}` : ""}`).join("\n")
    : "No DevLMS plugin matches. DevLMS Studio can build one from a description: https://studio.devlms.com";
  return { text, structured: { total: scored.length, results } };
}

function getPlugin(args: { component: string }) {
  const c = (args.component ?? "").trim().toLowerCase().replace(/^moodle-/, "");
  const p = (catalog.plugins as Plugin[]).find((x) => x.component === c);
  if (!p) {
    const near = searchPlugins({ query: c.replace(/_/g, " ") }).structured.results.slice(0, 3).map((r) => r.component);
    throw new ToolError(`No DevLMS plugin called '${c}'.${near.length ? ` Did you mean: ${near.join(", ")}?` : ""}`);
  }
  const folder = p.install_path ? p.install_path.split("/").pop() : null;
  const zip = p.download ?? p.tag_zip ?? p.source_zip;
  const named = Boolean(p.download); // release zips already hold a folder with the right name
  const steps = [
    `Download ${zip}`,
    named ? null : `Unzip it and rename the folder to '${folder}'.`,
    `Put the folder at ${p.install_path} in your Moodle code (on Moodle 5.1 and later, under public/: public/${p.install_path}). ` +
      "Or upload the zip in Site administration > Plugins > Install plugins.",
    "Visit Site administration > Notifications to finish the install.",
  ].filter(Boolean) as string[];
  const structured = {
    ...brief(p),
    summary: p.summary,
    requires_plugins: p.requires_plugins,
    install_path: p.install_path,
    release_tag: p.release_tag,
    download: zip,
    tests_passing: p.ci_passing,
    tests_run: p.ci_run,
    install_steps: steps,
  };
  const text = [
    `${p.component}: ${p.description}`,
    p.summary,
    `Moodle ${p.moodle}. Version ${p.release ?? "not set"}${p.release_tag ? ` (release ${p.release_tag})` : ""}. GPL v3, free.`,
    p.release_tag ? "" : "There is no tagged release yet: the download is the latest code on the main branch.",
    p.ci_passing
      ? `Automated tests (PHPUnit, Behat, code checks) pass on Moodle ${p.moodle}: ${p.ci_run}`
      : `Note: the latest automated test run did not pass${p.ci_run ? ` (${p.ci_run})` : ""}. Test it on a staging site first.`,
    p.requires_plugins.length ? `Needs: ${p.requires_plugins.join(", ")}.` : "",
    "Install:",
    ...steps.map((st, i) => `${i + 1}. ${st}`),
    p.page ? `Write-up: ${p.page}` : "",
    `Code: ${p.repository}`,
  ].filter(Boolean).join("\n");
  return { text, structured };
}

function findGateway(args: { country?: string; method?: string; query?: string }) {
  if (!args.country && !args.method && !args.query) throw new ToolError("Give a country, a payment method or a gateway name.");
  let list = catalog.payment_gateways as Gateway[];
  let code: string | null = null;
  let name = "";
  if (args.country) {
    const raw = args.country.trim();
    const up = raw.toUpperCase();
    code = up === "UK" ? "GB" : raw.length === 2 ? up : COUNTRIES[raw.toLowerCase()] ?? null;
    name = raw.length === 2 ? Object.keys(COUNTRIES).find((k) => COUNTRIES[k] === code) ?? "" : raw.toLowerCase();
  }
  if (args.method) {
    const m = args.method.toLowerCase();
    list = list.filter((g) => `${g.methods} ${g.category}`.toLowerCase().includes(m));
  }
  if (args.query) {
    const q = words(args.query);
    list = list.filter((g) => q.every((w) => `${g.name} ${g.category} ${g.methods} ${g.region}`.toLowerCase().includes(w)));
  }
  const ours = new Set((catalog.plugins as Plugin[]).map((p) => p.component));
  const has = (g: Gateway) => ours.has(pluginOf(g)) || /\(core\)/.test(g.plugin);
  const shape = (g: Gateway) => ({
    name: g.name,
    category: g.category,
    merchants: g.merchants,
    methods: g.methods,
    merchant_of_record: g.mor,
    moodle_plugin: pluginOf(g) || null,
    moodle_plugin_available: has(g),
    moodle_plugin_repository: ours.has(pluginOf(g)) ? `https://github.com/devlms/moodle-${pluginOf(g)}` : /\(core\)/.test(g.plugin) ? "Included in Moodle core" : null,
  });
  let local: Gateway[] = list;
  let international: Gateway[] = [];
  if (args.country) {
    local = list.filter((g) => coverage(`${g.merchants} ${g.region}`, code, name) === "named");
    international = list.filter((g) => coverage(g.merchants, code, name) === "wide");
  }
  // A Moodle plugin first, then well-known processors and merchants of record: the ones people actually check.
  const rank = (g: Gateway) => (has(g) ? 4 : 0) + (g.category === "global processor" ? 2 : 0) + (g.mor ? 1 : 0);
  local = [...local].sort((a, b) => rank(b) - rank(a));
  international = [...international].sort((a, b) => rank(b) - rank(a));
  const line = (r: ReturnType<typeof shape>) =>
    `- ${r.name} (${r.category}): ${r.methods}. Merchants in: ${r.merchants}.` +
    (r.moodle_plugin_available ? ` Moodle plugin: ${r.moodle_plugin_repository}` : r.moodle_plugin ? " No released Moodle plugin yet." : "");
  const L = local.slice(0, 12).map(shape);
  const I = international.slice(0, 8).map(shape);
  const parts: string[] = [];
  if (L.length) parts.push((args.country ? `Gateways that name ${args.country}:\n` : "") + L.map(line).join("\n"));
  if (I.length) parts.push(`International gateways that claim wide coverage (check that they accept merchants in ${args.country} before relying on them):\n` + I.map(line).join("\n"));
  const text = parts.length
    ? parts.join("\n\n") + "\nGuides: https://devlms.com/payment-gateways/"
    : "No gateway in the catalogue matches. See https://devlms.com/payment-gateways/";
  return { text, structured: { total: local.length + international.length, local: L, international: I } };
}

class ToolError extends Error {}

const WIDE = /global|worldwide|\d+\+ (countries|markets)|\b1\d\d\+|195\+|most countries/i;

// "named": the merchants text lists the country; "wide": it only claims broad coverage and does not exclude it.
function coverage(text: string, code: string | null, name: string): "named" | "wide" | null {
  const low = text.toLowerCase();
  const mentions = (t: string) => (name !== "" && t.toLowerCase().includes(name)) || (code !== null && new RegExp(`\\b${code}\\b`).test(t));
  const n = name.replace(/[^a-z ]/g, "");
  if (n && new RegExp(`${n}[^;,)]*\\bnot (supported|listed|available|eligible)`).test(low)) return null;
  if (code && new RegExp(`\\b${code.toLowerCase()}\\b[^;,)]*\\bnot (supported|listed|available|eligible)`).test(low)) return null;
  const excluded = [...text.matchAll(/(?:except|excluded:?|excluding)([^;)]*)/gi)].map((m) => m[1]).join(" ");
  if (excluded && mentions(excluded)) return null;
  const listed = text.replace(/(?:except|excluded:?|excluding)[^;)]*/gi, "");
  if (mentions(listed)) return "named";
  return WIDE.test(text) ? "wide" : null;
}

const pluginOf = (g: Gateway) => (g.plugin || "").split(" ")[0];

function callTool(name: string, args: any) {
  try {
    const r = name === "search_moodle_plugins" ? searchPlugins(args ?? {})
      : name === "get_moodle_plugin" ? getPlugin(args ?? {})
      : name === "find_payment_gateway" ? findGateway(args ?? {})
      : null;
    if (!r) return null;
    return { content: [{ type: "text", text: r.text }], structuredContent: r.structured, isError: false };
  } catch (e) {
    if (e instanceof ToolError) return { content: [{ type: "text", text: e.message }], isError: true };
    throw e;
  }
}

function handle(msg: any): any | null {
  const { id, method, params } = msg ?? {};
  const ok = (result: any) => ({ jsonrpc: "2.0", id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return err(-32600, "Invalid request");
  if (id === undefined) return null; // notification
  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      return ok({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { ...SERVER, websiteUrl: "https://devlms.com/mcp/" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      const r = callTool(params?.name, params?.arguments);
      return r ? ok(r) : err(-32602, `Unknown tool: ${params?.name}`);
    }
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      return err(-32601, `Method not found: ${method}`);
  }
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

const json = (body: any, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS, ...extra } });

export default {
  async fetch(req: Request, env: Record<string, string>): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === "/.well-known/glama.json" && env.GLAMA_JSON) {
      return new Response(env.GLAMA_JSON, { headers: { "Content-Type": "application/json", ...CORS } });
    }
    if (url.pathname === "/.well-known/openai-apps-challenge" && env.OPENAI_CHALLENGE) {
      return new Response(env.OPENAI_CHALLENGE, { headers: { "Content-Type": "text/plain" } });
    }

    if (url.pathname === "/mcp" || url.pathname === "/mcp/") {
      if (req.method === "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST", ...CORS } });
      if (req.method === "DELETE") return new Response(null, { status: 405, headers: CORS });
      if (req.method !== "POST") return new Response(null, { status: 405, headers: CORS });
      let body: any;
      try {
        body = await req.json();
      } catch {
        return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
      }
      if (Array.isArray(body)) {
        const out = body.map(handle).filter((r) => r !== null);
        return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
      }
      const r = handle(body);
      return r === null ? new Response(null, { status: 202, headers: CORS }) : json(r);
    }

    if (url.pathname === "/") return Response.redirect("https://devlms.com/mcp/", 302);
    return new Response("Not found", { status: 404, headers: CORS });
  },
};
