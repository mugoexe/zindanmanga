import { closeAccountSchema } from "@/lib/validators/account";
import { closeAccount } from "@/server/account";
import { userRoute } from "@/server/api";

export const POST = userRoute(closeAccountSchema, (user, { password }) =>
  closeAccount(user.id, password),
);
