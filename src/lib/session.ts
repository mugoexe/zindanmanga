import { headers } from "next/headers";
import { cache } from "react";
import { auth, type AuthSession } from "@/lib/auth";

/** İstekteki oturum. Aynı istekte birden çok çağrı tek sorgu yapar. */
export const getSession = cache(async (): Promise<AuthSession | null> =>
  auth.api.getSession({ headers: await headers() }),
);
