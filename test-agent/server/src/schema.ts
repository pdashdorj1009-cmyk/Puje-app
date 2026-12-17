// Drizzle schema for the Test Agent artifact.
//
// error_codes: the technician's own catalog of Foxconn test station error
// codes — code, meaning (aldaanii utga), likely cause, and fix steps
// (zasah alham). Rows are added by the user (by hand or from a pasted log);
// nothing is seeded.
//
// occurrences: one row per logged failure — which code fired, on which
// station, on which unit, and when. The analysis views aggregate these.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const errorCodes = sqliteTable("error_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Normalized lookup key: uppercased, separators stripped (e.g. "E0A1F").
  codeKey: text("code_key").notNull().unique(),
  // The code as the station prints it (e.g. "E0-A1F").
  code: text("code").notNull(),
  meaning: text("meaning").notNull().default(""),
  cause: text("cause").notNull().default(""),
  // Fix steps, one step per line.
  fixSteps: text("fix_steps").notNull().default(""),
  severity: text("severity", { enum: ["info", "warning", "critical"] })
    .notNull()
    .default("warning"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const occurrences = sqliteTable("occurrences", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Null when the fired code is not in the catalog yet.
  errorCodeId: integer("error_code_id"),
  // The code as fired, kept verbatim for undocumented codes too.
  rawCode: text("raw_code").notNull(),
  station: text("station").notNull().default(""),
  unitSn: text("unit_sn").notNull().default(""),
  note: text("note").notNull().default(""),
  occurredAt: integer("occurred_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
