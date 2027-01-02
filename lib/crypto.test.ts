import { afterEach, describe, it, expect, vi } from "vitest";
import {
    generateApiKey,
    hashApiKey,
    hashesOf,
    generateShortCode,
} from "@/lib/crypto";

describe("crypto utilities", () => {
    it("should make a key of sk_ and 64 hex characters", () => {
        expect(generateApiKey()).toMatch(/^sk_[a-f0-9]{64}$/);
    });

    // The expected values are published test vectors. A hash that changes makes every key useless.
    describe("hashApiKey", () => {
        afterEach(() => void vi.unstubAllEnvs());

        it.each([undefined, ""])("should be the SHA-256 of the key when API_KEY_PEPPER is %j", (pepper) => {
            vi.stubEnv("API_KEY_PEPPER", pepper);
            // FIPS 180-4, example "abc"
            expect(hashApiKey("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        });

        it("should be the HMAC of the key with API_KEY_PEPPER, for keys that were made with one", () => {
            vi.stubEnv("API_KEY_PEPPER", "Jefe");
            // RFC 4231, test case 2
            expect(hashApiKey("what do ya want for nothing?")).toBe(
                "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
            );
        });

        it("should be the first of the two in hashesOf. The second one has no pepper, as in a check code", () => {
            vi.stubEnv("API_KEY_PEPPER", "Jefe");
            expect(hashesOf("abc")).toEqual([hashApiKey("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"]);
        });
    });

    describe("generateShortCode", () => {
        it("should only use URL-safe characters", () => {
            const code = Array.from({ length: 10 }, generateShortCode).join("");
            expect(code).not.toMatch(/[0O1lI]/);
            expect(code).toMatch(/^[a-zA-Z0-9]+$/);
        });

        it("should use default length from config", () => {
            const code = generateShortCode();
            expect(code.length).toBe(12);
        });

        it("should use each of its 55 characters equally often", () => {
            const counts = new Map<string, number>();
            for (const character of Array.from({ length: 10_000 }, generateShortCode).join("")) {
                counts.set(character, (counts.get(character) ?? 0) + 1);
            }

            expect(counts.size).toBe(55);
            for (const count of counts.values()) {
                // 15 % is 7 times the deviation that chance alone gives
                expect(Math.abs(count / (120_000 / 55) - 1)).toBeLessThan(0.15);
            }
        });
    });
});
