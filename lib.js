/**
 * Thrown when a JWT cannot be decoded.
 */
export class InvalidTokenError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidTokenError";
  }
}

/**
 * Decode a Base64URL string into UTF-8 text.
 *
 * JWT uses Base64URL encoding:
 *   "+" => "-"
 *   "/" => "_"
 *   padding "=" omitted
 */
export function decodeBase64Url(input) {
  if (typeof input !== "string") {
    throw new TypeError("Expected string");
  }

  // JWT segments may contain only Base64URL characters.
  if (!/^[A-Za-z0-9_-]+$/.test(input) || input.length % 4 === 1) {
    throw new Error("Invalid Base64URL characters");
  }

  // Convert Base64URL -> Base64.
  let base64 = input
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(input.length / 4) * 4, "=")

  // Restore required padding.
  // switch (base64.length % 4) {
  //   case 0:
  //     break;
  //   case 2:
  //     base64 += "==";
  //     break;
  //   case 3:
  //     base64 += "=";
  //     break;
  //   default:
  //     throw new Error("Invalid Base64URL length");
  // }

  // Decode base64 into raw bytes.
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));

  // Decode UTF-8.
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function jwtDecode(token, { header = false } = {}) {
  if (typeof token !== "string") {
    throw new InvalidTokenError("JWT must be a string");
  }

  const parts = token.split(".");

  if (parts.length !== 3) {
    throw new InvalidTokenError(
      "JWT must contain exactly 3 parts"
    );
  }

  const segment = header ? parts[0] : parts[1];

  let json;

  try {
    json = decodeBase64Url(segment);
  } catch (err) {
    throw new InvalidTokenError(
      `Invalid JWT encoding: ${err.message}`
    );
  }

  try {
    return JSON.parse(json);
  } catch (err) {
    throw new InvalidTokenError(
      `Invalid JWT JSON: ${err.message}`
    );
  }
}

export function encodeBase64(utf8_text) {
  if (typeof utf8_text !== "string") {
    throw new TypeError("Expected string");
  }
  const bytes = new TextEncoder().encode(utf8_text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}


