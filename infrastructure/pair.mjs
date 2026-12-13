import { randomBytes, createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { parseEnv } from "node:util";
import { execFileSync } from "node:child_process";
import { get } from "node:https";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const local = (command, args, input) =>
  execFileSync(command, args, {
    cwd: root,
    input,
    stdio: ["pipe", "pipe", "pipe"],
    encoding: "utf8",
  }).trim();
const digest = (value) => createHash("sha256").update(value).digest("hex");

try {
  const env = parseEnv(readFileSync(resolve(root, ".env"), "utf8"));
  const host = env.LAN_BIND_ADDRESS;
  if (
    env.DEVELOPMENT_MODE === "true" ||
    !Object.values(networkInterfaces())
      .flat()
      .some((i) => i.address === host && i.family === "IPv4" && !i.internal) ||
    !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  )
    throw new Error();
  const socket =
    (!process.env.DOCKER_CONTEXT && process.env.DOCKER_HOST) ||
    local("docker", [
      "context",
      "inspect",
      "--format",
      "{{.Endpoints.docker.Host}}",
    ]);
  if (!socket.startsWith("unix://")) throw new Error();
  const dir = resolve(root, env.LOCAL_CERTS_DIR || "./local-secrets/certs");
  const ca = readFileSync(resolve(dir, "../ca.crt"));
  const pin = digest(
    new X509Certificate(readFileSync(resolve(dir, "server.crt"))).raw,
  );
  const origin = "https://" + host + ":8443";
  await new Promise((ok, fail) => {
    const req = get(
      origin + "/healthz",
      { ca, timeout: 5000, rejectUnauthorized: true },
      (res) => {
        const valid =
          res.statusCode === 200 &&
          digest(res.socket.getPeerCertificate().raw) === pin;
        res.resume();
        if (valid) ok();
        else fail();
      },
    );
    req.on("timeout", () => req.destroy());
    req.on("error", fail);
  });
  const code = randomBytes(32).toString("hex");
  local(
    "docker",
    [
      "compose",
      "--env-file",
      ".env",
      "exec",
      "-T",
      "api",
      "node",
      "dist/pair-ticket.js",
    ],
    digest(code),
  );
  console.log(
    "Scan the QR on this Mac with a trusted device. The code expires in two minutes.",
  );
  local(
    "swift",
    ["infrastructure/pair-window.swift"],
    JSON.stringify({ origin, pin, code }) + "\n",
  );
} catch {
  console.error(
    "Pairing unavailable. Check the local server, LAN certificate, Docker Desktop and Swift installation.",
  );
  process.exitCode = 1;
}
