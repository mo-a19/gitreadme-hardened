# README Generator (hardened)

Paste the address of a public GitHub repository and an AI writes its README.
You can choose a template, leave files out, edit the result and share a link.

**Stack:** Next.js 15, React 18, TypeScript, tRPC, Drizzle, PostgreSQL,
NextAuth, Vertex AI, and a small Python service that reads repositories.

## What was fixed

| Problem | Now |
| --- | --- |
| Anyone with a link could overwrite any README, without signing in | Only its owner can change it |
| A shared README could run its own scripts in the visitor's browser | The HTML is cleaned before it is shown |
| Database setup stopped with an error on a new, empty database | It works from empty, and a test does it every time |
| Only one README per repository could be saved; the next one was lost | Several people can save one for the same repository |
| The daily limit could be avoided with an invented address or by sending requests together | It is counted before the work starts, in one step |
| A failed attempt used up a turn or made the count negative | The turn is given back, never below zero |
| Short AI answers disappeared, and code marks could be left at the end | The complete text is kept, however it arrives |
| The dashboard showed the use of some other day | It shows today |
| Errors sent server details to the browser | Details stay in the server log |
| The page told search engines about a 5-star rating from 10 people that did not exist | Removed |
| Nothing ran without a Google Cloud account, a packing service and an analytics key | Demo mode needs only a database |
| A second README in one visit could end in an error page | The address is built from the repository name |
| No tests and no automatic checks | 26 tests, and checks on every push |

## Run it

You need Node 20 or newer and pnpm.

```sh
cd nextjs
pnpm install
cp .env.example .env.local
```

In `.env.local` set `AUTH_SECRET` (any long random text) and
`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres`. Then:

```sh
pnpm db:local   # a local database; leave it running
pnpm dev        # in a second terminal, http://localhost:3000
```

This is demo mode: it always gives an example README and has no sign-in.

For real READMEs set `USE_MOCK_RESPONSES="false"`, fill in the other values, and
start the Python service (Python 3.10 or newer):

```sh
cd repo-packer
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # set REPO_PACKER_TOKEN
gunicorn --bind :8080 --timeout 120 pack:app
```

With your own database, run `pnpm db:migrate` instead of `pnpm db:local`.

## Checks

`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`

The tests use a real PostgreSQL in memory. They cover who may edit, the daily
limit, the text from the AI, and which addresses are accepted.

## Limits

- Google sign-in, Vertex AI and the Python service were not run, because they
  need accounts and keys. The tests use a stand-in for the AI.
- The limit for visitors uses the address your host adds to `x-forwarded-for`.
  Behind more than one proxy, check that this is the visitor's address.
- READMEs are public to anyone who has the link.

## License

MIT, see [LICENSE](LICENSE). Based on
[gitreadme](https://github.com/owengretzinger/gitreadme).
