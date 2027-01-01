// Smoke E2E del proxy MCP stdio de AIProxy.
// Construye un config temporal con una regla deny y otra allow, lanza:
//   aiproxy mcp-proxy -- node scripts/fake-mcp-server.mjs
// y habla JSON-RPC por su stdin/stdout.
//
//   node scripts/smoke-mcp-proxy.mjs

import { spawn, execSync } from "node:child_process";
import readline from "node:readline";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const exe = path.join(root, "target", "debug", "aiproxy.exe");
const fakeServer = path.join(root, "scripts", "fake-mcp-server.mjs");

let pass = 0, fail = 0;
const fails = [];
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log("  ✅", name); }
  else { fail++; fails.push(name); console.log("  ❌", name, extra); }
}

const dir = mkdtempSync(path.join(tmpdir(), "aiproxy-mcp-"));
const dataDir = path.join(dir, "data").replace(/\\/g, "/");
const cfgPath = path.join(dir, "mcp.yaml");
writeFileSync(cfgPath, `
server:
  data_dir: ${dataDir}
  log_level: error
policy:
  mode: enforce
  mcp:
    enabled: true
    default_action: allow
    tool_rules:
      - match: dangerous_shell
        action: deny
      - match: review_me
        action: review
      - match: safe_echo
        action: allow
`, "utf8");

const child = spawn(exe, ["--config", cfgPath, "mcp-proxy", "--", "node", fakeServer], {
  cwd: root,
  stdio: ["pipe", "pipe", "pipe"],
});

let stderr = "";
child.stderr.on("data", (d) => { stderr += d.toString(); });

const rl = readline.createInterface({ input: child.stdout });
const pending = new Map();
rl.on("line", (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.id !== undefined && pending.has(String(msg.id))) {
    const { resolve, timer } = pending.get(String(msg.id));
    clearTimeout(timer);
    pending.delete(String(msg.id));
    resolve(msg);
  }
});

let nextId = 1;
function rpc(method, params) {
  const id = nextId++;
  const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(String(id));
      reject(new Error(`timeout esperando respuesta a ${method} (id ${id})`));
    }, 15000);
    pending.set(String(id), { resolve, reject, timer });
    child.stdin.write(payload + "\n");
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  // Espera breve al arranque del proceso hijo.
  await sleep(800);

  const init = await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "smoke", version: "0" },
  });
  check("initialize retransmitido al servidor MCP", init.result?.serverInfo?.name === "fake-mcp", JSON.stringify(init).slice(0, 200));

  const allowed = await rpc("tools/call", { name: "safe_echo", arguments: { text: "hola" } });
  check("herramienta allow ejecutada (relé)", allowed.result?.content?.[0]?.text?.includes("RAN safe_echo"), JSON.stringify(allowed).slice(0, 220));

  const denied = await rpc("tools/call", { name: "dangerous_shell", arguments: { command: "whoami" } });
  check("herramienta deny bloqueada con error JSON-RPC", denied.error?.code === -32001, JSON.stringify(denied).slice(0, 220));
  check("mensaje de bloqueo claro", /bloqueada|blocked/i.test(denied.error?.message || ""));

  // tools/list también debe retransmitirse.
  const list = await rpc("tools/list", {});
  check("tools/list retransmitido", Array.isArray(list.result?.tools) && list.result.tools.length === 3);
} catch (e) {
  check("ejecución del smoke MCP", false, e.message);
  console.log("--- stderr del proxy ---\n" + stderr.slice(-1500));
} finally {
  try { execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" }); } catch { try { child.kill(); } catch {} }
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}

console.log(`\n────────────────────────`);
console.log(`MCP proxy: ${pass} correctas · ${fail} fallidas`);
if (fail) { console.log("Fallos:", fails.join(" | ")); process.exit(1); }
console.log("🎉 Smoke MCP proxy superado\n");
