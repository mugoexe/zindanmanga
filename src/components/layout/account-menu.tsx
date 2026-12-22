import { GuestProgressSync } from "@/components/library/guest-progress-sync";
import { GuestCartSync } from "@/components/shop/guest-cart-sync";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { ButtonLink } from "@/components/ui/button-link";
import { Role } from "@/generated/prisma/enums";
import { hasRole } from "@/server/guards";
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
    <>
      <GuestProgressSync />
      <GuestCartSync />
      <NotificationBell user={user} />
      <UserMenu
        name={user.name}
        email={user.email}
        username={user.username}
        isAdmin={user.role === Role.ADMIN}
        isModerator={hasRole(user.role, [Role.MODERATOR])}
      />
    </>
  );
}
