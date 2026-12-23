// Aylık geri yükleme tatbikatının sonucunu kaydeder (worker kapsayıcısında):
//   tsx src/ops/restore-drill.ts ok "<özet>"
//   tsx src/ops/restore-drill.ts fail "<neden>"
// Başarısızsa alarm gider; worker günde bir tatbikatın tazeliğine bakar.

import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { recordRestoreDrill } from "@/server/ops-check";

const [result, detail = ""] = process.argv.slice(2);
if (result !== "ok" && result !== "fail") {
  console.error("Kullanım: restore-drill.ts ok|fail <özet>");
  process.exit(2);
}
try {
  await recordRestoreDrill(result === "ok", detail);
} finally {
  await db.$disconnect();
  redis.disconnect();
}
