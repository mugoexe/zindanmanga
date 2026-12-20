// k6 novel okuma senaryosu. Ayrıntı: docs/OPERATIONS.md, "Yük testi".
// Her sanal okur bir eser sayfası açar, ardışık bölümler okur ve her bölüm için
// görüntülenme gönderir. Okuma süresi READ saniyeye kısaltılmıştır (varsayılan
// 15): bölümü 4 dakikada okuyan gerçek okurların 16'sı bir sanal okura denk gelir.
import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

// Birden çok işlem varsa virgülle: her sanal okur birine bağlı kalır.
const BASES = (__ENV.BASE ?? "http://localhost:3200").split(",");
// Uygulamanın kendi adresi (AUTH_URL); API istekleri bu kökenle gelir.
const ORIGIN = BASES[0];
const targets = JSON.parse(open("./targets.json"));
const MAX_VUS = Number(__ENV.VUS ?? 400);
const READ = Number(__ENV.READ ?? 15);

const workPage = new Trend("eser_sayfasi", true);
const chapterPage = new Trend("bolum_sayfasi", true);
const viewApi = new Trend("goruntulenme_api", true);

export const options = {
  scenarios: {
    okurlar: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: Math.round(MAX_VUS / 5) },
        { duration: "1m", target: MAX_VUS },
        { duration: "1m", target: MAX_VUS },
        { duration: "20s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    bolum_sayfasi: ["p(95)<500"],
    goruntulenme_api: ["p(95)<300"],
  },
};

export default function reader() {
  const BASE = BASES[__VU % BASES.length];
  const target = targets[Math.floor(Math.random() * targets.length)];
  // Her okur kendi IP'siyle gelsin: görüntülenme sınırı IP başınadır.
  const ip = `10.${__VU >> 8}.${__VU & 255}.${1 + (__ITER % 250)}`;
  const headers = { "x-forwarded-for": ip };

  const work = http.get(`${BASE}/eser/${target.slug}`, { headers });
  workPage.add(work.timings.duration);
  check(work, { "eser 200": (r) => r.status === 200 });

  const start = Math.floor(Math.random() * (target.chapters.length - 3));
  for (let i = start; i < start + 3; i++) {
    const id = target.chapters[i];
    const page = http.get(`${BASE}/oku/${target.slug}/${id}`, { headers });
    chapterPage.add(page.timings.duration);
    check(page, { "bölüm 200": (r) => r.status === 200 });

    const view = http.post(
      `${BASE}/api/views`,
      JSON.stringify({ chapterId: id }),
      {
        headers: {
          ...headers,
          "content-type": "application/json",
          origin: ORIGIN,
        },
      },
    );
    viewApi.add(view.timings.duration);
    check(view, { "görüntülenme 2xx": (r) => r.status < 300 });
    sleep(READ * (0.5 + Math.random()));
  }
}
