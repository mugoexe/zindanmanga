import { connect } from "node:net";

export type ScanResult =
  { infected: false } | { infected: true; signature: string };

const CHUNK = 64 * 1024;
const TIMEOUT = 30_000;

/**
 * ClamAV'ın INSTREAM komutuyla tarar: veri 4 baytlık uzunluk önekli
 * parçalarla gider, sıfır uzunlukla biter. Tarayıcıya ulaşılamazsa ya da
 * yanıt anlaşılmazsa hata fırlatır; çağıran dosyayı temiz saymamalı.
 */
export function scanBuffer(data: Uint8Array, url: string): Promise<ScanResult> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    const replies: Buffer[] = [];
    let settled = false;
    const settle = (action: () => void) => {
      if (settled) return;
      settled = true;
      action();
    };

    const socket = connect({ host: hostname, port: Number(port || 3310) });
    socket.setTimeout(TIMEOUT, () =>
      socket.destroy(new Error("CLAMAV_TIMEOUT")),
    );
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let offset = 0; offset < data.length; offset += CHUNK) {
        const part = data.subarray(offset, offset + CHUNK);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(part.length);
        socket.write(size);
        socket.write(part);
      }
      socket.end(Buffer.alloc(4));
    });
    socket.on("data", (chunk) => replies.push(chunk));
    socket.on("error", (error) => settle(() => reject(error)));
    socket.on("close", () =>
      settle(() => {
        const reply = Buffer.concat(replies)
          .toString("utf8")
          .replace(/\0+$/, "")
          .trim();
        if (reply === "stream: OK") return resolve({ infected: false });
        const found = /^stream: (.+) FOUND$/.exec(reply);
        if (found?.[1]) {
          return resolve({ infected: true, signature: found[1] });
        }
        reject(new Error(`CLAMAV_UNEXPECTED: ${reply.slice(0, 100)}`));
      }),
    );
  });
}
