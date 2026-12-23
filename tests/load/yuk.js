// Faz 9 Blok A: k6 yük testi. Okuma, keşfet, arama ve ödeme sayfaları.
// Çalıştırma: pnpm perf:load  (ayrıntı: docs/PERFORMANCE.md)
// Ortam: BASE_URL (varsayılan http://localhost:3000), VUS, DURATION,
// SESSION_COOKIE (ödeme senaryosu için; yoksa senaryo atlanır).
import { check, group, sleep } from "k6";
import http from "k6/http";

const BASE = __ENV.BASE_URL || "http://localhost:3000";
const VUS = Number(__ENV.VUS || 50);
const DURATION = __ENV.DURATION || "1m";
const SESSION = __ENV.SESSION_COOKIE || "";

const ramp = (target) => ({
  executor: "ramping-vus",
  startVUs: 0,
  stages: [
    { duration: "15s", target },
    { duration: DURATION, target },
    { duration: "10s", target: 0 },
  ],
  gracefulRampDown: "5s",
});

export const options = {
  scenarios: {
    okuma: { ...ramp(Math.ceil(VUS * 0.7)), exec: "okuma" },
    kesfet: { ...ramp(Math.ceil(VUS * 0.15)), exec: "kesfet" },
    arama: { ...ramp(Math.ceil(VUS * 0.1)), exec: "arama" },
    ...(SESSION && {
      odeme: { ...ramp(Math.max(1, Math.ceil(VUS * 0.05))), exec: "odeme" },
    }),
  },
  // Hedefler: docs/ARCHITECTURE.md bölüm 9.
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_waiting{onbellek:evet}": ["p(95)<200"],
    "http_req_duration{senaryo:okuma}": ["p(95)<300"],
    "http_req_duration{senaryo:kesfet}": ["p(95)<300"],
    "http_req_duration{senaryo:arama}": ["p(95)<300"],
    "http_req_duration{senaryo:odeme}": ["p(95)<300"],
    checks: ["rate>0.99"],
  },
};

const links = (html, pattern) => [
  ...new Set([...html.matchAll(pattern)].map((match) => match[1])),
];

/** Hedefleri sitenin kendisinden bulur: veritabanına erişim gerekmez. */
export function setup() {
  const explore = http.get(`${BASE}/kesfet`);
  const works = links(explore.body, /href="(\/eser\/[a-z0-9-]+)"/g).slice(
    0,
    20,
  );
  if (works.length === 0) throw new Error("Keşfet sayfasında eser yok.");
  const chapters = works.flatMap((path) =>
    links(http.get(`${BASE}${path}`).body, /href="(\/oku\/[^"#?]+)"/g).slice(
      0,
      5,
    ),
  );
  if (chapters.length === 0) throw new Error("Yayında bölüm yok.");
  return { works, chapters };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const ok = (response, name) =>
  check(response, { [`${name} 200`]: (r) => r.status === 200 });

export function okuma({ works, chapters }) {
  group("okuma", () => {
    const tags = { senaryo: "okuma", onbellek: "evet" };
    ok(http.get(`${BASE}${pick(works)}`, { tags }), "eser");
    sleep(1);
    const chapter = pick(chapters);
    ok(http.get(`${BASE}${chapter}`, { tags }), "bölüm");
    const chapterId = chapter.split("/").pop();
    // Görüntülenme sayacı: herkese açık uç, 204 ya da 200 döner.
    const view = http.post(`${BASE}/api/views`, JSON.stringify({ chapterId }), {
      headers: { "Content-Type": "application/json" },
      tags: { senaryo: "okuma" },
    });
    check(view, { "görüntülenme 2xx": (r) => r.status < 300 });
  });
  sleep(3 + Math.random() * 4);
}

const FILTERS = ["", "?sirala=yeni", "?bicim=NOVEL", "?durum=COMPLETED"];

export function kesfet() {
  const tags = { senaryo: "kesfet", onbellek: "evet" };
  ok(http.get(`${BASE}/kesfet${pick(FILTERS)}`, { tags }), "keşfet");
  sleep(2 + Math.random() * 3);
}

const WORDS = ["gece", "fener", "yol", "deniz", "kış", "ateş", "sır"];

export function arama() {
  const q = encodeURIComponent(pick(WORDS));
  ok(
    http.get(`${BASE}/kesfet?q=${q}`, { tags: { senaryo: "arama" } }),
    "arama",
  );
  sleep(2 + Math.random() * 3);
}

/** Oturum açmış okur: sepet ve cüzdan. Gerçek ödeme sağlayıcısına gidilmez. */
export function odeme() {
  const params = {
    headers: { Cookie: SESSION },
    redirects: 0,
    tags: { senaryo: "odeme" },
  };
  ok(http.get(`${BASE}/sepet`, params), "sepet");
  sleep(1);
  ok(http.get(`${BASE}/hesap/cuzdan`, params), "cüzdan");
  sleep(3 + Math.random() * 3);
}
