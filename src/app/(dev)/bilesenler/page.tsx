import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ComponentGallery } from "./component-gallery";
import tr from "@/messages/tr.json";

export const metadata: Metadata = {
  title: tr.devComponents.title,
  robots: { index: false },
};

export default function ComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">
            {tr.devComponents.title}
          </h1>
          <p className="mt-2 text-muted-foreground">{tr.devComponents.lead}</p>
        </div>
        <ThemeToggle />
      </div>
      <ComponentGallery />
    </main>
  );
}
