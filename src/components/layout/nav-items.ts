import tr from "@/messages/tr.json";

export const navItems = [
  { href: "/kesfet", label: tr.nav.explore },
  { href: "/kutuphane", label: tr.nav.library },
  { href: "/studyo", label: tr.nav.studio },
  { href: "/magaza", label: tr.nav.shop },
] as const;

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
