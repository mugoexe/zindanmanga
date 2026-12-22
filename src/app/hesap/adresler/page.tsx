import type { Metadata } from "next";
import { AddressBook } from "@/components/account/address-book";
import { SettingsSection } from "@/components/account/settings-section";
import tr from "@/messages/tr.json";
import { listAddresses } from "@/server/addresses";
import { requireUser } from "@/server/guards";

const t = tr.addresses;

export const metadata: Metadata = { title: t.title };
export const instant = false;

export default async function AddressesPage() {
  const user = await requireUser("/hesap/adresler");
  const addresses = await listAddresses(user.id);
  return (
    <SettingsSection title={t.title} lead={t.lead}>
      <AddressBook addresses={addresses} />
    </SettingsSection>
  );
}
