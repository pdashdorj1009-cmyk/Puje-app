// Actions for the Test Agent artifact.
//
// The catalog (error_codes) is the technician's own knowledge base: every
// row is entered by the user, by hand or while resolving a pasted log.
// Nothing is seeded and nothing is fetched from outside — Foxconn station
// codes are line-specific, so an invented catalog would be worse than an
// honest empty one.
//
// lookupCode resolves a typed/pasted code against the catalog.
// analyzeLog parses a pasted station log, extracts candidate codes, and
// matches them against the catalog so documented codes come back with
// their meaning and fix steps, and undocumented ones are flagged.
// logOccurrence records one failure for the data-analysis views.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const severityEnum = z.enum(["info", "warning", "critical"]);

const codeShape = z.object({
  id: z.number(),
  code: z.string(),
  meaning: z.string(),
  cause: z.string(),
  fixSteps: z.array(z.string()),
  severity: severityEnum,
  occurrences: z.number(),
  lastSeen: z.string().nullable(),
});

type CodeRow = typeof schema.errorCodes.$inferSelect;
type OccRow = typeof schema.occurrences.$inferSelect;

// Lookup key: uppercase, strip separators and spaces so "E0-A1F", "e0 a1f"
// and "E0A1F" all resolve to the same catalog row.
function codeKey(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function toCode(row: CodeRow, occs: OccRow[]) {
  const mine = occs.filter((o) => o.errorCodeId === row.id);
  const last = mine.length ? mine.reduce((a, b) => (a.occurredAt >= b.occurredAt ? a : b)) : null;
  return {
    id: row.id,
    code: row.code,
    meaning: row.meaning,
    cause: row.cause,
    fixSteps: row.fixSteps.split("\n").map((s) => s.trim()).filter(Boolean),
    severity: row.severity,
    occurrences: mine.length,
    lastSeen: last ? last.occurredAt.toISOString() : null,
  };
}

async function loadAll(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const codes = await db.select().from(schema.errorCodes).orderBy(asc(schema.errorCodes.code));
  const occs = await db.select().from(schema.occurrences).orderBy(desc(schema.occurrences.occurredAt));
  return { db, codes, occs };
}

// Candidate error codes inside free text: tokens mixing letters and digits
// (E0A1F, ERR-2041, 0x3F, POST 7F). Pure numbers and pure words are skipped
// so serials like "20261213" and words like "FAIL" don't become codes.
function extractCodes(text: string): string[] {
  const tokens = text.toUpperCase().match(/[A-Z0-9]+(?:[-_.][A-Z0-9]+)*/g) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokens) {
    if (!/[A-Z]/.test(token) || !/[0-9]/.test(token)) continue;
    if (token.length < 3 || token.length > 20) continue;
    const key = codeKey(token);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  return out;
}

const okResponse = z.object({ ok: z.literal(true) });

export const Actions = {
  getState: defineAction({
    description:
      "Returns the full error-code catalog with per-code occurrence counts, the recent failure log, and summary stats (totals, today's failures, most frequent codes, per-station counts).",
    request: z.object({}),
    response: z.object({
      codes: z.array(codeShape),
      recent: z.array(
        z.object({
          id: z.number(),
          rawCode: z.string(),
          codeId: z.number().nullable(),
          station: z.string(),
          unitSn: z.string(),
          note: z.string(),
          occurredAt: z.string(),
        }),
      ),
      stats: z.object({
        totalCodes: z.number(),
        totalFailures: z.number(),
        todayFailures: z.number(),
        topCodes: z.array(z.object({ code: z.string(), count: z.number() })),
        stations: z.array(z.object({ station: z.string(), count: z.number() })),
      }),
    }),
    async handler(ctx) {
      const { codes, occs } = await loadAll(ctx);
      const shaped = codes.map((c) => toCode(c, occs));
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const byCode = new Map<string, number>();
      const byStation = new Map<string, number>();
      for (const o of occs) {
        byCode.set(o.rawCode, (byCode.get(o.rawCode) ?? 0) + 1);
        const st = o.station.trim() || "—";
        byStation.set(st, (byStation.get(st) ?? 0) + 1);
      }
      return {
        codes: shaped,
        recent: occs.slice(0, 30).map((o) => ({
          id: o.id,
          rawCode: o.rawCode,
          codeId: o.errorCodeId,
          station: o.station,
          unitSn: o.unitSn,
          note: o.note,
          occurredAt: o.occurredAt.toISOString(),
        })),
        stats: {
          totalCodes: codes.length,
          totalFailures: occs.length,
          todayFailures: occs.filter((o) => o.occurredAt >= startOfToday).length,
          topCodes: [...byCode.entries()]
            .map(([code, count]) => ({ code, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8),
          stations: [...byStation.entries()]
            .map(([station, count]) => ({ station, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8),
        },
      };
    },
  }),

  lookupCode: defineAction({
    description:
      "Looks up one error code in the catalog (case and separators ignored) and returns its meaning, cause and fix steps, or found:false when the code is not documented yet.",
    request: z.object({ code: z.string().trim().min(1).max(64) }),
    response: z.object({
      found: z.boolean(),
      entry: codeShape.nullable(),
    }),
    async handler(ctx, args) {
      const { codes, occs } = await loadAll(ctx);
      const key = codeKey(args.code);
      const row = codes.find((c) => c.codeKey === key);
      return { found: !!row, entry: row ? toCode(row, occs) : null };
    },
  }),

  analyzeLog: defineAction({
    description:
      "Parses a pasted test-station log: extracts candidate error codes, returns the documented ones with meaning and fix steps, and lists the undocumented codes it found.",
    request: z.object({ text: z.string().trim().min(1).max(20000) }),
    response: z.object({
      found: z.array(
        z.object({
          raw: z.string(),
          entry: codeShape,
        }),
      ),
      unknown: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const { codes, occs } = await loadAll(ctx);
      const candidates = extractCodes(args.text);
      const found: { raw: string; entry: z.infer<typeof codeShape> }[] = [];
      const unknown: string[] = [];
      for (const raw of candidates) {
        const row = codes.find((c) => c.codeKey === codeKey(raw));
        if (row) found.push({ raw, entry: toCode(row, occs) });
        else unknown.push(raw);
      }
      return { found, unknown };
    },
  }),

  saveCode: defineAction({
    description:
      "Adds a new error code to the catalog, or updates the existing entry when the same code is saved again. Fix steps are stored one step per line.",
    request: z.object({
      code: z.string().trim().min(1).max(64),
      meaning: z.string().trim().max(2000).default(""),
      cause: z.string().trim().max(2000).default(""),
      fixSteps: z.string().max(6000).default(""),
      severity: severityEnum.default("warning"),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const key = codeKey(args.code);
      if (!key) throw new Error("Кодонд үсэг эсвэл тоо байх ёстой.");
      const existing = await db
        .select()
        .from(schema.errorCodes)
        .where(eq(schema.errorCodes.codeKey, key));
      const values = {
        code: args.code.trim(),
        meaning: args.meaning,
        cause: args.cause,
        fixSteps: args.fixSteps,
        severity: args.severity,
        updatedAt: new Date(),
      };
      const first = existing[0];
      if (first) {
        await db.update(schema.errorCodes).set(values).where(eq(schema.errorCodes.id, first.id));
      } else {
        await db.insert(schema.errorCodes).values({ codeKey: key, ...values });
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteCode: defineAction({
    description: "Removes one error code from the catalog; its logged occurrences stay in the failure history.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.errorCodes).where(eq(schema.errorCodes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  logOccurrence: defineAction({
    description:
      "Logs one failure occurrence (code, station, unit serial, note) for the data-analysis views; the code does not need to be in the catalog.",
    request: z.object({
      code: z.string().trim().min(1).max(64),
      station: z.string().trim().max(64).default(""),
      unitSn: z.string().trim().max(64).default(""),
      note: z.string().trim().max(500).default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const key = codeKey(args.code);
      const match = await db
        .select()
        .from(schema.errorCodes)
        .where(eq(schema.errorCodes.codeKey, key));
      await db.insert(schema.occurrences).values({
        errorCodeId: match[0]?.id ?? null,
        rawCode: args.code.trim().toUpperCase(),
        station: args.station,
        unitSn: args.unitSn,
        note: args.note,
      });
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteOccurrence: defineAction({
    description: "Deletes one logged failure occurrence from the history.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.occurrences).where(eq(schema.occurrences.id, args.id));
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),
} satisfies ActionsModule;
