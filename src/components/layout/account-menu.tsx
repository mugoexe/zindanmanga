import { UserMenu } from "@/components/layout/user-menu";
import { ButtonLink } from "@/components/ui/button-link";
import { Role } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";

export async function AccountMenu() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <ButtonLink href="/giris" size="sm" variant="outline">
        {tr.auth.signIn}
      </ButtonLink>
    );
  }
  return (
    <UserMenu
      name={user.name}
      email={user.email}
      username={user.username}
      isAdmin={user.role === Role.ADMIN}
    />
  );
}
