import { describe, expect, it } from "vitest";
import { removeWrapper } from "~/utils/clean-stream";
import { parseGithubRepo } from "~/utils/github-url";

async function clean(text: string, size: number) {
  const source = async function* () {
    for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
  };
  let result = "";
  for await (const chunk of removeWrapper(source())) result += chunk;
  return result;
}

const body = "# Title\n\n```bash\nnpm test\n```\n\nThe end";

describe("AI answer", () => {
  it.each([1, 3, 7, 50, 1000])("removes the wrapper in chunks of %i", async (n) => {
    expect(await clean("```md\n" + body + "\n```", n)).toBe(body);
    expect(await clean("```markdown\n" + body + "\n```\n", n)).toBe(body);
  });
  it.each([1, 1000])("keeps a short answer (%i)", async (n) => {
    expect(await clean("# Hi", n)).toBe("# Hi");
    expect(await clean("```md\n# Hi\n```", n)).toBe("# Hi");
  });
  it("keeps a code block at the end when there is no wrapper", async () => {
    const text = "# Title and more text\n\n```bash\nnpm test\n```";
    expect(await clean(text, 4)).toBe(text);
  });
});

describe("GitHub address", () => {
  it.each([
    ["https://github.com/Sam/Repo", "sam/repo"],
    ["https://github.com/sam/repo.git", "sam/repo"],
    ["https://github.com/sam/repo/tree/main/src", "sam/repo"],
  ])("reads %s", (url, path) => expect(parseGithubRepo(url)).toBe(path));
  it.each([
    "https://github.com/sam",
    "https://github.com.evil.com/a/b",
    "https://evil.com/github.com/a",
    "file:///etc/passwd",
    "https://github.com/../..",
    "text",
  ])("refuses %s", (url) => expect(parseGithubRepo(url)).toBeNull());
});
