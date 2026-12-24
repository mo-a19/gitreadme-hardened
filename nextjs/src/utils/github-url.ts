const NAME = /^[A-Za-z0-9._-]{1,100}$/;

/** Returns "owner/repo" in lowercase, or null if it is not a GitHub repository. */
export function parseGithubRepo(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.hostname !== "github.com" && url.hostname !== "www.github.com") {
    return null;
  }
  const [owner, repo] = url.pathname
    .split("/")
    .filter(Boolean)
    .map((part) => part.replace(/\.git$/, ""));
  if (!owner || !repo || !NAME.test(owner) || !NAME.test(repo)) return null;
  if (/^\.+$/.test(owner) || /^\.+$/.test(repo)) return null;
  return `${owner}/${repo}`.toLowerCase();
}
