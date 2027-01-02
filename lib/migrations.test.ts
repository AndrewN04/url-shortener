import { createHash } from "node:crypto";
import { it, expect } from "vitest";
import { migrations } from "@/lib/migrations";

// The number decides if a migration has run already
it("should number the migrations from 1, without a gap", () => {
    expect(migrations.map(({ version }) => version)).toEqual(migrations.map((_, i) => i + 1));
});

// A database that has applied a migration never runs it again, so a change in an old one would reach only new databases.
// After a new migration, add its first 12 characters here. Never change one that is here already.
it("should never change a migration that databases have applied", () => {
    const hashes = migrations.map(({ sql }) => createHash("sha256").update(sql.replaceAll("\r\n", "\n")).digest("hex").slice(0, 12));
    expect(hashes).toEqual(["02e0e351a7fd", "eb7c7b8b07cf", "7ef3d70b4fd0", "7e1922b269bc"]);
});
