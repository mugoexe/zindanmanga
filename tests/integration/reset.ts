import { db } from "@/lib/db";

/** Eseri olan kullanıcı silinemediği için önce eserler silinir. */
export async function resetDatabase(): Promise<void> {
  await db.work.deleteMany();
  await db.tag.deleteMany();
  await db.user.deleteMany();
}
