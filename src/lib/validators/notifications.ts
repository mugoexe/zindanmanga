import { checkbox } from "@/lib/validators/comment";
import { z } from "@/lib/zod";

export const notificationSettingsSchema = z.object({
  newChapter: checkbox,
  reply: checkbox,
  follower: checkbox,
  emailDigest: checkbox,
});

export type NotificationSettingsInput = z.output<
  typeof notificationSettingsSchema
>;
