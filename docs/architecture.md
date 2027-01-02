# How it works

One small server in TypeScript and one Postgres database. There is no framework and no build, because Node.js runs the TypeScript files as they are. Nothing runs in the background.

```mermaid
flowchart LR
  E[Extension or script] -->|"POST /api/v1/shorten"| S[server.ts]
  V[Visitor] -->|"GET /code"| S
  S -->|"302"| V
  S <--> D[(Postgres)]
  A[Admin commands] --> D
```

When you make a link, the server looks up your API key and the links that this key made in the last minute. Then it checks the lifetime and the address, picks a random code and saves one row. A third query deletes the addresses of links that [ended more than 30 days ago](#database).

When somebody opens a link, the server looks up the code with one query. It redirects to the address, or shows a page that says why it can't. A code that doesn't have exactly 12 letters and digits gets the 404 page without a query, so bots that try addresses like `/admin` don't wake the database.

The [API reference](./api.md) has the exact answers.

## Where things are

| Path | What's in it |
| --- | --- |
| `server.ts` | Every address of the site. Start reading here. |
| `app/` | What they do: `shorten.ts`, `keys.ts`, `link.ts`, `health.ts`, `home.ts`, `privacy.ts` and `contact.ts`, which only go.a04.dev shows |
| `lib/` | What they share: limits, database, migrations, keys and codes, headers, the frame of the pages |
| `public/` | The style sheet `site.css`, the fonts, icons, pictures and the demo. `public/site.js` plays the demo and sends the contact form, `public/js/header.js` runs the tape in the header, and `public/js/film.js` plays the demo inside iPhone apps. The other scripts in `public/js/` draw the tape measure in 3D, only on the home page of go.a04.dev. |
| `scripts/` | The start of the server, the setup of the database and the admin commands |
| `extension/` | The [browser extension](../extension/README.md) |
| `tests/` | The tests. Some stand beside the code in `lib/`. |
| `vercel.json`, `netlify.toml`, `netlify/`, `Dockerfile`, `compose.yaml` | What the [hosts](./hosting.md) need |

The limits, such as the length of a code or the number of links in a minute, are in `lib/config.ts`.

## Why it works this way

A redirect is a 302, because a browser can remember a permanent redirect and follow it even after the link has ended.

Each code has 12 random characters out of 55 letters and digits. That makes about 7.7 × 10²⁰ possible codes, so nobody finds a link by trying. `0`, `O`, `o`, `1`, `I`, `i` and `l` are left out because they are easy to mix up.

There are two kinds of keys. The main key can manage all keys, and every other key can only make links and end its own, so a key that you give away can't end yours. In the database, a main key is a key with the note `API_KEY`. `scripts/prepare.ts` saves the one from the settings of the host and ends the main keys before it. It changes nothing if that one is the main key already, or was replaced or revoked. So an old value there can't end a key that you made in the extension.

When the extension sets up a server, nobody has to copy a key. The extension makes the key and a name for the project, such as `links-k3v9x2`. The page at Vercel gets only the name and the check code of the key. That is `sha256:` and the SHA-256 hash, which is all that the database keeps anyway. Then the extension asks `https://links-k3v9x2.vercel.app` every few seconds if the server is ready. Until then the name is free, and a stranger who sees it in the network could take it. So the extension doesn't send the key first. It sends a random number, and only a server with the check code can [give the right answer](./api.md#prove-a-key). GitHub takes each name only once, so every new try at Vercel gets a new name. The key stays the same, and the extension asks the address of each try. `API_KEY_PEPPER` goes into the hash of a key, but never into a check code, so the server looks for both hashes, with the pepper and without it.

The rate limit has no table of its own. The query that looks up the key also counts its links of the last minute, and the query that saves the new link counts them again. All three queries read the whole `links` table. Above about 50,000 links, add an index on `created_at`, which helps the first two.

A process opens at most five connections to the database. It closes them after five seconds without a query, so the database can fall asleep. Some hosts freeze a process between two requests, and its connections can die in that time. So the app opens new ones when the last request was more than five seconds ago. If the database doesn't answer within five seconds, the visitor gets an error.

Vercel's network keeps a redirect for up to a day and answers the next clicks itself, without starting the app or asking the database. `lib/cdn.ts` sets the headers for that. Other hosts ignore them, so there every click asks the database once.

Vercel's free plan allows [10 GB a month](https://vercel.com/docs/manage-cdn-usage) between its network and the app, and uploads count. At 100 Mbit/s, a stranger without a key could use that up in 13 minutes. So `vercel.json` refuses a body of more than 20,000 bytes before it reaches the app, and an upload that doesn't say its size.

## Database

The full schema is in `lib/migrations.ts`.

| Table | Columns |
| --- | --- |
| `links` | `id`, `seq_id`, `code`, `url`, `created_at`, `expires_at`, `revoked_at`, `created_by_key_id` |
| `api_keys` | `key_id`, `key_hash`, `note`, `created_at`, `revoked_at` |
| `schema_migrations` | `version`, `name`, `applied_at` |

`seq_id` is the short number that the admin commands show. `expires_at` is `NULL` for a link without an end.

A link that has ended or was revoked stops working, but its row stays, so the page can still say when it ended. After 30 days the app deletes the address in that row, as soon as somebody makes the next link. To delete whole rows, run this in the SQL editor of your database service:

```sql
DELETE FROM links WHERE expires_at < NOW() OR revoked_at IS NOT NULL;
```

After that, these links answer with 404 instead of 410.

## Change the code

First [start the site from the source code](../README.md#from-the-source-code), with a database that you only use for this. From then on, use this command. It starts the site again after each change of the code, and it leaves the tables and the keys alone. After a change in `public/`, start it again by hand.

```bash
npm run dev
```

Before you commit, run the checks. They need no database and no settings. GitHub runs them too, on Node.js 24 and 26.

```bash
npm run lint
npm test
npm run typecheck
```

While you write, `npm run test:watch` repeats the tests after each change.

To change the tables, add a new entry at the end of `lib/migrations.ts` and run `npm run db:migrate`. Don't change an entry that is already there, because a database that has applied it skips it.

To change the pages, edit the function `copy()` in `app/home.ts` and `app/privacy.ts`. The function `original()` beside it makes the pages of go.a04.dev, which your copy never shows.

If you change a file in `public/fonts` or `public/demo`, give it a new name, because browsers keep these files for a year.

To change the security headers, edit `lib/headers.ts` and the same list in `vercel.json`. Vercel sends the files in `public/` without asking the app, so it needs its own list. A test compares the two.

To change the extension, edit `extension/chrome`. [Its guide](../extension/README.md#change-the-code) explains the rest.
