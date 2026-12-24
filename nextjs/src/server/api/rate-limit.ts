import { and, eq, gt, lt, sql } from "drizzle-orm";
import { type Session } from "next-auth";
import { type DB } from "~/server/db";
import { generationLimits } from "../db/schema";
import { createRateLimitError, type ApiErrorResponse } from "~/types/errors";

export const UNAUTHENTICATED_LIMIT = 2;
export const AUTHENTICATED_LIMIT = 15;

export interface RateLimitInfo {
  remaining: number;
  total: number;
  used: number;
  isAuthenticated: boolean;
}

/**
 * Takes the last address in x-forwarded-for, the one your own host added.
 * The first ones come from the visitor, who can write anything there.
 */
export function getClientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  return forwarded ?? headers.get("x-real-ip") ?? null;
}

function getCounter(ipAddress: string | null, session: Session | null) {
  if (session?.user) {
    const userId = session.user.id;
    return {
      total: AUTHENTICATED_LIMIT,
      isAuthenticated: true,
      values: { userId },
      target: [generationLimits.userId, generationLimits.date],
      today: and(
        eq(generationLimits.userId, userId),
        eq(generationLimits.date, sql`CURRENT_DATE`),
      ),
    };
  }
  // Visitors without a known address share one counter instead of having none.
  const address = ipAddress ?? "unknown";
  return {
    total: UNAUTHENTICATED_LIMIT,
    isAuthenticated: false,
    values: { ipAddress: address },
    target: [generationLimits.ipAddress, generationLimits.date],
    today: and(
      eq(generationLimits.ipAddress, address),
      eq(generationLimits.date, sql`CURRENT_DATE`),
    ),
  };
}

const toInfo = (
  counter: ReturnType<typeof getCounter>,
  used: number,
): RateLimitInfo => ({
  used,
  total: counter.total,
  remaining: Math.max(0, counter.total - used),
  isAuthenticated: counter.isAuthenticated,
});

export async function getRateLimit(
  db: DB,
  ipAddress: string | null,
  session: Session | null,
): Promise<RateLimitInfo> {
  const counter = getCounter(ipAddress, session);
  const row = await db.query.generationLimits.findFirst({
    where: counter.today,
  });
  return toInfo(counter, row?.count ?? 0);
}

/** Counts one generation, or refuses it. One statement, so it cannot race. */
export async function takeGeneration(
  db: DB,
  ipAddress: string | null,
  session: Session | null,
): Promise<{ allowed: true } | { allowed: false; error: ApiErrorResponse }> {
  const counter = getCounter(ipAddress, session);
  const rows = await db
    .insert(generationLimits)
    .values({ ...counter.values, count: 1, date: sql`CURRENT_DATE` })
    .onConflictDoUpdate({
      target: counter.target,
      set: { count: sql`${generationLimits.count} + 1` },
      setWhere: lt(generationLimits.count, counter.total),
    })
    .returning({ count: generationLimits.count });
  if (rows.length > 0) return { allowed: true };

  const advice = counter.isAuthenticated
    ? "Please try again tomorrow."
    : `Please sign in to get ${AUTHENTICATED_LIMIT} generations per day, or try again tomorrow.`;
  return {
    allowed: false,
    error: createRateLimitError(
      toInfo(counter, counter.total),
      `You have reached your daily limit of ${counter.total} generations. ${advice}`,
    ),
  };
}

/** Gives one generation back after a failure. Never goes below zero. */
export async function refundGeneration(
  db: DB,
  ipAddress: string | null,
  session: Session | null,
): Promise<void> {
  await db
    .update(generationLimits)
    .set({ count: sql`${generationLimits.count} - 1` })
    .where(
      and(getCounter(ipAddress, session).today, gt(generationLimits.count, 0)),
    );
}
