import { cache } from "react";
import type { z } from "zod";
import { ReportTarget, UserStatus } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { isPremium } from "@/lib/premium";
import type { profileSchema } from "@/lib/validators/account";
import { BLOCKED, checkTexts, flagForReview } from "@/server/content-filter";
import { refreshAuthorListings } from "@/server/listings";
import { failure, success, type ActionResult } from "@/server/result";

/** Herkese açık profil. E-posta ve rol gibi alanlar burada hiç okunmaz. */
export const getPublicProfile = cache(async (username: string) => {
  const user = await db.user.findFirst({
    where: { username, status: UserStatus.ACTIVE, deletedAt: null },
    select: {
      id: true,
      name: true,
      username: true,
      image: true,
      createdAt: true,
      premiumUntil: true,
      profile: { select: { bio: true, links: true, showActivity: true } },
    },
  });
  if (!user) return null;
  // Bitiş tarihi herkese verilmez (alım zamanını ele verir); yalnızca rozet.
  const { premiumUntil, ...rest } = user;
  return { ...rest, premium: isPremium({ premiumUntil }) };
});

export function getProfileSettings(userId: string) {
  return db.profile.findUnique({
    where: { userId },
    select: { bio: true, links: true, showActivity: true },
  });
}

export async function updateProfile(
  userId: string,
  { name, bio, links }: z.output<typeof profileSchema>,
): Promise<ActionResult> {
  const screened = await checkTexts([name, bio]);
  if (screened === "BLOCK") return BLOCKED;
  const profile = { bio: bio || null, links };
  await db.user.update({
    where: { id: userId },
    data: {
      name,
      profile: { upsert: { create: profile, update: profile } },
    },
  });
  await refreshAuthorListings(userId);
  if (screened === "REVIEW") {
    await flagForReview({
      type: ReportTarget.USER,
      id: userId,
      ownerId: userId,
      snapshot: `${name}\n\n${bio}`,
      path: "",
    });
  }
  return success;
}

/** Kullanıcı adı yalnızca boşken yazılır, sonradan değişmez. */
export async function chooseUsername(
  userId: string,
  username: string,
): Promise<ActionResult> {
  try {
    const { count } = await db.user.updateMany({
      where: { id: userId, username: null },
      data: { username: username.toLowerCase() },
    });
    return count ? success : failure(409, "USERNAME_ALREADY_SET");
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return failure(409, "USERNAME_IS_ALREADY_TAKEN");
    }
    throw error;
  }
}
