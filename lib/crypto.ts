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

/** The two hashes under which the database can know a key. One that came as a check code has the second. */
export function hashesOf(apiKey: string): [string, string] {
    return [hashApiKey(apiKey), createHash("sha256").update(apiKey).digest("hex")];
}

/**
 * Shows that this server has the hash of a key, and tells nothing about it. It holds for one question and one address,
 * so nobody can use it again. Nobody can pass it on either, unless a proxy sends the server any Host that a visitor asks for.
 * Extensions that are out there compare it: it can never change.
 */
export function proofOf(keyHash: string, nonce: string, host: string): string {
    return createHmac("sha256", keyHash).update(`${nonce} ${host}`).digest("hex");
}

/** If a link can have this code. Older links have codes with look-alikes too. */
export const isShortCode = (code: string) => code.length === config.codeLength && /^[a-zA-Z0-9]+$/.test(code);

/** A new code for a link */
export function generateShortCode(): string {
    return Array.from({ length: config.codeLength }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}
