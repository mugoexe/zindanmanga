export function SettingsSection({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-border py-10 last:border-b-0">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {lead && <p className="mt-2 text-pretty text-muted-foreground">{lead}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}
