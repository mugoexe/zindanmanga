export const ADULT_AGE = 18;

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" });

/** Türkiye tarihine göre doldurulmuş yaş. `birthDate`: "2008-12-16". */
export function ageOn(birthDate: string, now = new Date()): number {
  const [year = 0, month = 0, day = 0] = birthDate.split("-").map(Number);
  const [nowYear = 0, nowMonth = 0, nowDay = 0] = today
    .format(now)
    .split("-")
    .map(Number);
  const hadBirthday = nowMonth > month || (nowMonth === month && nowDay >= day);
  return nowYear - year - (hadBirthday ? 0 : 1);
}
