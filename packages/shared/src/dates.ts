/** A date as YYYY-MM-DD in the local time zone, the server's or the phone's. */
export const localIsoDate = (d: Date = new Date()): string =>
  [String(d.getFullYear()).padStart(4, "0"), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
