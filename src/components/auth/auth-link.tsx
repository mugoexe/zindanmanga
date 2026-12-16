import Link from "next/link";

export function AuthLink(props: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className="rounded-sm font-medium text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      {...props}
    />
  );
}
