import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "~/server/db/schema";

vi.mock("~/server/auth", () => ({ auth: async () => null }));
vi.mock("~/server/db", async () => ({
  db: drizzle(new PGlite(), { schema: await import("~/server/db/schema") }),
}));
const ai = vi.hoisted(() => ({ fail: false }));
vi.mock("~/utils/vertex-ai", () => ({
  generateReadmeWithAIStream: async function* () {
    yield "# Hello";
    if (ai.fail) throw new Error("secret key abc123 was refused");
    yield " world";
  },
}));

const { db } = await import("~/server/db");
const { createCaller } = await import("~/server/api/root");

const as = (id?: string, headers: Record<string, string> = {}) =>
  createCaller({
    db,
    headers: new Headers({ "x-real-ip": "10.0.0.1", ...headers }),
    session: id ? ({ user: { id }, expires: "" }) : null,
  });

async function generate(
  caller: ReturnType<typeof as>,
  repoUrl = "https://github.com/Sam/Repo",
) {
  const chunks: string[] = [];
  const stream = await caller.readme.generateReadmeStream({
    repoUrl,
    templateContent: "",
    additionalContext: "",
  });
  for await (const chunk of stream) chunks.push(chunk);
  return {
    chunks,
    text: chunks.join("|"),
    shortId: chunks.find((c) => c.startsWith("SHORT_ID:"))?.slice(9) ?? "",
  };
}

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await migrate(db as never, { migrationsFolder: "./drizzle" });
}, 60_000);
beforeEach(async () => {
  ai.fail = false;
  await db.delete(schema.generatedReadmes);
  await db.delete(schema.generationLimits);
  await db.delete(schema.users);
  await db.insert(schema.users).values([
    { id: "sam", email: "sam@example.com" },
    { id: "eve", email: "eve@example.com" },
  ]);
});

describe("editing", () => {
  it("lets only the owner change a README", async () => {
    const { shortId } = await generate(as("sam"));
    const change = { repoPath: "sam/repo", shortId, content: "changed" };
    await expect(as().readme.updateReadme(change)).rejects.toThrow();
    await expect(as("eve").readme.updateReadme(change)).rejects.toThrow();
    const page = { repoPath: "sam/repo", shortId };
    expect((await as().readme.getByShortId(page)).content).toBe("# Hello world");
    await as("sam").readme.updateReadme(change);
    expect((await as().readme.getByShortId(page)).content).toBe("changed");
  });

  it("does not show the owner's ID to visitors", async () => {
    const { shortId } = await generate(as("sam"));
    const page = { repoPath: "sam/repo", shortId };
    const seen = await as("eve").readme.getByShortId(page);
    expect(seen).not.toHaveProperty("userId");
    expect(seen.isOwner).toBe(false);
    expect((await as("sam").readme.getByShortId(page)).isOwner).toBe(true);
  });

  it("keeps several READMEs for one repository", async () => {
    const first = await generate(as("sam"));
    const second = await generate(as("eve"));
    expect(second.text).toContain("DONE");
    expect(first.shortId).not.toBe(second.shortId);
    expect(first.shortId).toHaveLength(6);
  });
});

describe("daily limit", () => {
  it("stops visitors after two", async () => {
    await generate(as());
    await generate(as());
    const third = await generate(as());
    expect(third.text).toMatch(/^ERROR:.*RATE_LIMIT/);
    expect(await db.select().from(schema.generatedReadmes)).toHaveLength(2);
  });

  it("holds when requests arrive together", async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => generate(as())));
    expect(all.filter((r) => r.chunks.includes("DONE"))).toHaveLength(2);
  });

  it("is not fooled by an invented address", async () => {
    const visit = (fake: string) =>
      generate(as(undefined, { "x-forwarded-for": `${fake}, 10.0.0.9` }));
    await visit("1.1.1.1");
    await visit("2.2.2.2");
    expect((await visit("3.3.3.3")).text).toContain("RATE_LIMIT");
  });

  it("gives the turn back after a failure, and hides the details", async () => {
    ai.fail = true;
    for (let i = 0; i < 4; i++) {
      const { text } = await generate(as("sam"));
      expect(text).toContain("ERROR:");
      expect(text).not.toContain("abc123");
    }
    const info = await as("sam").readme.getRateLimit();
    expect(info).toMatchObject({ used: 0, remaining: 15 });
  });

  it("shows today's use on the dashboard, not another day's", async () => {
    await db.insert(schema.generationLimits).values({
      userId: "sam",
      count: 9,
      date: new Date("2020-01-01T00:00:00Z"),
    });
    await generate(as("sam"));
    const { usageData } = await as("sam").dashboard.getUserData();
    expect(usageData.generationsToday).toBe(1);
  });
});

it("accepts only GitHub repositories", async () => {
  await expect(
    generate(as(), "http://169.254.169.254/latest/meta-data"),
  ).rejects.toThrow();
});
