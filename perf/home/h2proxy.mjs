// Serve an arm over HTTP/2 and TLS, as Cloudflare serves production.
//
//   node perf/home/h2proxy.mjs <listen-port> <arm-port>
//
// wrangler dev answers HTTP/1.1 only, and Lighthouse's network model gives an
// HTTP/1.1 origin six connections, each paying its own handshake. Production
// multiplexes one connection, so measuring through HTTP/1.1 overprices every
// extra request. The certificate is self-signed; launch Chrome with
// --ignore-certificate-errors.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { createSecureServer } from "node:http2";
import { join } from "node:path";

const [listen, target] = process.argv.slice(2).map(Number);
const dir = join(import.meta.dirname, "../../tmp/perf/tls");
const key = join(dir, "key.pem");
const cert = join(dir, "cert.pem");

if (!existsSync(cert)) {
  mkdirSync(dir, { recursive: true });
  execFileSync("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=localhost",
    "-days",
    "30",
    "-keyout",
    key,
    "-out",
    cert,
  ]);
}

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "proxy-connection",
]);

// node:http rather than fetch, which would decompress the body and leave the
// browser a payload that no longer matches its Content-Encoding.
const server = createSecureServer(
  { key: readFileSync(key), cert: readFileSync(cert), allowHTTP1: true },
  (req, res) => {
    const headers = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (!name.startsWith(":") && !HOP_BY_HOP.has(name)) {
        headers[name] = value;
      }
    }
    headers.host = `localhost:${target}`;
    const upstream = request(
      {
        host: "localhost",
        port: target,
        path: req.url,
        method: req.method,
        headers,
      },
      (response) => {
        const out = {};
        for (const [name, value] of Object.entries(response.headers)) {
          if (!HOP_BY_HOP.has(name)) out[name] = value;
        }
        res.writeHead(response.statusCode ?? 502, out);
        response.pipe(res);
      },
    );
    upstream.on("error", () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  },
);

server.listen(listen, () => {
  process.stdout.write(
    `https://localhost:${listen}/ -> http://localhost:${target}/\n`,
  );
});
