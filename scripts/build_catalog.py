"""Build data/catalog.json from public DevLMS repos and devlms.com pages. Run: python3 scripts/build_catalog.py"""
import json, re, subprocess, base64, pathlib, sys

SITE = pathlib.Path(__file__).resolve().parents[2] / "devlms.com"
OUT = pathlib.Path(__file__).resolve().parents[1] / "data" / "catalog.json"

def gh(path):
    r = subprocess.run(["gh", "api", path], capture_output=True, text=True)
    return json.loads(r.stdout) if r.returncode == 0 else None

def branch(v):
    v = int(v); return f"{v // 100}.{v % 100}"

# Work pages that link to a repo.
pages = {}
for md in sorted((SITE / "src/content/plugins").glob("*.md")):
    t = md.read_text()
    title = re.search(r'^title:\s*"(.*)"', t, re.M)
    m = re.search(r'github\.com/devlms/(moodle-[A-Za-z0-9_]+)', t)
    if m:
        pages.setdefault(m.group(1), {"url": f"https://devlms.com/work/{md.stem}/", "title": title.group(1) if title else ""})
for astro in (SITE / "src/pages/work").glob("*.astro"):
    t = astro.read_text()
    for m in re.finditer(r'github\.com/devlms/(moodle-[A-Za-z0-9_]+)', t):
        pages.setdefault(m.group(1), {"url": f"https://devlms.com/work/{astro.stem}/", "title": ""})

TYPES = json.loads((OUT.parent / "plugintypes.json").read_text())
repos = gh("orgs/devlms/repos?per_page=100&type=public") or []
plugins = []
for r in sorted(repos, key=lambda r: r["name"]):
    name = r["name"]
    if not name.startswith("moodle-") or r.get("archived"):
        continue
    component = name[len("moodle-"):]
    vp = gh(f"repos/devlms/{name}/contents/version.php")
    if not vp:
        continue
    php = base64.b64decode(vp["content"]).decode()
    rel = re.search(r"\$plugin->release\s*=\s*'([^']+)'", php)
    sup = re.search(r"\$plugin->supported\s*=\s*\[\s*(\d+)\s*,\s*(\d+)\s*\]", php)
    deps = re.findall(r"'([a-z]+_[a-z0-9_]+)'\s*=>\s*(?:ANY_VERSION|\d+)", php.split("dependencies", 1)[1]) if "dependencies" in php else []
    latest = gh(f"repos/devlms/{name}/releases/latest") or {}
    tags = gh(f"repos/devlms/{name}/tags?per_page=1") or []
    tag = latest.get("tag_name") or (tags[0]["name"] if tags else None)
    runs = gh(f"repos/devlms/{name}/actions/workflows/ci.yml/runs?branch={r['default_branch']}&per_page=1&status=completed") or {}
    run = (runs.get("workflow_runs") or [{}])[0]
    tests_ok = run.get("conclusion") == "success"
    if run.get("id") and not tests_ok:
        # Judge the test jobs only: a failed report upload to GitHub Pages is not a failed test.
        jobs = (gh(f"repos/devlms/{name}/actions/runs/{run['id']}/jobs?per_page=100") or {}).get("jobs", [])
        tests = [j for j in jobs if j["name"] != "Publish reports" and j["conclusion"] != "skipped"]
        tests_ok = bool(tests) and all(j["conclusion"] == "success" for j in tests)
    zipurl = next((a["browser_download_url"] for a in latest.get("assets", []) if a["name"].endswith(".zip")), None)
    rd = gh(f"repos/devlms/{name}/readme")
    summary = ""
    if rd:
        text = base64.b64decode(rd["content"]).decode()
        paras = [p.strip() for p in text.split("\n\n") if p.strip() and not p.strip().startswith(("#", "[!", "<!--", "!["))]
        summary = paras[0] if paras else ""
    ptype, _, pname = component.partition("_")
    plugins.append({
        "component": component,
        "type": ptype,
        "description": r.get("description") or "",
        "summary": summary,
        "release": rel.group(1) if rel else None,
        "moodle": f"{branch(sup.group(1))} to {branch(sup.group(2))}" if sup else None,
        "moodle_min": int(sup.group(1)) if sup else None,
        "moodle_max": int(sup.group(2)) if sup else None,
        "requires_plugins": deps,
        "repository": r["html_url"],
        "download": zipurl,
        "release_tag": tag,
        "tag_zip": f"{r['html_url']}/archive/refs/tags/{tag}.zip" if tag else None,
        "ci_passing": tests_ok,
        "ci_run": run.get("html_url"),
        "page": pages.get(name, {}).get("url"),
        "install_path": f"{TYPES[ptype]}/{pname}" if ptype in TYPES else None,
        "source_zip": f"{r['html_url']}/archive/refs/heads/{r['default_branch']}.zip",
    })
    print(component, file=sys.stderr)

# Only the columns devlms.com/payment-gateways/ already shows; research notes in brackets are dropped.
PUBLIC = ("name", "category", "region", "merchants", "methods", "mor", "plugin", "confirm")
def clean(v):
    return re.sub(r"\s*\[[^\]]*\]", "", v).strip() if isinstance(v, str) else v
gateways = [{k: clean(g.get(k)) for k in PUBLIC} for g in json.loads((SITE / "src/data/payment-catalogue.json").read_text())]
OUT.write_text(json.dumps({"plugins": plugins, "payment_gateways": gateways}, indent=1, ensure_ascii=False))
print(len(plugins), "plugins,", len(gateways), "gateways", file=sys.stderr)
