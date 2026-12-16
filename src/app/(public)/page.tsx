import tr from "@/messages/tr.json";

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-5xl font-bold tracking-tight">{tr.site.name}</h1>
      <p className="max-w-prose text-lg text-balance">{tr.site.description}</p>
      <p className="text-sm text-muted-foreground">{tr.home.status}</p>
    </main>
  );
}
