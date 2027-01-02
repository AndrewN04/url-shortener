# Which database can I use?

Any Postgres database from version 13 on. MySQL, SQLite and MongoDB don't work, because the tables and queries are written for Postgres.

1. Create a database at one of the services below, or run Postgres yourself. Choose the region closest to your app, because a click waits for the database. Don't share it with another app. If that app also has a table named `api_keys`, `links`, `schema_migrations` or `rate_limits`, the setup usually stops with an error.
2. Copy its connection string into `DATABASE_URL`, and make the change from the table if there is one. If the password contains `%`, `#`, `/` or `?`, write `%25`, `%23`, `%2F` or `%3F` instead.
3. Start or deploy the app with `API_KEY` in its settings. That creates the tables. Without `API_KEY`, run `npm run db:migrate` yourself.

## Which connection string to copy

Your links only work while the database runs. Some free plans pause or delete it, so read the last column before you choose one.

| Service | Copy | Change | Free plan |
| --- | --- | --- | --- |
| [Neon](https://neon.com/docs/connect/connect-from-any-app) | **Connect**, with connection pooling on | Nothing | 1 GB and 100 CU-hours a month, which is 400 hours at the smallest size. Then the database stops until next month. It sleeps when nobody uses it and wakes up by itself. |
| [Prisma Postgres](https://www.prisma.io/docs/postgres/database/connecting-to-your-database) | **Connect**, with connection pooling on | Nothing | 2 GB and 200,000 operations a month. Then the database stops until next month. |
| [Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) | **Connect**, then **Transaction pooler** | Replace `[YOUR-DATABASE-PASSWORD]`. Set [`DATABASE_CA_CERT`](#certificates) to the certificate from **Database Settings → SSL Configuration**. Turn off **Enable Data API** in the [settings of the Data API](https://supabase.com/dashboard/project/_/integrations/data_api/overview). The app doesn't need it, and others could change your links through it. | 500 MB. After a week with little use, Supabase pauses the project until you resume it in the dashboard. It sends an email about a week before. |
| [Aiven](https://aiven.io/docs/products/postgresql/concepts/pg-free-tier) | **Service URI** on the overview page | Set [`DATABASE_CA_CERT`](#certificates) to the CA certificate from the same page. | 1 GB, no time limit. Aiven can switch off a database that nobody uses, and tells you before. You switch it on again yourself. |
| [Render](https://render.com/docs/postgresql-creating-connecting) | The internal URL if the app runs on Render in the same region, otherwise the external URL | Nothing | 1 GB for 30 days. Then the database stops, and 14 days later Render deletes it. |
| [Railway](https://docs.railway.com/databases/postgresql) | `DATABASE_URL` if the app runs in the same project. Otherwise open **Settings → Networking** of the database, add **Public Access** and copy `DATABASE_PUBLIC_URL`. | Nothing for `DATABASE_URL`. Add `?sslmode=no-verify` to the public one, and read [what that means](#certificates). | 0.5 GB and $5 of usage a month. Then the database stops until next month. |
| [DigitalOcean](https://docs.digitalocean.com/products/databases/postgresql/how-to/connect/) | **Connection string** under **Connection Details** | Set [`DATABASE_CA_CERT`](#certificates) to the file from **Download CA certificate**, if the page has that link. | None |
| [Amazon RDS and Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html) | Write it yourself: `postgresql://user:password@endpoint:5432/postgres` | Set [`DATABASE_CA_CERT`](#certificates) to the certificate bundle of your region. Choose the password yourself, because one that AWS manages changes every 7 days. | Credits for new accounts. When they run out, or after 6 months, AWS closes the account. It deletes everything 90 days later. |
| [Google Cloud SQL](https://docs.cloud.google.com/sql/docs/postgres/connect-run) | From Cloud Run: `postgresql://user:password@localhost/database?host=/cloudsql/project:region:instance`. From anywhere else, run the [Auth Proxy](https://docs.cloud.google.com/sql/docs/postgres/connect-auth-proxy) and use `localhost` and its port. | Nothing | A trial of 30 days. Then the database stops, and 90 days later Google deletes it. |
| [Azure](https://azure.microsoft.com/en-us/products/postgresql) | Write it yourself: `postgresql://user:password@name.postgres.database.azure.com:5432/postgres` | Nothing | 750 hours and 32 GB a month in the first 12 months of an account. After that you pay. |
| Your own Postgres, for example in Docker | `postgresql://user:password@db:5432/database`, where `db` is the name of the service in your Compose file | Nothing. If the host is an IP address or has a dot in its name, add `?sslmode=disable`. | No limits. Backups are up to you. |

What the table says about a service comes from its own documentation, read on January 1, 2027. The app is tested with plain Postgres 13, 15, 17, 18 and 19. CockroachDB and Nile are similar to Postgres, but the app isn't tested with them.

## Certificates

The app encrypts the connection and checks the certificate of the database, so that nobody in between can pretend to be your database. Neon, Prisma Postgres, Render and Azure have certificates that every computer trusts. Supabase, Aiven, DigitalOcean and Amazon sign their own, so the app needs their CA certificate as well.

It's a text file that starts with `-----BEGIN CERTIFICATE-----`, and it isn't secret. Put the whole text into `DATABASE_CA_CERT`. In `.env.local` it needs quotation marks:

```
DATABASE_CA_CERT="-----BEGIN CERTIFICATE-----
MIIEQTCCAqmgAwIBAgIUY2VydGlmaWNhdGU...
-----END CERTIFICATE-----"
```

In the settings of your host, paste it without them. If there's only room for one line, write `\n` in place of each line break.

The end of `DATABASE_URL` decides what the app checks:

| `DATABASE_URL` ends with | Encrypted | Certificate checked |
| --- | --- | --- |
| Nothing, or `?sslmode=require` | Yes | Yes |
| `?sslmode=no-verify` | Yes | No |
| `?sslmode=disable` | No | No |

If the string has a `?` already, write `&sslmode=` instead of `?sslmode=`.

With `no-verify`, someone who controls the network between the app and the database can pretend to be the database and get your password. Use it only if your service has no other way. Use `disable` only inside your own network.

For `localhost`, for names without a dot and for names that end in `.internal`, the app doesn't encrypt unless you add `?sslmode=require`. Such names only exist inside a private network.

## On Vercel and other serverless hosts

These hosts can run many copies of the app at the same time, and each copy opens up to 5 connections. A small database allows between 20 and 100. Use the pooled connection string if your service has one. Neon, Supabase, Prisma Postgres and DigitalOcean do.

The app reads `DATABASE_URL` and no other name. Supabase's integration for Vercel sets `POSTGRES_URL`, so add `DATABASE_URL` yourself with the same value. The AWS integration doesn't work, because it gives you no password.

## When it doesn't connect

`npm start` prints the reason, and so does `npm run db:migrate`. A running app writes it to the log of your host. The address and the password are left out, and so is the user name, unless it has special characters.

| The message contains | What to do |
| --- | --- |
| `not a valid URL` | Copy the string again, without `psql` or quotation marks around it. Then check the password for `#`, `/` and `?`. |
| `self-signed certificate`, `unable to verify` or `unable to get` | Set [`DATABASE_CA_CERT`](#certificates). |
| `does not match certificate` | Use the host name from your service instead of an IP address. |
| `does not support SSL` | If the database is in your own network, add `?sslmode=disable`. |
| `password authentication failed` | The user or the password is wrong. A `%` in the password has to be `%25`. |
| `ENOTFOUND` or `ENETUNREACH` | The host name is wrong, or it only works over IPv6, like Supabase's direct connection. Use the pooler there. |
| `ECONNREFUSED` | Nothing answers at this address. Check the port, and that the database is running. |
| `TIMEOUT` | A firewall blocks the connection, or the database is paused. Allow connections from your host in the settings of the service. |
| `relation "links" does not exist`, or `"api_keys"` | This database has no tables yet. Set `API_KEY` and start or deploy again, or run `npm run db:migrate` with this `DATABASE_URL`. |
| `relation "links" already exists`, or `"api_keys"` or `"rate_limits"`, or `column ... does not exist` | Another app uses this database and has a table with the same name. Create a database that is only for this app. |
