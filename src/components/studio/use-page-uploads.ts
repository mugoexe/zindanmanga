"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { formErrorMessage } from "@/components/forms/form-error";
import {
  PAGE_MAX_BYTES,
  PAGE_TYPES,
  UPLOAD_BATCH_MAX,
} from "@/lib/page-limits";
import { naturalCompare } from "@/lib/zip-import";
import type { ActionResult } from "@/server/result";

const PARALLEL = 3;

export type UploadItem = {
  key: string;
  name: string;
  file: File;
  progress: number;
  state: "waiting" | "uploading" | "finishing" | "failed";
  error?: string;
};

type Upload = { id: string; position: number; url: string };
type Completed = { id: string; status: "UPLOADED" | "MISSING" | "REJECTED" };

/** Uç hata kodunu da ActionResult biçiminde döner. */
export async function postJson<T>(
  path: string,
  body: unknown,
): Promise<ActionResult & Partial<T>> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as ActionResult & Partial<T>;
  } catch {
    return { error: { status: 0, code: "UPLOAD_FAILED" } } as ActionResult &
      Partial<T>;
  }
}

/** Dosyayı imzalı adrese gönderir. fetch yükleme ilerlemesi vermediği için XHR. */
function putFile(
  url: string,
  file: File,
  onProgress: (ratio: number) => void,
): Promise<boolean> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("content-type", file.type);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () =>
      resolve(request.status >= 200 && request.status < 300);
    request.onerror = () => resolve(false);
    request.onabort = () => resolve(false);
    request.send(file);
  });
}

/** Tarayıcıda yapılabilen denetim; asıl denetim worker'da. */
function checkFile(file: File): string | undefined {
  if (!(PAGE_TYPES as readonly string[]).includes(file.type)) {
    return "INVALID_TYPE";
  }
  if (file.size > PAGE_MAX_BYTES) return "FILE_TOO_LARGE";
  return undefined;
}

const byName = (a: File, b: File) => naturalCompare(a.name, b.name);

/**
 * Sayfa yükleme kuyruğu. Dosyalar 50'lik gruplarla adres alır, aynı anda üçü
 * gönderilir. Grubu biten sayfalar sunucuya bildirilir ve kuyruktan düşer;
 * gerisini sayfa listesi izler.
 */
export function usePageUploads(chapterId: string, onUploaded: () => void) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const counter = useRef(0);

  const update = useCallback(
    (key: string, change: Partial<UploadItem>) =>
      setItems((current) =>
        current.map((item) =>
          item.key === key ? { ...item, ...change } : item,
        ),
      ),
    [],
  );

  const runBatch = useCallback(
    async (batch: UploadItem[]) => {
      const result = await postJson<{ uploads: Upload[] }>(
        "/api/chapters/pages",
        {
          chapterId,
          files: batch.map(({ file }) => ({
            type: file.type,
            size: file.size,
          })),
        },
      );
      const uploads = result.uploads;
      if (result.error || !uploads) {
        const error = result.error ?? { status: 0 };
        toast.error(formErrorMessage(error));
        for (const item of batch) {
          update(item.key, { state: "failed", error: "UPLOAD_FAILED" });
        }
        return;
      }

      const sent: { item: UploadItem; id: string }[] = [];
      let next = 0;
      const worker = async () => {
        while (next < batch.length) {
          const index = next++;
          const item = batch[index];
          const upload = uploads[index];
          if (!item || !upload) continue;
          update(item.key, { state: "uploading", progress: 0 });
          const ok = await putFile(upload.url, item.file, (progress) =>
            update(item.key, { progress }),
          );
          if (ok) {
            update(item.key, { state: "finishing", progress: 1 });
            sent.push({ item, id: upload.id });
          } else {
            update(item.key, { state: "failed", error: "UPLOAD_FAILED" });
          }
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      if (sent.length === 0) return;

      const completed = await postJson<{ pages: Completed[] }>(
        "/api/chapters/pages/complete",
        { chapterId, pageIds: sent.map(({ id }) => id) },
      );
      const statuses = new Map(
        (completed.pages ?? []).map(({ id, status }) => [id, status]),
      );
      const done = new Set<string>();
      for (const { item, id } of sent) {
        const status = statuses.get(id);
        if (status === "UPLOADED") done.add(item.key);
        else {
          update(item.key, {
            state: "failed",
            error: status === "REJECTED" ? "REJECTED" : "UPLOAD_FAILED",
          });
        }
      }
      setItems((current) => current.filter(({ key }) => !done.has(key)));
      if (done.size > 0) onUploaded();
    },
    [chapterId, onUploaded, update],
  );

  const queue = useRef(Promise.resolve());

  /** Gruplar sırayla yürür: sayfa sırası seçim sırasıyla aynı kalır. */
  const add = useCallback(
    (files: File[]) => {
      const created = [...files].sort(byName).map((file): UploadItem => {
        const error = checkFile(file);
        return {
          key: `yukleme-${++counter.current}`,
          name: file.name,
          file,
          progress: 0,
          state: error ? "failed" : "waiting",
          error,
        };
      });
      setItems((current) => [...current, ...created]);
      const valid = created.filter(({ state }) => state === "waiting");
      for (let start = 0; start < valid.length; start += UPLOAD_BATCH_MAX) {
        const batch = valid.slice(start, start + UPLOAD_BATCH_MAX);
        queue.current = queue.current.then(() => runBatch(batch));
      }
    },
    [runBatch],
  );

  const dismiss = useCallback(
    (key: string) =>
      setItems((current) => current.filter((item) => item.key !== key)),
    [],
  );

  const retry = useCallback(
    (key: string) => {
      const item = items.find((candidate) => candidate.key === key);
      if (!item) return;
      dismiss(key);
      add([item.file]);
    },
    [add, dismiss, items],
  );

  const busy = items.some(({ state }) => state !== "failed");
  return { items, add, retry, dismiss, busy };
}
