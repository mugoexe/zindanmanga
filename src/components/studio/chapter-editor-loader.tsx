"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Editör yalnızca tarayıcıda çalışır, kodu da yalnızca bu sayfada iner. */
export const ChapterEditorLoader = dynamic(
  () => import("@/components/studio/chapter-editor"),
  { ssr: false, loading: () => <Skeleton className="mt-8 h-[60vh] w-full" /> },
);
