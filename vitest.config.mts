import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["lib/**/*.test.ts", "tests/**/*.test.ts"],
        setupFiles: ["tests/fake-postgres.ts"],
    },
    resolve: {
        alias: {
            "@": import.meta.dirname,
        },
    },
});
