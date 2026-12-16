import argon2 from "argon2";

// Argon2id, kütüphanenin varsayılan maliyetiyle (64 MiB bellek, 3 tur).
export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  return argon2.verify(hash, password);
}
