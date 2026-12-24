import { type DB } from "~/server/db";
import { generatedReadmes } from "~/server/db/schema";
import { and, eq } from "drizzle-orm";

/** Six characters from a secure source: the ID is the only key to a shared page. */
export function generateShortId(length = 6): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  while (result.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      // 252 is the largest multiple of 36 below 256, so every character is as likely.
      if (byte < 252 && result.length < length) result += chars[byte % 36];
    }
  }
  return result;
}

/**
 * Generates a unique short ID that doesn't exist for a given repo path
 * @param db Database client
 * @param repoPath Repository path
 * @param maxAttempts Maximum number of attempts to generate a unique ID
 * @returns A unique short ID for the repo
 */
export async function generateUniqueShortId(
  db: DB,
  repoPath: string,
  maxAttempts = 10
): Promise<string> {
  let attempts = 0;
  
  while (attempts < maxAttempts) {
    const candidateId = generateShortId();
    
    // Check if this ID is already used for this repo
    const existing = await db.query.generatedReadmes.findFirst({
      where: and(
        eq(generatedReadmes.repoPath, repoPath),
        eq(generatedReadmes.shortId, candidateId)
      ),
    });
    
    if (!existing) {
      return candidateId;
    }
    
    attempts++;
  }
  
  throw new Error("No free short ID was found");
} 