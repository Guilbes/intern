// Minimal API gateway for the local stack: exposes the three Supabase services
// under one origin the way a hosted project does (/auth/v1, /rest/v1, /storage/v1).
import http from "node:http";

const PORT = Number(process.env.GATEWAY_PORT ?? 54321);
const ROUTES = [
  { prefix: "/auth/v1", port: 54331 },
  { prefix: "/rest/v1", port: 54332 },
  { prefix: "/storage/v1", port: 54333 },
];

const server = http.createServer((req, res) => {
  const route = ROUTES.find(
    (r) => req.url === r.prefix || req.url?.startsWith(`${r.prefix}/`) || req.url?.startsWith(`${r.prefix}?`),
  );
  if (!route) {
    res.writeHead(404, { "content-type": "application/json" }).end('{"message":"no such route"}');
    return;
  }
  const path = req.url.slice(route.prefix.length) || "/";
  const upstream = http.request(
    {
      host: "127.0.0.1",
      port: route.port,
      path,
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${route.port}` },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );
  upstream.on("error", (error) => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ message: `upstream unavailable: ${error.message}` }));
  });
  req.pipe(upstream);
});

server.listen(PORT, "127.0.0.1", () => console.log(`local Supabase gateway on http://127.0.0.1:${PORT}`));
