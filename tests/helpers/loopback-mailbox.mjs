import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createServer } from "node:tls";
import { promisify } from "node:util";

export async function loopbackMailbox(t, recipient) {
  if (!/^[a-z0-9-]+@example\.invalid$/.test(recipient))
    throw new Error("Expected a synthetic email address");
  const dir = await mkdtemp(join(tmpdir(), "mysolar-test-smtps-"));
  const cert = join(dir, "cert.pem"),
    key = join(dir, "key.pem");
  t.after(() => rm(dir, { recursive: true, force: true }));
  await promisify(execFile)("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=IP:127.0.0.1,DNS:localhost",
    "-keyout",
    key,
    "-out",
    cert,
  ]);
  const user = "test-worker",
    pass = randomBytes(24).toString("hex");
  const auth = Buffer.from(["", user, pass].join("\0")).toString("base64");
  const messages = [];
  const sockets = new Set();
  const server = createServer(
    { key: await readFile(key), cert: await readFile(cert) },
    (socket) => {
      const reply = (text) => socket.write(text + "\r\n");
      let authenticated = false,
        sender = false,
        addressed = false,
        body = null;
      reply("220 localhost ESMTP");
      createInterface({ input: socket, crlfDelay: Infinity }).on(
        "line",
        (line) => {
          if (body !== null) {
            if (line === ".") {
              messages.push(body.join("\n"));
              body = null;
              sender = addressed = false;
              reply("250 accepted");
            } else body.push(line.replace(/^\.\./, "."));
            return;
          }
          if (line.startsWith("EHLO "))
            return reply("250-localhost\r\n250 AUTH PLAIN");
          if (line === "AUTH PLAIN " + auth) {
            authenticated = true;
            return reply("235 authenticated");
          }
          if (line === "QUIT") return socket.end("221 closing\r\n");
          if (!authenticated) return reply("530 authentication required");
          if (/^MAIL FROM:<mailer@example\.invalid>$/i.test(line)) {
            sender = true;
            return reply("250 sender ok");
          }
          if (line.toLowerCase() === "rcpt to:<" + recipient + ">" && sender) {
            addressed = true;
            return reply("250 recipient ok");
          }
          if (line === "DATA" && addressed) {
            body = [];
            return reply("354 send message");
          }
          reply("550 rejected");
        },
      );
    },
  );
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    for (const s of sockets) s.destroy();
    await new Promise((done) => server.close(done));
  });
  return {
    cert,
    messages,
    settings: {
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(server.address().port),
      SMTP_SECURE: "true",
      SMTP_USER: user,
      SMTP_PASSWORD: pass,
      MAIL_FROM: "mailer@example.invalid",
    },
  };
}
