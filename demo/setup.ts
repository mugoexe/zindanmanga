import { spawnSync } from "node:child_process";
import { connect } from "node:net";
import { PORTS, scriptEnv } from "./env";

// `pnpm demo:kur`: demo veritabanını açar, boşaltır ve örneklerle doldurur.

const isRunning = await new Promise<boolean>((resolve) => {
  const socket = connect(PORTS.site, "localhost");
  socket.once("connect", () => {
    socket.destroy();
    resolve(true);
  });
  socket.once("error", () => resolve(false));
});
if (isRunning) {
  console.error("Demo açık. Önce onu kapat (Ctrl+C), sonra yeniden kur.");
  process.exit(1);
}

const env = scriptEnv();
for (const command of ["prisma migrate deploy", "tsx demo/seed.ts"]) {
  const { status } = spawnSync("pnpm", ["exec", ...command.split(" ")], {
    env,
    stdio: "inherit",
  });
  if (status !== 0) process.exit(status ?? 1);
}
console.log("\nHazır. Başlatmak için: pnpm demo");
