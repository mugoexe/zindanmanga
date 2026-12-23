import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

/**
 * Node bir adrese bağlanmak için yalnızca 250 ms bekler. Yavaş ağda bot
 * koruması doğrulaması düşüyor, kullanıcı kayıt olamıyordu.
 */
export function tuneNetwork(): void {
  setDefaultAutoSelectFamilyAttemptTimeout(2000);
}
