# DevLMS for AI assistants (MCP server and plugin)

Ask your assistant for a Moodle feature and get a free, tested Moodle plugin that does it, with the Moodle versions it supports and install steps. Ask how to take course payments in a country and get the payment gateways that work there, with the ones that already have a Moodle plugin first.

Server URL: `https://mcp.devlms.com/mcp` (Streamable HTTP, no account, read-only)

## Tools

| Tool | What it does |
| --- | --- |
| `search_moodle_plugins` | Find DevLMS Moodle plugins by what they do; filter by Moodle version or plugin type. |
| `get_moodle_plugin` | One plugin in full: what it does, supported Moodle versions, required plugins, download link, install steps, and whether its latest automated test run passed. |
| `find_payment_gateway` | Payment gateways for Moodle by country (name or ISO code) or payment method: the ones that name the country, then international ones to check, and whether a Moodle plugin exists. |

Every tool is read-only and answers from a fixed catalogue built from the public [DevLMS repositories](https://github.com/devlms) and [payment gateway guides](https://devlms.com/payment-gateways/). Nothing you ask is stored. Privacy: https://devlms.com/privacy/

Example questions:

- "Is there a Moodle plugin to download a whole wiki?"
- "How do I take course payments in Moodle from Algeria?"
- "Install steps for report_wikidownload on Moodle 5.1."

## Add it

- **Claude Code:** `claude plugin marketplace add devlms/devlms-mcp`, then `claude plugin install devlms@devlms`. Or the server alone: `claude mcp add --transport http devlms https://mcp.devlms.com/mcp`.
- **Claude (web and desktop), ChatGPT, Grok, Perplexity:** add a custom connector with the server URL. Step-by-step for each: https://devlms.com/mcp/

The plugin bundle in this repository (`.claude-plugin/`, `.codex-plugin/`, `.mcp.json`, `skills/moodle-plugins/`) adds a short skill that tells the assistant when to use the tools.

## Develop

```
python3 scripts/build_catalog.py   # rebuild data/catalog.json from the public repos
npx wrangler dev --port 8788       # run locally
node --test test/                  # tests (MCP_URL=https://mcp.devlms.com/mcp to test production)
npx wrangler deploy                # Cloudflare Worker on mcp.devlms.com
```

The server is a Cloudflare Worker with no dependencies: stateless JSON-RPC over HTTP, protocol versions 2024-11-05 to 2025-11-25.

## License

MIT. The Moodle plugins it lists are GPL v3 or later.
