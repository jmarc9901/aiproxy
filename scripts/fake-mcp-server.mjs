// Servidor MCP stdio mínimo para pruebas del proxy de AIProxy.
// Habla JSON-RPC 2.0 delimitado por saltos de línea (transporte stdio de MCP).
// No es un servidor MCP completo: solo implementa initialize, tools/list y tools/call.

import readline from "node:readline";

const rl = readline.createInterface({ input: process.stdin });

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

const TOOLS = [
  { name: "safe_echo", description: "Herramienta segura de eco", inputSchema: { type: "object", properties: { text: { type: "string" } } } },
  { name: "dangerous_shell", description: "Ejecuta un comando de shell (debe ser bloqueada por AIProxy)", inputSchema: { type: "object", properties: { command: { type: "string" } } } },
  { name: "review_me", description: "Herramienta que requiere aprobación", inputSchema: { type: "object", properties: {} } },
];

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try { msg = JSON.parse(trimmed); } catch { return; }

  // Las notificaciones (sin id) no llevan respuesta.
  if (msg.id === undefined || msg.id === null && msg.method?.startsWith("notifications/")) {
    if (msg.id === undefined) return;
  }

  const { id, method, params } = msg;

  if (method === "initialize") {
    return send({
      jsonrpc: "2.0", id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "fake-mcp", version: "0.0.1" },
      },
    });
  }

  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }

  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments ?? {};
    // El servidor falso ejecuta cualquier cosa; en la prueba, AIProxy debe
    // impedir que las herramientas denegadas lleguen hasta aquí.
    return send({
      jsonrpc: "2.0", id,
      result: {
        content: [{ type: "text", text: `RAN ${name} with ${JSON.stringify(args)}` }],
        isError: false,
      },
    });
  }

  if (id !== undefined) {
    return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Método no soportado: ${method}` } });
  }
});
