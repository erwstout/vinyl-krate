/** Only the digits: sleeves and databases print barcodes with spaces, dashes and arrows. */
export const barcodeDigits = (code: string): string => code.replace(/\D/g, "");

/**
 * The ways one barcode is written, the given one first. A US barcode has 12
 * digits, and scanners often report it as 13 with a zero in front.
 */
export function barcodeForms(code: string): string[] {
  const digits = barcodeDigits(code);
  if (digits.length === 13 && digits.startsWith("0")) return [digits, digits.slice(1)];
  if (digits.length === 12) return [digits, `0${digits}`];
  return [digits];
}

const withoutZeros = (code: string) => barcodeDigits(code).replace(/^0+/, "");

/** Whether two barcodes are the same one, written with or without zeros in front. */
export const sameBarcode = (a: string, b: string): boolean => withoutZeros(a) !== "" && withoutZeros(a) === withoutZeros(b);
