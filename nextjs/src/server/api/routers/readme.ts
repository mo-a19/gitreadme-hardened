import { z } from "zod";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "~/server/api/trpc";
import { generateReadmeWithAIStream } from "~/utils/vertex-ai";
import { packRepository } from "~/utils/api-client";
import { generatedReadmes } from "~/server/db/schema";
import { eq, and } from "drizzle-orm";
import {
  getClientIp,
  getRateLimit,
  refundGeneration,
  takeGeneration,
} from "../rate-limit";
import {
  createServerError,
  createTokenLimitError,
  isTokenLimitError,
} from "~/types/errors";
import { parseGithubRepo } from "~/utils/github-url";
import { generateUniqueShortId } from "~/utils/short-id";
import { TRPCError } from "@trpc/server";

export const readmeRouter = createTRPCRouter({
  getRateLimit: publicProcedure.query(async ({ ctx }) => {
    return getRateLimit(ctx.db, getClientIp(ctx.headers), ctx.session);
  }),

  generateReadmeStream: publicProcedure
    .input(
      z.object({
        repoUrl: z
          .string()
          .max(300)
          .refine((url) => parseGithubRepo(url) !== null, {
            message: "Please enter the address of a GitHub repository",
          }),
        templateContent: z.string().max(100_000),
        additionalContext: z.string().max(200_000),
        excludePatterns: z.array(z.string().max(300)).max(200).optional(),
      }),
    )
    .mutation(async function* ({ ctx, input }) {
      const { session, db } = ctx;
      const ipAddress = getClientIp(ctx.headers);
      const repoPath = parseGithubRepo(input.repoUrl)!;
      const repoUrl = `https://github.com/${repoPath}`;
      let generatedContent = "";
      let counted = false;

      try {
        const permission = await takeGeneration(db, ipAddress, session);
        if (!permission.allowed) {
          yield "ERROR:" + JSON.stringify(permission.error);
          return;
        }
        counted = true;

        // Always generate a new unique shortId for each README generation
        const shortId = await generateUniqueShortId(db, repoPath);

        // Pack repository using Python server
        const repoPackerResult = await packRepository(
          repoUrl,
          undefined,
          undefined,
          input.excludePatterns,
        );

        if (!repoPackerResult.success) {
          // Refund rate limit for any packing errors
          await refundGeneration(db, ipAddress, session);

          // Check if the error is a token limit exceeded error
          if (isTokenLimitError(repoPackerResult.error)) {
            const { files_analyzed, estimated_tokens, largest_files } =
              repoPackerResult.error;
            const tokenLimitError = createTokenLimitError(
              files_analyzed,
              estimated_tokens,
              largest_files,
            );
            yield "ERROR:" + JSON.stringify(tokenLimitError);
            return;
          }

          yield "ERROR:" + JSON.stringify(repoPackerResult.error);
          return;
        }

        yield "DONE_PACKING";
        // Send the shortId to the client for URL updates
        yield "SHORT_ID:" + shortId;

        // Generate README using Vertex AI with streaming
        console.log("Generating content with Vertex AI...");
        const stream = generateReadmeWithAIStream(
          repoPackerResult.content,
          input.templateContent,
          input.additionalContext,
          repoUrl,
        );

        for await (const chunk of stream) {
          generatedContent += chunk;
          yield "AI:" + chunk;
        }

        if (!generatedContent.trim()) throw new Error("The AI returned no text");

        // Only save the README to the database once generation is complete
        await db.insert(generatedReadmes).values({
          repoPath,
          shortId,
          content: generatedContent,
          userId: session?.user.id,
        });

        yield "DONE";
        return;
      } catch (error) {
        // The details stay in the server log; they can hold private settings.
        console.error("README generation failed:", error);
        if (counted) {
          await refundGeneration(db, ipAddress, session).catch((reason) =>
            console.error("Refund failed:", reason),
          );
        }
        yield "ERROR:" +
          JSON.stringify(
            createServerError("The README could not be created. Try again."),
          );
        return;
      }
    }),

  getByShortId: publicProcedure
    .input(
      z.object({
        repoPath: z.string(),
        shortId: z.string(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const normalizedRepoPath = input.repoPath.toLowerCase();

      const readme = await ctx.db.query.generatedReadmes.findFirst({
        where: and(
          eq(generatedReadmes.repoPath, normalizedRepoPath),
          eq(generatedReadmes.shortId, input.shortId),
        ),
      });

      if (!readme) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "README not found",
        });
      }

      // Add isOwner field to indicate if the current user is the owner of the readme
      const { userId, ...publicFields } = readme;
      return {
        ...publicFields,
        isOwner: userId !== null && ctx.session?.user.id === userId,
      };
    }),

  getRecentReadmes: publicProcedure.query(async ({ ctx }) => {
    if (!ctx.session) return [];
    const readmes = await ctx.db.query.generatedReadmes.findMany({
      where: eq(generatedReadmes.userId, ctx.session.user.id),
      orderBy: (generatedReadmes, { desc }) => [
        desc(generatedReadmes.updatedAt),
      ],
      limit: 6,
    });
    return readmes;
  }),

  updateReadme: protectedProcedure
    .input(
      z.object({
        repoPath: z.string(),
        shortId: z.string(),
        content: z.string().max(500_000),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const normalizedRepoPath = input.repoPath.toLowerCase();

      const updated = await ctx.db
        .update(generatedReadmes)
        .set({
          content: input.content,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(generatedReadmes.repoPath, normalizedRepoPath),
            eq(generatedReadmes.shortId, input.shortId),
            eq(generatedReadmes.userId, ctx.session.user.id),
          ),
        )
        .returning({ id: generatedReadmes.id });

      if (updated.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "README not found, or it belongs to someone else",
        });
      }

      return { success: true };
    }),
});
