import { it, expect } from "vitest";
import { migrations } from "@/lib/migrations";

// The number decides if a migration has run already
it("should number the migrations from 1, without a gap", () => {
    expect(migrations.map(({ version }) => version)).toEqual(migrations.map((_, i) => i + 1));
});
