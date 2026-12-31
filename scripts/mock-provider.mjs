// Proveedor OpenAI-compatible de mentira para pruebas y demos offline de AIProxy.
// Uso: node scripts/mock-provider.mjs   (puerto 9100, o MOCK_PORT)
// Responde /v1/models y /v1/chat/completions (stream y no stream) y hace eco del
// último mensaje de usuario para poder verificar las redacciones del proxy.

import http from "node:http";

const port = Number(process.env.MOCK_PORT || 9100);

const server = http.createServer((req, res) => {
  const url = req.url || "";

  if (req.method === "GET" && url.startsWith("/v1/models")) {
    res.setHeader("content-type", "application/json");
    return res.end(
      JSON.stringify({
        object: "list",
        data: [{ id: "mock-mini", object: "model", created: 0, owned_by: "mock" }],
      })
    );
  }

  if (req.method === "POST" && url.includes("/chat/completions")) {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        body = {};
      }

      const messages = Array.isArray(body.messages) ? body.messages : [];
      const lastUser = [...messages].reverse().find((m) => m.role === "user");
      const echo = lastUser ? String(lastUser.content ?? "") : "(sin mensaje de usuario)";
      const reply = `MOCK-ECHO: ${echo.slice(0, 400)}`;
      const model = body.model || "mock-mini";
      const id = "chatcmpl-mock-" + Math.random().toString(36).slice(2, 10);

      if (body.stream) {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        res.write(
          `data: ${JSON.stringify({
            id,
            object: "chat.completion.chunk",
            model,
            choices: [{ index: 0, delta: { role: "assistant", content: reply } }],
          })}\n\n`
        );
        res.write(
          `data: ${JSON.stringify({
            id,
            object: "chat.completion.chunk",
            model,
            choices: [{ index: 0, delta: {} }],
            usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
          })}\n\n`
        );
        res.write("data: [DONE]\n\n");
        return res.end();
      }

      res.setHeader("content-type", "application/json");
      return res.end(
        JSON.stringify({
          id,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model,
          choices: [
            { index: 0, message: { role: "assistant", content: reply }, finish_reason: "stop" },
          ],
          usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
        })
      );
    });
    return;
  }

  if (req.method === "GET" && url === "/health") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ ok: true }));
  }

  res.statusCode = 404;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ error: "mock: ruta no encontrada" }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`mock-provider escuchando en http://127.0.0.1:${port}/v1`);
});
