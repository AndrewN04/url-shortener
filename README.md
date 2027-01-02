# URL shortener

A small URL shortener that you run on your own domain. You make links with a browser extension or an API, anyone can open them, and they stop working after the time you choose. Mine runs at [go.a04.dev](https://go.a04.dev). Only I can make links there, but you can [get your own copy](#get-your-own-copy).

![Shortening a link with the browser extension](./docs/images/demo.webp)

- A link lasts 7 days by default. You can choose any time from one minute up, or no end at all.
- Nobody can make links on your domain without a key from you.
- There are no user accounts, cookies or analytics.
- The server is about 1,400 lines of TypeScript with one dependency. It runs on Node.js with any Postgres database.

It has no custom short codes, click counts or web dashboard. If you need those, try [Shlink](https://github.com/getshlink/shlink) or [Kutt](https://github.com/thedevs-network/kutt).

## Get your own copy

### On Vercel, without a terminal

You need a free GitHub account. You can begin with the button or with the browser extension.

[![Deploy with Vercel](https://vercel.com/button)](https://go.a04.dev/#own)

The button leads to a page that makes your API key and then sends you on to Vercel. [All steps with the button](./docs/hosting.md#from-goa04dev)

In version 2.1 or newer of the [extension](./extension/README.md#install), click **Create my server**. The extension makes your API key and opens Vercel, and there is no key to copy. [All steps with the extension](./docs/hosting.md#from-the-extension)

Either way, Vercel copies the code to your GitHub account, creates a database and starts the site. For personal, non-commercial use it's free.

### On your own server, with Docker

You need a domain and a Linux server with 1 GB of memory. Docker Compose starts the site, its database and a web server that takes care of https. [All steps for your own server](./docs/hosting.md#your-own-server)

### From the source code

Choose this way if you want to change the code. You need [Git](https://git-scm.com), [Node.js](https://nodejs.org) 24.12 or newer, and an empty Postgres database. [Neon](https://neon.com) has free ones, and [Which database can I use?](./docs/databases.md) lists others. On Windows, run the commands in Git Bash.

1. Get the code and make a file for your settings:

   ```bash
   git clone https://github.com/AndrewN04/url-shortener.git
   cd url-shortener
   npm ci
   cp .env.example .env.local
   ```

2. Make an API key. It's the password for making links.

   ```bash
   node -e "console.log('sk_' + require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Open `.env.local` in an editor. Paste the key after `API_KEY=`, and replace the example after `DATABASE_URL=` with the connection string of your database.

4. Start the site. The first start creates the tables in your database and saves a hash of your key there.

   ```bash
   npm start
   ```

   When you see `✓ The key in API_KEY works` and then `http://localhost:3000`, it's running.

5. Open a second terminal and make a link, with your own key in the second line:

   ```bash
   curl http://localhost:3000/api/v1/shorten \
     -H "Authorization: Bearer sk_your_key" \
     -H "Content-Type: application/json" \
     -d '{"url": "https://example.com"}'
   ```

   The answer contains the short link:

   ```json
   {"shortUrl":"http://localhost:3000/hT7mK2pQx9Rb","code":"hT7mK2pQx9Rb","expiresAt":"2027-01-08T12:00:00.000Z"}
   ```

   Open `shortUrl` in your browser, and you land on example.com.

To change something, go on with [How it works](./docs/architecture.md#change-the-code).

### Anywhere else

There are steps for [Netlify](./docs/hosting.md#netlify) and for [any other host](./docs/hosting.md#any-other-host) that runs Node.js 24.12 or newer, or Docker.

## Browser extension

The extension shortens the page you're on, or a link that you right-click, and copies the result. Get it for [Chrome and Edge](https://chromewebstore.google.com/detail/url-shortener-goa04dev/ojghfmbjkmgabjencgeoganicpiehpgh) or for [Firefox](https://addons.mozilla.org/firefox/addon/url-shortener-goa04dev/). Version 2.0 or newer makes the links on your own copy, and version 2.1 or newer can also set up that copy. In the settings you can make a key for each of your devices, and end it again. The [extension guide](./extension/README.md) shows how to install it.

## Configuration

Put these into `.env.local` on your own machine, or into the settings of your host. Docker Compose reads [a file of its own](./docs/hosting.md#your-own-server).

| Variable | Needed | What it does |
| --- | --- | --- |
| `DATABASE_URL` | Yes | The connection string of your Postgres database. [Which one to copy](./docs/databases.md#which-connection-string-to-copy) |
| `API_KEY` | For your main key | `sk_` and 64 characters from 0-9 and a-f. Or the check code of a new key, which your own extension shows: `sha256:` and 64 such characters. Don't make up a key yourself, because others could guess it. With one of them, `npm start` and each production deploy on Vercel or Netlify set up the tables and make this your main key. Later you can [change the key](./docs/hosting.md#change-the-key) in the extension. A new key here ends the main key before it. |
| `DATABASE_CA_CERT` | For some databases | The CA certificate of the database, [if its service signs its own](./docs/databases.md#certificates) |
| `API_KEY_PEPPER` | Only if your keys were made with one | A secret that goes into the hash of each key, unless the key came as a check code. A key works only with the pepper that it was made with, so if you change or remove it, put a new key into `API_KEY` too. A key that came as a check code works with any pepper. Don't enter the check code of a key that you already use, because that ends the key. |
| `PORT` | No | The port for `npm start` and `npm run dev`. The default is 3000. |
| `HOST` | No | The address that the server listens on. The default is every address of the machine. |

## Managing keys and links

The easiest way to manage keys is [the extension](./extension/README.md#manage-your-keys). It can also [end a link](./extension/README.md#end-a-link) that you made in the same browser. These commands do it in a terminal, and they also list links. They use the database in `.env.local`, so check which one that is before you run them. A key or a link that you revoke stays revoked.

| Command | What it does |
| --- | --- |
| `npm run admin:create-key -- "my laptop"` | Makes a key that can make links, and shows it once. The text is its name. |
| `npm run admin:create-key -- --main` | Makes a main key, which can also manage all keys |
| `npm run admin:list-keys` | Lists the keys that work, with their IDs |
| `npm run admin:revoke-key -- <id>` | Revokes a key. If you don't know the ID, use the key itself. Its links keep working. |
| `npm run admin:list-links` | Lists the 50 newest links that work |
| `npm run admin:revoke-link -- --code <code>` | Revokes the link with this code, the last 12 characters of the short link |
| `npm run admin:revoke-link -- --id 1,2,3` | Revokes several links, by the numbers from `list-links` |
| `npm run db:migrate` | Creates the tables or brings them up to date, without a key |

With Docker, [the commands look different](./docs/hosting.md#stop-a-link).

## Documentation

- [Run your own copy](./docs/hosting.md): hosts, your domain, updates, backups
- [Which database can I use?](./docs/databases.md)
- [API reference](./docs/api.md)
- [How it works](./docs/architecture.md), and how to change it
- [Browser extension](./extension/README.md)
- [Security](./SECURITY.md): how to report a problem, and what the app protects

## License

The code is under the [MIT license](LICENSE). Two parts have a license of their own:

- The fonts in `public/fonts` and `extension/*/fonts` are under the SIL Open Font License 1.1. The text stands beside each font.
- `extension/*/qrcode.min.js` is [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, under the MIT license. The text stands beside it.

QR Code is a registered trademark of DENSO WAVE INCORPORATED. Vercel is a trademark of Vercel, Inc.
