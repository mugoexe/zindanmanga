// Yük testi sunucusu: pnpm tsx tests/load/serve.mts
// Üretim derlemesini test veritabanı ve test Redis'iyle alır, PORTS'taki her port
// için ayrı bir işlem açar (varsayılan 3200). SKIP_BUILD=1 derlemeyi atlar.
import { spawn } from "node:child_process";
import { testEnv } from "../test-env";

const ports = (process.env.PORTS ?? "3200").split(",");
const env = {
  ...process.env,
  ...testEnv(`http://localhost:${ports[0]}`, 3125),
};
const build = process.env.SKIP_BUILD ? "true" : "pnpm build";

const builder = spawn(build, { shell: true, stdio: "inherit", env });
const children = [builder];
builder.on("exit", (code) => {
  if (code !== 0) process.exit(code ?? 1);
  for (const port of ports) {
    children.push(
      spawn("pnpm", ["start", "--port", port], { stdio: "inherit", env }),
    );
  }
});
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    for (const child of children) child.kill(signal);
    process.exit(0);
  });
}
