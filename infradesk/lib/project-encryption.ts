import { createCipheriv, randomBytes } from "node:crypto";

function encryptionKey() {
  const encoded = process.env.ENV_ENCRYPTION_KEY;
  if (!encoded) throw new Error("ENV_ENCRYPTION_KEY is not configured.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("ENV_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return key;
}

export function encryptProjectSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}
