/**
 * Database Migration Script
 * Run with: npm run db:migrate
 */

import { fail } from "./fail.ts";
import { prepare } from "./prepare.ts";

console.log("Starting database migration...\n");
prepare().catch(fail);
