import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { scanBuffer } from "@/lib/virus-scan";

let server: Server | undefined;

/** ClamAV gibi davranan sahte sunucu: akışı çözer, verilen yanıtı yollar. */
async function fake(reply: (data: Buffer) => string): Promise<string> {
  server = createServer((socket) => {
    let received = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      received = Buffer.concat([received, chunk]);
      const command = "zINSTREAM\0";
      if (received.length < command.length) return;
      expect(received.subarray(0, command.length).toString()).toBe(command);
      const parts: Buffer[] = [];
      let offset = command.length;
      while (offset + 4 <= received.length) {
        const size = received.readUInt32BE(offset);
        if (size === 0) {
          socket.end(`${reply(Buffer.concat(parts))}\0`);
          return;
        }
        if (offset + 4 + size > received.length) return;
        parts.push(received.subarray(offset + 4, offset + 4 + size));
        offset += 4 + size;
      }
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Port yok.");
  return `tcp://127.0.0.1:${address.port}`;
}

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
});

describe("virüs tarama istemcisi", () => {
  it("veriyi parçalayarak eksiksiz gönderir", async () => {
    const data = new Uint8Array(200_000).map((_, index) => index % 251);
    let seen: Buffer | undefined;
    const url = await fake((received) => {
      seen = received;
      return "stream: OK";
    });
    expect(await scanBuffer(data, url)).toEqual({ infected: false });
    expect(seen?.equals(Buffer.from(data))).toBe(true);
  });

  it("bulunan imzayı döner", async () => {
    const url = await fake(() => "stream: Eicar-Test-Signature FOUND");
    expect(await scanBuffer(new Uint8Array(10), url)).toEqual({
      infected: true,
      signature: "Eicar-Test-Signature",
    });
  });

  it("hata yanıtında ve ulaşılamayınca temiz demez", async () => {
    const url = await fake(() => "INSTREAM size limit exceeded. ERROR");
    await expect(scanBuffer(new Uint8Array(10), url)).rejects.toThrow(
      /CLAMAV_UNEXPECTED/,
    );
    await new Promise((resolve) => server?.close(resolve));
    await expect(scanBuffer(new Uint8Array(10), url)).rejects.toThrow();
  });
});
