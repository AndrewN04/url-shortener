import { describe, it, expect, vi, beforeEach } from "vitest";
import { config } from "@/lib/config";

describe("config", () => {
    beforeEach(() => {
        vi.unstubAllEnvs();
    });

    describe("databaseUrl", () => {
        it("should return DATABASE_URL when set", () => {
            vi.stubEnv("DATABASE_URL", "postgresql://test:test@localhost/test");
            expect(config.databaseUrl()).toBe("postgresql://test:test@localhost/test");
        });

        it("should throw when DATABASE_URL is not set", () => {
            vi.stubEnv("DATABASE_URL", "");
            expect(() => config.databaseUrl()).toThrow(
                "Missing required environment variable: DATABASE_URL"
            );
        });
    });
});
