// Tarayıcı bildirimi için VAPID anahtar çifti üretir. Çıktıyı .env.production'a
// koy; gizli anahtarı başka yere yazma. Anahtar değişirse bütün tarayıcıların
// yeniden abone olması gerekir.
import { generateVAPIDKeys } from "web-push";

const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:destek@ornek.com");
