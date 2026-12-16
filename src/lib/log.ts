import { maskText } from "@/lib/mask-text";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const SECRET_KEY =
  /pass|token|secret|cookie|authorization|e-?mail|session|^ip|address/i;

/** Hatayı kayda uygun hâle getirir. */
export function describeError(error: unknown): Fields {
  if (!(error instanceof Error)) return { message: maskText(String(error)) };
  const { name, message, stack } = error;
  // Prisma, sorgudaki değerleri iletiye yazar. Asıl neden hep son satırdadır.
  const reason = name.startsWith("Prisma")
    ? (message.trim().split("\n").at(-1) ?? "")
    : message;
  return {
    name,
    ...("code" in error && { code: error.code }),
    ...("digest" in error && { digest: error.digest }),
    message: maskText(reason).slice(0, 1000),
    // Yığının başında ileti yinelenir, yalnızca konum satırları alınır.
    stack: stack
      ?.split("\n")
      .filter((line) => /^\s+at /.test(line))
      .slice(0, 15)
      .map((line) => line.trim()),
    ...(error.cause !== undefined && { cause: describeError(error.cause) }),
  };
}

function clean(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return describeError(value);
  if (typeof value === "string") return maskText(value);
  if (typeof value === "bigint") return String(value);
  if (typeof value !== "object" || value === null) return value;
  if (value instanceof Date) return value;
  if (depth > 3) return "[…]";
  if (Array.isArray(value)) return value.map((item) => clean(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SECRET_KEY.test(key) ? "[gizli]" : clean(item, depth + 1),
    ]),
  );
}

export function formatLog(level: Level, event: string, fields: Fields): string {
  return JSON.stringify({
    time: new Date().toISOString(),
    level,
    event: maskText(event),
    ...(clean(fields) as Fields),
  });
}

function write(level: Level) {
  return (event: string, fields: Fields = {}): void => {
    const stream = level === "error" ? process.stderr : process.stdout;
    stream.write(`${formatLog(level, event, fields)}\n`);
  };
}

/** Sunucu kaydı. Her satır tek bir JSON. E-posta ve sırlar yazılmadan silinir. */
export const log = {
  debug: write("debug"),
  info: write("info"),
  warn: write("warn"),
  error: write("error"),
};

/**
 * Next.js ve paketler hatayı doğrudan konsola yazar, içinde kullanıcı verisi
 * olabilir. Canlıda onlar da aynı temizlikten geçer.
 */
export function routeConsoleToLog(): void {
  for (const level of ["warn", "error"] as const) {
    console[level] = (...args: unknown[]) => log[level]("console", { args });
  }
}
