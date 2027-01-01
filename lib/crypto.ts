import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { config } from "./config.ts";

// The digits and letters without those that look alike: 0 O o, 1 I i l
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz";

/** A new API key: sk_ and 256 random bits */
export function generateApiKey(): string {
    return `sk_${randomBytes(32).toString("hex")}`;
}

/** What the database keeps of an API key. Nobody can find the key from it, because the key is random. */
export function hashApiKey(apiKey: string): string {
    const pepper = process.env["API_KEY_PEPPER"]; // only for keys that were made with one
    return (pepper ? createHmac("sha256", pepper) : createHash("sha256")).update(apiKey).digest("hex");
}

/** A new code for a link */
export function generateShortCode(): string {
    return Array.from({ length: config.codeLength }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}
