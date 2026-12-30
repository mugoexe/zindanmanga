import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { symmetricDecrypt } from "better-auth/crypto";
import { simpleParser } from "mailparser";
import { SMTPServer } from "smtp-server";
import { demoEnv, PORTS, scriptEnv, SITE } from "./env";
import { emailOf, people, STAFF_ROLES } from "./people";
import { totpCode } from "./totp";

// `pnpm demo`: siteyi, worker'ı, sahte ödeme sağlayıcısını, posta kutusunu ve
// demo panelini birlikte açar. Hepsi yalnızca bu bilgisayardan erişilir.

const env = demoEnv();
Object.assign(process.env, scriptEnv());
const { db } = await import("@/lib/db");
const { FakeIyzico } = await import("../tests/fake-iyzico");

const children: ChildProcess[] = [];
let isStopping = false;

function stop(code: number): void {
  if (isStopping) return;
  isStopping = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 1500);
}
process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));

function run(command: string, extra: Record<string, string>): ChildProcess {
  const [file = "", ...args] = command.split(" ");
  const child = spawn(`node_modules/.bin/${file}`, args, {
    env: { ...process.env, ...extra } as NodeJS.ProcessEnv,
    stdio: "inherit",
  });
  children.push(child);
  return child;
}

const finished = (child: ChildProcess) =>
  new Promise<number>((resolve) =>
    child.once("exit", (code) => resolve(code ?? 1)),
  );

const accounts = await db.user
  .findMany({
    where: { email: { in: people.map(({ username }) => emailOf(username)) } },
    select: { username: true, twoFactors: { select: { secret: true } } },
  })
  .catch(() => []);
if (accounts.length === 0) {
  console.error("Demo verisi yok. Önce: pnpm services:up, sonra pnpm demo:kur");
  process.exit(1);
}
const secrets = new Map<string, string>();
for (const { username, twoFactors } of accounts) {
  const data = twoFactors[0]?.secret;
  if (username && data) {
    const key = process.env.AUTH_SECRET ?? "";
    secrets.set(username, await symmetricDecrypt({ key, data }));
  }
}

// ---------------------------------------------------------------- ödeme

const payment = new FakeIyzico(`http://localhost:${PORTS.payment}`);
await payment.listen(PORTS.payment);
// Hazır siparişlerin de iadesi denenebilsin: ödemeleri sağlayıcıya tanıtılır.
const paid = await db.order.findMany({
  where: { paymentRef: { startsWith: "demo-" } },
  select: { id: true, paymentRef: true, paymentItems: true },
});
for (const { id, paymentRef, paymentItems } of paid) {
  const items = paymentItems as {
    itemId: string;
    transactionId: string;
    paidKurus: number;
    refundedKurus: number;
  }[];
  payment.sessions.set(id, {
    conversationId: id,
    basketId: id,
    price: "0",
    callbackUrl: SITE,
    status: "SUCCESS",
    paymentId: paymentRef ?? "",
    items: items.map((item) => ({
      itemId: item.itemId,
      transactionId: item.transactionId,
      paid: item.paidKurus,
      refunded: item.refundedKurus,
    })),
  });
}

// ---------------------------------------------------------------- posta

const inbox: { at: Date; to: string; subject: string; text: string }[] = [];
new SMTPServer({
  authOptional: true,
  disabledCommands: ["STARTTLS"],
  onData(stream, session, callback) {
    simpleParser(stream).then((mail) => {
      inbox.unshift({
        at: new Date(),
        to: session.envelope.rcptTo[0]?.address ?? "",
        subject: mail.subject ?? "",
        text: mail.text ?? "",
      });
      inbox.length = Math.min(inbox.length, 50);
      callback();
    }, callback);
  },
}).listen(PORTS.smtp, "localhost");

// ---------------------------------------------------------------- panel

const escape = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const linked = (text: string) =>
  escape(text).replace(
    /http:\/\/localhost:\d+[^\s&]*(?:&amp;[^\s&]*)*/g,
    (url) => `<a href="${url}" target="_blank">${url}</a>`,
  );

function panel(): string {
  const left = 30 - (Math.floor(Date.now() / 1000) % 30);
  const rows = people
    .map(({ username, role, shows }) => {
      const secret = secrets.get(username);
      const code = secret ? `<b>${totpCode(secret)}</b>` : "";
      const mark = STAFF_ROLES.includes(role) ? ' class="staff"' : "";
      return `<tr${mark}><td>${emailOf(username)}</td><td>${code}</td><td>${escape(shows)}</td></tr>`;
    })
    .join("");
  const mails = inbox
    .map(
      (mail) =>
        `<details><summary>${mail.at.toLocaleTimeString("tr-TR")} · ${escape(mail.to)} · ${escape(mail.subject)}</summary><pre>${linked(mail.text)}</pre></details>`,
    )
    .join("");
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><title>Demo paneli</title>
<style>body{font:16px/1.5 system-ui;max-width:980px;margin:2rem auto;padding:0 1rem;color:#1c1c22}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:.45rem;text-align:left}b{font:700 1.15rem ui-monospace}.staff{background:#f3effc}pre{white-space:pre-wrap;background:#f6f6f6;padding:1rem}summary{cursor:pointer;padding:.4rem 0}</style>
<h1>Demo paneli</h1><p><a href="${SITE}" target="_blank">Siteyi aç</a> · Bütün hesapların şifresi: .env içindeki SEED_PASSWORD · <a href="/">Yenile</a></p>
<h2>Hesaplar</h2><p>Giriş kodları <span id="left">${left}</span> saniye sonra değişir.</p>
<table><tr><th>E-posta</th><th>Giriş kodu</th><th>Ne gösterir</th></tr>${rows}</table>
<h2>Gelen e-postalar</h2>${mails || "<p>Henüz e-posta yok.</p>"}
<script>let s=${left};setInterval(()=>{if(--s<=0&&!document.querySelector("details[open]"))location.reload();document.getElementById("left").textContent=Math.max(s,0)},1000)</script></html>`;
}

createServer((_, response) => {
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(panel());
}).listen(PORTS.mailbox, "localhost");

// ---------------------------------------------------------------- site

const production = { ...env, NODE_ENV: "production" };
if (!process.argv.includes("--derlemeden")) {
  // Hazır sayfalar veritabanından derlenir: her kurulumdan sonra gerekir.
  const code = await finished(run("next build", production));
  if (code !== 0) stop(code);
}
if (!isStopping) {
  const site = run(
    `next start --hostname localhost --port ${PORTS.site}`,
    production,
  );
  // Worker geliştirme kipinde: virüs tarayıcısı kapalıyken sayfa işleyebilir.
  const worker = run("tsx src/workers/index.ts", {});
  for (const child of [site, worker]) void finished(child).then(stop);
  console.log(
    `\nSite:         ${SITE}\nDemo paneli:  http://localhost:${PORTS.mailbox}  (hesaplar, giriş kodları, e-postalar)\nKapatmak için Ctrl+C\n`,
  );
}
