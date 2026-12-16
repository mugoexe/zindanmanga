export function AuthHeading({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-8">
      <h1 className="text-4xl leading-tight font-bold tracking-tight">
        {title}
      </h1>
      {children && (
        <p className="mt-3 text-pretty break-words text-muted-foreground">
          {children}
        </p>
      )}
    </div>
  );
}
