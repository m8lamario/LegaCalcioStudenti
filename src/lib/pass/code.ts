import { randomBytes } from "node:crypto";

/** Crockford base32: no I, L, O, U, so a code read aloud at the gate stays unambiguous. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 16;

export function generatePassCode() {
  const bytes = randomBytes(CODE_LENGTH);
  let code = "";
  for (const byte of bytes) {
    code += ALPHABET[byte % ALPHABET.length];
  }
  return code;
}

export function normalizePassCode(input: string) {
  return input
    .toUpperCase()
    .replaceAll(/[IL]/g, "1")
    .replaceAll("O", "0")
    .replaceAll(/[^0-9A-Z]/g, "");
}

export function isPassCodeShape(code: string) {
  if (code.length !== CODE_LENGTH) return false;
  return [...code].every((char) => ALPHABET.includes(char));
}

export function formatPassCode(code: string) {
  return code.match(/.{1,4}/g)?.join("-") ?? code;
}
