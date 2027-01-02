# Run your own copy

Only I can make links on [go.a04.dev](https://go.a04.dev). To make links yourself, put a copy of this code on a host that you choose.

So far only Vercel is proven. My own site runs there, and on January 2, 2027 I made a second server with the setup of the extension, which worked. I tested Netlify and the commands for your own server on my PC, without a Netlify account and without Docker. Nobody has used the two deploy buttons yet. If a step is wrong, please [open an issue](https://github.com/AndrewN04/url-shortener/issues).

## Where can I run it?

| | [Vercel](#vercel) | [Netlify](#netlify) | [Your own server](#your-own-server) |
| --- | --- | --- | --- |
| Choose it when | The links are for you alone | The links are for a business | You want everything on one machine of yours |
| Price | Free | Free | About $6 a month for the server |
| You sign up with | GitHub and Vercel | GitHub, Neon and Netlify | A company that rents out servers |
| You need a terminal | No | No | Yes |
| The database | Comes with it | You make it at Neon | Comes with it |
| Use for a business | [Not on the free plan](https://vercel.com/legal/terms) | [Allowed](https://www.netlify.com/blog/introducing-netlify-free-plan/) | Allowed |
| When the free amount is used up | Your links stop. You get no bill. | Your links stop. You get no bill. | Doesn't apply |

Any [other host](#any-other-host) works too if it runs Node.js 24.12 or newer, or Docker.

The free database at Neon can be awake for 400 hours a month at its smallest size, and it falls asleep 5 minutes after the last click. That is enough for about 4,800 clicks that come one at a time, and for many more that come together. I checked the prices and plans on January 1, 2027.

## Vercel

You need a free GitHub account. Vercel can also ask for your phone number and for an authenticator app, which shows login codes on your phone. By January 20, 2027, [every account at Vercel needs one](https://vercel.com/changelog/two-factor-authentication-required-for-all-vercel-accounts-by-january-20-2027). The setup takes a few minutes, or longer if you still have to make the accounts.

You can begin in two ways. Both go on with [the same steps at Vercel](#at-vercel) and give you the same copy.

Vercel may use your project to train AI models until you choose **Opt-Out** under **Team Settings → Data Preferences**.

### From go.a04.dev

1. Open [go.a04.dev/#own](https://go.a04.dev/#own), click **Make a key** and save the key in your password manager. It's your main key: whoever has it can make links on your copy and manage all its keys.
2. Click **Deploy to Vercel** on the same page, and go on with [the steps at Vercel](#at-vercel).

### From the extension

Here you have no key to copy: the extension makes your main key and keeps it. If you ever lose it, you can [get a new one](#if-you-lost-the-main-key). You need version 2.1 or newer of the [extension](../extension/README.md#install).

1. After the install, the setup opens by itself. If it doesn't, click the icon of the extension and then **Start the setup**.
2. Click **Create my server**, and go on with [the steps at Vercel](#at-vercel).

### At Vercel

1. Click **Continue with GitHub**, then **Authorize**. If Vercel asks for a plan, choose **I'm working on personal projects**. That one is free.
2. Under **Git Scope**, choose your own name, not a company. If it isn't in the list, choose **Add GitHub Scope** there and click **Install** in the new window. Leave the repository name as it is, and click **Create**.
3. Click **Add** for the database, then **Accept and Create**. Choose the region Washington, D.C., because Vercel runs your copy there. Under **Installation Plan**, choose **Free**. Change nothing else, and click **Continue**, **Create** and **Done**.
4. If you began at go.a04.dev, paste your key as `API_KEY`. If you began in the extension, leave the check code that is there. Then click **Deploy**.
5. When Vercel says **Congratulations!**, your copy runs. Its code is in your GitHub account, and its tables are in the database. If you began in the extension, go back to its setup, and it connects by itself. Otherwise, [make your first link](#make-your-first-link).

If you have a domain, click **Continue to Project** and open **Settings → Domains**. Click **Add Existing** and enter the domain, for example `go.example.com`. Vercel shows a DNS record. Add it where you bought the domain, and wait until the domain opens your copy. If the extension is connected already, enter the domain then as **Server** in its settings, and click **Keep my key**. In version 2.0, [this works differently](../extension/README.md#connect-it-to-your-server).

Without a domain, use the address ending in `.vercel.app` that stands beside **Domains** in the project.

### If you get stuck at Vercel

To start again, click **Open Vercel again** in the setup of the extension. Or click **Deploy to Vercel** on go.a04.dev and enter another repository name, because your GitHub account takes each name only once.

| What you see | What to do |
| --- | --- |
| Vercel asks for an authenticator app | Install Google Authenticator or Microsoft Authenticator on your phone and scan the code that Vercel shows. [Save the recovery codes](https://vercel.com/docs/two-factor-authentication#recovery-codes) too. |
| Vercel doesn't accept your phone number, or no code comes | Only Vercel can help with that: [vercel.com/accountrecovery](https://vercel.com/accountrecovery). Or choose [another host](#where-can-i-run-it). |
| You chose the paid plan, Pro | It begins with [a free trial](https://vercel.com/docs/plans/pro-plan/trials). As long as you don't add a card, it costs nothing and turns into the free plan after 14 days. |
| A page **New Project** with nothing filled in | Start again |
| No window opens after **Add GitHub Scope** | Allow pop-ups for vercel.com and click it again |
| "An unexpected error occurred" after **Create** | Wait a few minutes, then start again |
| You closed the window of the database with the X | Click **Add** again, and finish with **Done** |
| The address of your copy asks for a login at Vercel | In the project, open **Settings → Deployment Protection** and choose **Standard Protection** |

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

The free plan has 300 credits a month. That is [enough](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/) for 20 deploys, or 15 GB of traffic, or roughly 300,000 clicks. When the credits are used up, every site of your account stops until the next month. Each change that you push to GitHub starts a deploy.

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

After that, the keys from the time of the backup work again, even if you have revoked some of them since. Links that you stopped since then work again too, so stop them again. If the key in `.env` is not one of them, it becomes the main key.

### Use a web server that you already have

If nginx or another web server already uses ports 80 and 443, leave out the lines `DOMAIN` and `COMPOSE_PROFILES` in step 4. The app then answers on `http://localhost:3000`, and only on the server itself. Your web server has to tell the app your domain and whether the visitor used https. For nginx, with your own domain in the third line, and not `$host`:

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
| `API_KEY` | The key from [go.a04.dev/#own](https://go.a04.dev/#own). Don't make one up, because others could guess it |

Each start first creates the tables or brings them up to date, so the database needs no extra step. The app itself speaks only http. Most hosts put https in front of it for you.

Don't use `/health` as the health check, or for a service that watches your site. It asks the database every time, so a database that sleeps when nobody uses it would stay awake and use up its free hours.

Some free plans put the app to sleep when nobody uses it. The next click on a link then waits until the app has started, which takes [about a minute on Render](https://render.com/docs/free).

Railway and DigitalOcean App Platform find the `Dockerfile` by themselves. In Coolify and Dokploy, choose it as the build method and enter port 3000. This is what their documentation says. I haven't tried these four.

## Make your first link

1. Open your address with `/health` at the end, for example `https://go.example.com/health`. `{"status":"healthy"}` means that the site runs and reaches its database. If you see something else, look at [When something's wrong](#when-somethings-wrong).
2. [Install the extension](../extension/README.md#install).
3. Open its settings. If you see **I have a server already**, click it. Enter the address of your copy as **Server**, for example `https://go.example.com`, and your key as **API key**. Click **Save**.
4. Right-click any page, choose **Shorten this page** and click **Shorten link**. The short link appears, and it's already copied.

A link can also lead into your home or company network, for example to `http://192.168.1.10:8123`. It opens only for people in that network.

## Look after your copy

### Stop a link

Click the icon of the extension and open **History**. Click **End** beside the time, then **End link**. The link stops right away, and you can't bring it back. For this, the extension and your copy have to be version 2.2 or newer. If your copy is older, update it first, [on Vercel or Netlify](#update-on-vercel-or-netlify) or [on your own server](#update-your-server).

The extension lists only the last 50 links that you made in that browser. For any other link, you need its code, which is the last 12 characters. These examples use `hT7mK2pQx9Rb`.

On your own server, run:

```bash
docker compose exec app node scripts/revoke-link.ts --code hT7mK2pQx9Rb
```

The other [admin commands](../README.md#managing-keys-and-links) work the same way. For example, `npm run admin:list-links` becomes `docker compose exec app node scripts/list-links.ts`.

On Vercel or Netlify, open the **SQL Editor** in the Neon console and run this. On Vercel, you get there with **Storage → your database → Open in Neon**.

```sql
UPDATE links SET revoked_at = NOW() WHERE code = 'hT7mK2pQx9Rb';
```

After this command, Vercel's network can still send people to the old address for up to a day. To end that now, open **CDN → Caches** in the project and click **Purge** under **Purge cache**. Choose **Delete** and **Cache Tag**, enter the same 12 characters and click **Purge**. The other choice, **Invalidate**, would send one more visitor to the old address.

When you end a link in the extension, your server clears the network by itself. I tried that on go.a04.dev on January 2, 2027, and it works.

### Change the key

Open the settings of the extension and click **Replace** next to the main key. You get a new one, the old one stops working right away, and your links stay. Save the new key in your password manager and on every device that used the old one. Devices with the same browser account and sync on get it by themselves.

The app can't show you a key again, because it keeps only a hash of it. If the extension still has the key, click **Show** in its settings to see it.

`API_KEY` at your host still has the old key or its check code after that. You can leave it there: it does nothing any more, and the next deploy doesn't bring the old key back.

#### If you lost the main key

Do this also when somebody else has replaced it. You give your host a new main key, and that ends every main key before it.

1. Open the settings of the extension. If an old key is saved there, click **Clear key**. If you see **I have a server already**, click it and enter the address of your copy as **Server**. Then click **I have no key** and **Copy check code**.

   The extension has made a new key. The check code tells your host which key that is, and nobody can find the key from it. Use only a check code that your own extension shows, because whoever made it has the key. For this, the extension has to be version 2.1 or newer. If it is older, make a new key at [go.a04.dev/#own](https://go.a04.dev/#own) instead.

   If you made or last updated your copy before January 2, 2027, update it first, [on Vercel or Netlify](#update-on-vercel-or-netlify) or [on your own server](#update-your-server). An older copy doesn't know check codes. On your own server, it doesn't start with one, and your links stop until you update it.
2. Put the check code, or the key from go.a04.dev, into `API_KEY` in the settings of your host, in place of the old value. If there is no `API_KEY` yet, add a new variable with this name:
   - On Vercel, open [Environment Variables](https://vercel.com/d?to=%2F%5Bteam%5D%2F%5Bproject%5D%2Fsettings%2Fenvironment-variables) in the settings of your project. Click the three dots beside `API_KEY`, then **Edit**. Paste the new value and click **Save**.
   - On Netlify, open **Project configuration → Environment variables**.
   - On your own server, edit the file `.env`.
3. Deploy again:
   - On Vercel, open [Deployments](https://vercel.com/d?to=%2F%5Bteam%5D%2F%5Bproject%5D%2Fdeployments). Click the three dots beside the newest production deployment, then **Redeploy**, and **Redeploy** again in the window that opens.
   - On Netlify, open **Deploys** and click **Trigger deploy**.
   - On your own server, run `docker compose up --detach`.
4. With the check code, the extension connects by itself. If you made the key at go.a04.dev, save it in the settings of the extension. If somebody else had the old key, look through the list of keys there and revoke each one that you don't know. [One command](../SECURITY.md#an-api-key) ends them all when there are too many.

Your links and all your other keys stay. Use a new key each time, because one that was replaced never works again. If you only delete `API_KEY`, the main key keeps working.

### Use more than one key

You can use one key on all your devices. If each device has a key of its own, you can end one of them while the others keep working. These keys can only make links and end their own. Each has its own limit of 10 links in a minute.

1. In the settings of the extension, enter a name, for example `my laptop`, and click **Make a key**.
2. Click **Copy server and key**. You can't see the key again later.
3. On the other computer, [install the extension](../extension/README.md#install) and open its settings. Paste there and click **Save**. One paste fills both fields.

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

You can make the same rule without a terminal, under **Firewall → Configure → New Rule** in the project. go.a04.dev has had this rule since January 2, 2027. I made it with the commands and haven't tried the other way.

At Neon, open **Postgres database → Computes**, click **Edit** and set the largest size to 0.25 CU. A new project can grow to 2 CU when it's busy, and then it uses up the free hours 8 times as fast.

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

1. Open your copy on GitHub and click **Actions**, then **Update** in the list on the left.
2. Click **Run workflow**, and **Run workflow** again in the window that opens. After about a minute, a green tick appears.

This replaces every file of your copy with the newest version, also the files that you changed. The old ones stay in the history on GitHub. The files in `.github/workflows` don't change, because GitHub doesn't allow that here. Your copy works without them.

If there is no **Update** in the list, your copy is from before version 2.2. Add it once:

1. In your copy on GitHub, click **Add file → Create new file**.
2. Enter `.github/workflows/update.yml` as the name.
3. Open [this file](https://github.com/AndrewN04/url-shortener/blob/main/.github/workflows/update.yml), copy all of it and paste it into the new one.
4. Click **Commit changes**, and **Commit changes** again. Then do the two steps above.

I tried the button in a private copy on GitHub on January 2, 2027, and it worked. If it fails for you, [Git](https://git-scm.com) and a terminal do the same. Put the address of your copy into the first line and its name into the second. In the third and the fourth, enter your name and an email address of your GitHub account. If you keep that address private, take the one from [your email settings](https://github.com/settings/emails) that ends in `@users.noreply.github.com`. If the folder `short-links` is still there from an earlier update, delete it first.

```bash
git clone https://github.com/your-name/short-links.git
cd short-links
git config user.name "Your Name"
git config user.email "you@example.com"
git fetch https://github.com/AndrewN04/url-shortener.git main
git reset --hard FETCH_HEAD
git commit --allow-empty --message "Update"
git push --force
```

The last commit has to carry your name, and the button takes care of that too. If the newest one is from somebody else, the free plan of Vercel doesn't deploy a private copy, and Netlify can refuse it too.

Your host then starts the new version and updates the database. Your links stay, but the app deletes the address of each one 30 days after its end.

To keep your own changes, don't start with the extension or the button. [Fork this repository](https://github.com/AndrewN04/url-shortener/fork), make a database at Neon and import the fork at [Vercel](https://vercel.com/new) or [Netlify](https://app.netlify.com/start) with `DATABASE_URL` and `API_KEY`. To update, open your fork on GitHub and click **Sync fork → Update branch**.

Both hosts also make a preview of each branch that you push. A preview normally uses the same database as your site, so the links that you make there are real. It leaves the tables and the key alone.

### Back up on Vercel or Netlify

In the Neon console, open **Backup & restore** and click **Create snapshot**. The free plan keeps one snapshot. It also lets you go back to any moment of the last 6 hours. To keep a file on your own computer, use [pg_dump](https://neon.com/docs/manage/backup-pg-dump).

When you go back to an older state, keys that you revoked and links that you stopped since then work again. Revoke and stop them again.

### Move to another host

Everything is in the database. Give the new host the same `DATABASE_URL`, and your main key as `API_KEY`. To see that key, click **Show** in the settings of the extension. Then point the DNS record of your domain at the new host.

If your copy has no domain of its own, others can take its address ending in `.vercel.app` or `.netlify.app` after you delete the project. Your old links then lead to their site, and a browser with the old address sends them your key. So keep the old project for as long as your links matter. If you delete it, first enter the new server in every browser and [replace the main key](#change-the-key).

### Remove everything

Delete the DNS record of your domain first. If it stays, somebody else could put their own site on your domain. If your copy has no domain of its own, others can take its address after you delete the project, and your old links then lead to their site.

- On Vercel, delete the database under **Storage → your database → Settings**, then the project under **Settings → General**.
- On Netlify, delete the project under **Project configuration → Danger zone**. Delete the database in the Neon console, under **Settings → General**.
- On GitHub, delete your copy of the code, at the bottom of its **Settings** page.
- On your own server, run `docker compose down --volumes --rmi all`. This deletes the app and every link. Then delete the folder `url-shortener`.

## When something's wrong

| What you see | What to do |
| --- | --- |
| `{"status":"unhealthy"}`, or "Not right now." on every link | The site doesn't reach its database. The log of the host says why, and [this table](./databases.md#when-it-doesnt-connect) says what to do. Correct `DATABASE_URL` in the settings and deploy again. |
| The setup of the extension keeps waiting | For a new server, open **Nothing happens here?** on the same page, or look at [this table](#if-you-get-stuck-at-vercel). For a server that you had before, check that `API_KEY` is the check code, and deploy again. If you use [a web server of your own](#use-a-web-server-that-you-already-have), it has to send `Host`. |
| `doesn't know check codes` in the setup of the extension | Your copy is from before January 2, 2027. Update it first, [on Vercel or Netlify](#update-on-vercel-or-netlify) or [on your own server](#update-your-server). |
| The deploy stops | The log of the host says why. If it names `API_KEY`, correct the key or the check code in the settings. A copy from before January 2, 2027 takes no check code: update it first, [on Vercel or Netlify](#update-on-vercel-or-netlify) or [on your own server](#update-your-server), or enter a new key from [go.a04.dev/#own](https://go.a04.dev/#own). If it's about the database, look at [this table](./databases.md#when-it-doesnt-connect). Then deploy again. |
| `Write it into the file .env` | Do step 4 for [your own server](#your-own-server) again |
| `Invalid API key` | Your copy doesn't know this key. Check the server address and the key in the settings of the extension. If you changed `API_KEY` at the host, deploy again. |
| `API key has been revoked` | This key was replaced or revoked. Save the new one in the extension. If you don't have it, [give your host a new one](#if-you-lost-the-main-key). |
| `Only the main key can manage keys` | This key can only make links and end its own. To manage keys, save the main key in the extension. |
| Netlify asks visitors to log in | Click **Make public** in the project |
| Your domain shows a 404 page of Vercel | The domain belongs to another project at Vercel. Remove it there and add it to this one. |
| The browser warns about the certificate | The DNS record is wrong, or so new that it needs a few more minutes. On your own server, port 80 or 443 can be closed, and `docker compose logs https` shows the reason. |
| A short link starts with the wrong address | Your own web server doesn't send `Host` and `X-Forwarded-Proto`. See [above](#use-a-web-server-that-you-already-have). |
