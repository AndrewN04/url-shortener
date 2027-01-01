# Run your own copy

Only I can make links on [go.a04.dev](https://go.a04.dev). To make links on your own domain, put a copy of this code on a host that you choose.

So far only Vercel is proven, because my own site runs there. I tested Netlify and the commands for your own server on my PC, without a Netlify account and without Docker, and nobody has used the two deploy buttons yet. If a step is wrong, please [open an issue](https://github.com/AndrewN04/url-shortener/issues).

## Where can I run it?

| | [Vercel](#vercel) | [Netlify](#netlify) | [Your own server](#your-own-server) |
| --- | --- | --- | --- |
| Choose it when | The links are for you alone | The links are for a business | You want everything on one machine of yours |
| Price | Free | Free | About $6 a month for the server |
| You sign up with | GitHub and Vercel | GitHub, Neon and Netlify | A company that rents out servers |
| You need a terminal | For updates only | For updates only | Yes |
| The database | Comes with it | You make it at Neon | Comes with it |
| Use for a business | [Not on the free plan](https://vercel.com/legal/terms) | [Allowed](https://www.netlify.com/blog/introducing-netlify-free-plan/) | Allowed |
| When the free amount is used up | Your links stop. You get no bill. | Your links stop. You get no bill. | Doesn't apply |

Any [other host](#any-other-host) works too if it runs Node.js 24 or Docker.

The free database at Neon can be awake for 400 hours a month at its smallest size, and it falls asleep 5 minutes after the last click. That is enough for about 4,800 clicks that come one at a time, and for many more that come together. I checked the prices and plans on January 1, 2027.

## Vercel

You need a GitHub account.

1. Open [go.a04.dev/#own](https://go.a04.dev/#own), click **Make a key** and save the key in your password manager. It's your main key: whoever has it can make links on your copy and manage all its keys.
2. Click **Deploy to Vercel** on the same page and sign in with GitHub.
3. Answer Vercel's questions. For the database, take Neon's free plan and the region Washington, D.C., because Vercel runs your copy there. Paste the key as `API_KEY`.
4. Wait until the deploy is done. Vercel puts a copy of the code into your GitHub account, creates the tables in the database and starts the site.
5. In the new project, open **Settings → Domains**, click **Add Existing** and enter your domain, for example `go.example.com`. Vercel shows a DNS record. Add it where you bought the domain.
6. [Make your first link](#make-your-first-link).

Without a domain, use the address ending in `.vercel.app` that Vercel gives you.

Vercel may use your project to train AI models until you choose **Opt-Out** under **Team Settings → Data Preferences**.

## Netlify

You need a GitHub account.

1. Open [go.a04.dev/#own](https://go.a04.dev/#own), click **Make a key** and save the key in your password manager. It's your main key: whoever has it can make links on your copy and manage all its keys.
2. Sign up at [neon.com](https://neon.com) and create a project in the region US East (Ohio), because Netlify runs your copy there. Click **Connect** and copy the connection string. It starts with `postgresql://`.
3. Click this button and connect your GitHub account. Paste the connection string as `DATABASE_URL` and the key as `API_KEY`.

   [![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/AndrewN04/url-shortener)

4. After the first deploy, click **Make public** in the project. Netlify keeps a new project private, so until then your links open only for you.
5. In **Domain management**, click **Add domain**, then **Add a domain you already own**, and enter your domain, for example `go.example.com`. Netlify shows a DNS record. Add it where you bought the domain.
6. [Make your first link](#make-your-first-link).

Without a domain, use the address ending in `.netlify.app` that Netlify gives you.

The free plan has 300 credits a month. That is [enough](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/) for 20 deploys, or 1.5 million requests, or 15 GB of traffic. When the credits are used up, every site of your account stops until the next month. Each change that you push to GitHub starts a deploy.

## Your own server

You need a domain and a Linux server with 1 GB of memory.

1. Where you bought the domain, add an `A` record for `go.example.com` with the IP address of the server. Use your own domain here and in step 4.
2. Install [Docker](https://docs.docker.com/engine/install/) on the server. If the server has a firewall, open ports 80 and 443.
3. Get the code:

   ```bash
   git clone https://github.com/AndrewN04/url-shortener.git
   cd url-shortener
   ```

4. Write the settings into the file `.env`, with your own domain in the second line. The server makes the password and the key.

   ```bash
   cat > .env <<EOF
   DOMAIN=go.example.com
   COMPOSE_PROFILES=https
   POSTGRES_PASSWORD=$(openssl rand -hex 32)
   API_KEY=sk_$(openssl rand -hex 32)
   EOF
   ```

   Never change `POSTGRES_PASSWORD` after the first start, because the database keeps the one it started with.

5. Start it. Docker downloads about 200 MB first.

   ```bash
   docker compose up --detach
   ```

   If Docker answers `permission denied`, put `sudo` in front of this command and every other `docker` command on this page.

6. Show your key and save it in your password manager. It's your main key: whoever has it can make links on your copy and manage all its keys.

   ```bash
   grep API_KEY .env
   ```

7. [Make your first link](#make-your-first-link).

Caddy, the web server in this setup, gets the certificate for https and renews it.

### Update your server

```bash
git pull
docker compose pull --ignore-buildable
docker compose up --detach --build
```

Your links stop for a few seconds while the new version starts. Old versions stay on the disk until you delete them with `docker image prune` and `docker builder prune`.

### Back up and restore your server

This writes the whole database into the file `links.backup`. Copy the file to another computer.

```bash
docker compose exec -T db pg_dump -U postgres --format=custom > links.backup
```

To restore it, run these two commands. They replace everything that is in the database now. On a new server, do steps 1 to 5 first.

```bash
docker compose exec -T db pg_restore -U postgres -d postgres --clean --if-exists --single-transaction < links.backup
docker compose restart app
```

After that, the keys from the time of the backup work again, even if you have revoked some of them since. If the key in `.env` is not one of them, it becomes the main key.

### Use a web server that you already have

If nginx or another web server already uses ports 80 and 443, leave out the lines `DOMAIN` and `COMPOSE_PROFILES` in step 4. The app then answers on `http://localhost:3000`, and only on the server itself. Your web server has to tell the app your domain and whether the visitor used https. For nginx, with your own domain in the third line:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host go.example.com;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## Any other host

| Setting | What to enter |
| --- | --- |
| Install or build | `npm ci` |
| Start | `npm start` |
| Or, with Docker | The `Dockerfile`, without other settings |
| Port | 3000, unless the host sets the variable `PORT` |
| Health check | `/` |
| `DATABASE_URL` | The address of a [Postgres database](./databases.md) |
| `API_KEY` | The key from [go.a04.dev/#own](https://go.a04.dev/#own) |

Each start first creates the tables or brings them up to date, so the database needs no extra step. The app itself speaks only http. Most hosts put https in front of it for you.

Don't use `/health` as the health check, or for a service that watches your site. It asks the database every time, so a database that sleeps when nobody uses it would stay awake and use up its free hours.

Some free plans put the app to sleep when nobody uses it. The next click on a link then waits until the app has started, which takes [about a minute on Render](https://render.com/docs/free).

Railway and DigitalOcean App Platform find the `Dockerfile` by themselves. In Coolify and Dokploy, choose it as the build method and enter port 3000. This is what their documentation says. I haven't tried these four.

## Make your first link

1. Open your address with `/health` at the end, for example `https://go.example.com/health`. `{"status":"healthy"}` means that the site runs and reaches its database. If you see something else, look at [When something's wrong](#when-somethings-wrong).
2. [Install the extension](../extension/README.md#install).
3. Open its settings. Enter the address of your copy as **Server**, for example `https://go.example.com`, and your key as **API key**. Click **Save**.
4. Right-click any page, choose **Shorten this page** and click **Shorten link**. The short link appears, and it's already copied.

A link can also lead into your home or company network, for example to `http://192.168.1.10:8123`. It opens only for people in that network.

## Look after your copy

### Stop a link

You need the code of the link, which is its last 12 characters. These examples use `hT7mK2pQx9Rb`.

On your own server, run:

```bash
docker compose exec app node scripts/revoke-link.ts --code hT7mK2pQx9Rb
```

The other [admin commands](../README.md#managing-keys-and-links) work the same way. For example, `npm run admin:list-links` becomes `docker compose exec app node scripts/list-links.ts`.

On Vercel or Netlify, open the **SQL Editor** in the Neon console and run this. On Vercel, you get there with **Storage → your database → Open in Neon**.

```sql
UPDATE links SET revoked_at = NOW() WHERE code = 'hT7mK2pQx9Rb';
```

Vercel's network can still send people to the old address for up to a day. To end that now, open **CDN → Caches** in the project and click **Purge** under **Purge cache**. Choose **Delete** and **Cache Tag**, enter the same 12 characters and click **Purge**. The other choice, **Invalidate**, would send one more visitor to the old address.

### Change the key

Open the settings of the extension and click **Replace** next to the main key. You get a new one, the old one stops working right away, and your links stay. Save the new key in your password manager and on every device that used the old one. Devices with the same browser account and sync on get it by themselves.

The app can't show you a key again, because it keeps only a hash of it. If the extension still has the key, click **Show** in its settings to see it.

`API_KEY` at your host still has the old key after that. You can leave it there: it does nothing any more, and the next deploy doesn't bring it back.

#### If you lost the main key

Do this also when somebody else has replaced it. You give your host a new main key, and that ends every main key before it.

1. Make a new key at [go.a04.dev/#own](https://go.a04.dev/#own).
2. Put it into `API_KEY` in the settings of your host, in place of the old one:
   - On Vercel, open [Environment Variables](https://vercel.com/d?to=%2F%5Bteam%5D%2F%5Bproject%5D%2Fsettings%2Fenvironment-variables) in the settings of your project. Click the three dots beside `API_KEY`, then **Edit**. Paste the key and click **Save**.
   - On Netlify, open **Project configuration → Environment variables**.
   - On your own server, edit the file `.env`.
3. Deploy again:
   - On Vercel, open [Deployments](https://vercel.com/d?to=%2F%5Bteam%5D%2F%5Bproject%5D%2Fdeployments). Click the three dots beside the newest production deployment, then **Redeploy**.
   - On Netlify, open **Deploys** and click **Trigger deploy**.
   - On your own server, run `docker compose up --detach`.
4. Save the new key in the settings of the extension. If somebody else had the old one, look through the list of keys there and revoke each one that you don't know.

Your links and all your other keys stay. Use a new key each time, because one that was replaced never works again. If you only delete `API_KEY`, the main key keeps working.

### Use more than one key

You can use one key on all your devices. If each device or person has a key of its own, you can end one of them while the others keep working. These keys can only make links. Each has its own limit of 10 links in a minute.

1. In the settings of the extension, enter a name, for example `my laptop`, and click **Make a key**.
2. Click **Copy server and key**. You can't see the key again later.
3. On the other computer, open the settings of the extension, paste into any field and click **Save**. One paste fills both fields.

For a script, click **Copy key** in step 2. To end a key, click **Revoke** next to its name. Its links stay.

You can do the same without the extension, with the [API](./api.md#manage-keys) or the [admin commands](../README.md#managing-keys-and-links).

### Stay within the free plan

Every request counts, also one for a link that doesn't exist. A stranger who opens very many addresses can use up your free plan, and then all your links stop.

Vercel's firewall has one free rule for this. With these settings, it refuses everybody who sends more than 100 requests in 10 minutes, until the 10 minutes are over. It stops one computer, but an attack from many at once still gets through. People in one office or school often share an IP address, so together they have these 100 requests. [Refused requests don't count](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing).

Run the commands in an empty folder. On Windows, use Git Bash, because PowerShell 5.1 and `cmd` lose some quotation marks in the second command. The first command asks which project you mean, and the last one asks before it changes anything.

```bash
npx vercel link
npx vercel firewall rules add "Limit each visitor" --condition '{"type":"path","op":"pre","value":"/"}' --action rate_limit --rate-limit-window 600 --rate-limit-requests 100 --rate-limit-action deny --yes
npx vercel firewall publish
```

You can make the same rule without a terminal, under **Firewall → Configure → New Rule** in the project. I haven't tried either way yet.

At Neon, open **Computes**, click **Edit** and set the largest size to 0.25 CU. A new project can grow to 2 CU when it's busy, and then it uses up the free hours 8 times as fast.

### Say who you are

The home page and the privacy page of your copy don't say who runs it. If other people open your links, add your name and a way to reach you, because some countries require that. The texts of both pages are in the function `copy()` of `app/home.ts` and `app/privacy.ts`.

On Vercel or Netlify, edit the two files in your copy on GitHub, and your host puts them online. An update replaces both files, so keep your texts and put them in again afterwards. On your own server, edit them in the folder `url-shortener` and run `docker compose up --detach --build`. Before the next update, run `git stash`, and after `git pull`, run `git stash pop`, so that your texts stay.

### If other people make links on your copy

Then you run a service for others, and you have more to do:

1. Put your name and an email address on the privacy page. On the home page, change the sentences that say that only the owner makes links.
2. Name your host and your database company there, and say how long the host keeps its log.
3. Give people a way to report a bad link, and [stop the link](#stop-a-link) when a report is right.
4. If you or your users are in the European Union or the United Kingdom, check the rules there. The GDPR wants a legal basis, a notice and a contract with each company that handles the data. Netlify and Neon have that contract in their terms, Vercel only on its paid plans. The Digital Services Act wants a contact point, terms of use and a form for reports. If you live outside the European Union, both laws can want a representative there. The United Kingdom also has the Online Safety Act.
5. If you are in the United States, name an agent for copyright notices. [Registering one](https://www.copyright.gov/dmca-directory/) costs $6 and lasts three years. Without an agent, you can be liable for links that other people make.
6. Check that the plan of your host allows it. Vercel's free plan is only for personal, non-commercial use.

### Hear about security problems

Nothing updates your copy by itself. Every security fix gets a release, and GitHub can send you a message about it. Open [this repository](https://github.com/AndrewN04/url-shortener) on GitHub, click **Watch → Custom**, choose **Releases** and **Security alerts** and click **Apply**. When a message comes, update your copy as described [for your own server](#update-your-server) or for [Vercel and Netlify](#update-on-vercel-or-netlify).

### Update on Vercel or Netlify

The button made a copy that GitHub doesn't connect with this repository, so you need [Git](https://git-scm.com) and a terminal. These commands replace every file of your copy with the newest version, also the files that you changed. Put the address of your copy into the first line and its name into the second.

```bash
git clone https://github.com/your-name/short-links.git
cd short-links
git fetch https://github.com/AndrewN04/url-shortener.git main
git reset --hard FETCH_HEAD
git push --force
```

Your host then starts the new version and updates the database. Your links stay, but the app deletes the address of each one 30 days after its end.

To keep your own changes, or to update without a terminal, don't start with the button. [Fork this repository](https://github.com/AndrewN04/url-shortener/fork), make a database at Neon and import the fork at [Vercel](https://vercel.com/new) or [Netlify](https://app.netlify.com/start) with `DATABASE_URL` and `API_KEY`. To update, open your fork on GitHub and click **Sync fork → Update branch**.

Both hosts also make a preview of each branch that you push. A preview normally uses the same database as your site, so the links that you make there are real. It leaves the tables and the key alone.

### Back up on Vercel or Netlify

In the Neon console, open **Backup & restore** and click **Create snapshot**. The free plan keeps one snapshot. It also lets you go back to any moment of the last 6 hours. To keep a file on your own computer, use [pg_dump](https://neon.com/docs/manage/backup-pg-dump).

### Move to another host

Everything is in the database. Give the new host the same `DATABASE_URL` and `API_KEY`, then point the DNS record of your domain at it.

### Remove everything

Delete the DNS record of your domain first. If it stays, somebody else could put their own site on your domain.

- On Vercel, delete the database under **Storage → your database → Settings**, then the project under **Settings → General**.
- On Netlify, delete the project under **Project configuration → Danger zone**. Delete the database in the Neon console, under **Settings → General**.
- On GitHub, delete the copy that the button made, at the bottom of its **Settings** page.
- On your own server, run `docker compose down --volumes --rmi all`. This deletes the app and every link. Then delete the folder `url-shortener`.

## When something's wrong

| What you see | What to do |
| --- | --- |
| `{"status":"unhealthy"}`, or "Not right now." on every link | The site doesn't reach its database. The log of the host says why, and [this table](./databases.md#when-it-doesnt-connect) says what to do. Correct `DATABASE_URL` in the settings and deploy again. |
| The deploy stops | The log of the host says why. If it names `API_KEY`, correct the key in the settings. If it's about the database, look at [this table](./databases.md#when-it-doesnt-connect). Then deploy again. |
| `Write it into the file .env` | Do step 4 for [your own server](#your-own-server) again |
| `Invalid API key` | Your copy doesn't know this key. Check the server address and the key in the settings of the extension. If you changed `API_KEY` at the host, deploy again. |
| `API key has been revoked` | This key was replaced or revoked. Save the new one in the extension. If you don't have it, [give your host a new one](#if-you-lost-the-main-key). |
| `Only the main key can manage keys` | This key can only make links. To manage keys, save the main key in the extension. |
| Netlify asks visitors to log in | Click **Make public** in the project |
| Your domain shows a 404 page of Vercel | The domain belongs to another project at Vercel. Remove it there and add it to this one. |
| The browser warns about the certificate | The DNS record is wrong, or so new that it needs a few more minutes. On your own server, port 80 or 443 can be closed, and `docker compose logs https` shows the reason. |
| A short link starts with the wrong address | Your own web server doesn't send `Host` and `X-Forwarded-Proto`. See [above](#use-a-web-server-that-you-already-have). |
