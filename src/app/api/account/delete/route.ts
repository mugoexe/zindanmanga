import { closeAccountSchema } from "@/lib/validators/account";
import { closeAccount } from "@/server/account";
import { userRoute } from "@/server/api";
import { expireAuthor } from "@/server/work-cache";

export const POST = userRoute(
  closeAccountSchema,
  async (user, { password }) => {
    const result = await closeAccount(user.id, password);
    if (!result.error) expireAuthor(user.id);
    return result;
  },
);
