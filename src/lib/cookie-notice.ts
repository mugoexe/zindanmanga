/** Çerez bildiriminin kapatıldığını tutan anahtar ve bildirimin kimliği. */
export const COOKIE_NOTICE_KEY = "zindan:cookie-notice";
export const COOKIE_NOTICE_ID = "cerez-bildirimi";

/**
 * Bildirim sunucuda her zaman çizilir. Bu betik, sayfa boyanmadan önce kapatan
 * kişide bildirimi gizler: ilk gelende sayfa kaymaz, kapatana bir an bile
 * görünmez.
 */
export const COOKIE_NOTICE_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(COOKIE_NOTICE_KEY)})==="1")document.getElementById(${JSON.stringify(COOKIE_NOTICE_ID)}).hidden=true}catch(e){}`;
