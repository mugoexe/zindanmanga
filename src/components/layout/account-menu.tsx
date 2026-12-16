import { UserMenu } from "@/components/layout/user-menu";
import { ButtonLink } from "@/components/ui/button-link";
import { getSession } from "@/lib/session";
import tr from "@/messages/tr.json";

export async function AccountMenu() {
  const session = await getSession();

  if (!session) {
    return (
      <ButtonLink href="/giris" size="sm" variant="outline">
        {tr.auth.signIn}
      </ButtonLink>
    );
  }
  return <UserMenu name={session.user.name} email={session.user.email} />;
}
