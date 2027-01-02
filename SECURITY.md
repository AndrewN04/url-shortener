# Security

## Report a problem

Please don't open a public issue for a security problem. Open the tab **Security and quality** of this repository and click [**Report a vulnerability**](https://github.com/AndrewN04/url-shortener/security/advisories/new). Only I can read what you write there. You need a GitHub account for it.

Fixes go into the newest version on `main`. If you run a copy, [GitHub can tell you about them](./docs/hosting.md#hear-about-security-problems).

## What the app protects

One person makes the links, and anyone can open them. The main risk is that somebody else makes links on your domain and points them at something harmful.

- The database keeps only a SHA-256 hash of each API key. A key is 256 random bits, so nobody can find it from the hash. With `API_KEY_PEPPER` in the settings, the hash also depends on that secret, unless the key came as a check code.
- In place of your main key, your host can have the check code that the extension shows. It is the same hash with `sha256:` in front, and nobody can make links with it. Use only a check code that your own extension shows, because whoever made it has the key.
- While the extension waits for your new server, a stranger could take the address of that server. So the extension sends the key only after the server has [proved](./docs/api.md#prove-a-key) that it has the check code.
- The codes of the links are [random](./docs/architecture.md#why-it-works-this-way), so nobody finds your links by counting through them.
- One key can make only [10 links in a minute](./docs/api.md#rate-limit).
- Only the main key can make and end keys, and end every link. Every other key can only make links and end its own, so give one of those to a script or to another device.
- A server takes at most 100 keys and 100 main keys that work, so a thief can't make more and more of them.
- The connection to the database is encrypted, and the app checks the certificate, except [inside a private network](./docs/databases.md#certificates) or when `DATABASE_URL` turns that off.
- The pages set no cookies and run no script from another site. `lib/headers.ts` lists the security headers.

## What it doesn't protect

- Anyone who has a short link can open it. There are no passwords for links.
- The app doesn't check where a link leads, and a link can also lead into a private network. The server never opens the address itself.
- Addresses are saved as plain text. Don't shorten one that contains a password or a token.
- Somebody who steals the main key can also make keys, end yours and end every link that they know. [A new key at your host](./docs/hosting.md#if-you-lost-the-main-key) ends every main key before it. Their other keys stay, so revoke each one that you don't know.
- Somebody who gets into your account at the host can put a key of their own into `API_KEY`, and that ends yours.
- Somebody who has your check code can pretend to be your new server while the setup waits for it. So don't show the setup to others before it says "Ready."
- The app keeps no list of visitors, but the log of your host may have one.
- A stranger can [use up a free plan](./docs/hosting.md#stay-within-the-free-plan) with very many requests.

## If something leaks

### An API key

1. End it in the settings of the extension. Click **Replace** next to the main key, or **Revoke** next to any other key. If you don't know which key it is, run [`npm run admin:revoke-key`](./README.md#managing-keys-and-links) with the key itself. If your main key doesn't work any more, [give your host a new one](./docs/hosting.md#if-you-lost-the-main-key).
2. If it was the main key, look through the list of keys there. Revoke each one that you don't know, because whoever had the main key could make more, and more main keys too. If there are too many, first [give your host a new main key](./docs/hosting.md#if-you-lost-the-main-key), because that ends every main key before it. Then end all other keys in the SQL editor of your database service. That ends your own other keys too, so make new ones afterwards:

   ```sql
   UPDATE api_keys SET revoked_at = NOW()
   WHERE revoked_at IS NULL AND note IS DISTINCT FROM 'API_KEY';
   ```

3. Look for links that you didn't make, because the links of a revoked key keep working. This shows how many links each key made. Run it in the SQL editor of your database service:

   ```sql
   SELECT key_id, note, api_keys.revoked_at, COUNT(links.id) AS links, MAX(links.created_at) AS last_link
   FROM api_keys LEFT JOIN links ON created_by_key_id = key_id
   GROUP BY key_id ORDER BY last_link DESC NULLS LAST;
   ```

4. Look at all links of the stolen key. If it was the main key, do the same for each key that you don't know:

   ```sql
   SELECT code, url, created_at FROM links
   WHERE created_by_key_id = 'the key_id from the list' ORDER BY created_at DESC;
   ```

5. [Stop](./docs/hosting.md#stop-a-link) each bad link. If there are too many, end all links of that key, also your own good ones:

   ```sql
   UPDATE links SET revoked_at = NOW()
   WHERE revoked_at IS NULL AND created_by_key_id = 'the key_id from the list';
   ```

   On Vercel, deploy again after that. Otherwise its network can still send people to the old addresses for up to a day.

### The address of the database

Whoever has `DATABASE_URL` can read every link, change where it leads, and add a key or a login of their own.

1. Change the password at your database service. Your links stop until you have done step 2.
2. Put the new connection string into `DATABASE_URL` everywhere you use it, and deploy again.
3. A new password ends only this one login. In the SQL editor of the service, list all logins:

   ```sql
   SELECT rolname FROM pg_roles WHERE rolcanlogin;
   ```

   Your own is the user name in `DATABASE_URL`, or `postgres` at Supabase. Some belong to the service, such as `neon_service` at Neon.

4. End each login that you don't know. If Postgres refuses that, ask the service whether the login belongs to it.

   ```sql
   ALTER ROLE "the name from the list" NOLOGIN;
   ```

5. Restart the database, because a connection that is already open stays open. At Neon, open **Postgres database → Computes** and choose **Restart compute** from the menu.
6. Look for triggers, because they can change each new link. The app has none, so this list should be empty:

   ```sql
   SELECT tgrelid::regclass AS table_name, tgname FROM pg_trigger
   WHERE NOT tgisinternal AND tgrelid IN ('links'::regclass, 'api_keys'::regclass);
   ```

   Delete each one, with its two names from the list:

   ```sql
   DROP TRIGGER "tgname" ON table_name;
   ```

   Somebody who knows Postgres well can hide more. To be sure, make a new database and copy only the rows of your tables.

7. Look through all your links. A link that somebody changed keeps its old date.

   ```sql
   SELECT code, url, created_at FROM links ORDER BY created_at DESC;
   ```

8. [Give your host a new main key](./docs/hosting.md#if-you-lost-the-main-key), and then end all other keys with the first command [above](#an-api-key). Somebody can have put their own key in the place of one that you know, and no list shows that.
