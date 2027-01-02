# API reference

| Request | API key | What it does |
| --- | --- | --- |
| [`POST /api/v1/shorten`](#make-a-link) | Yes | Makes a short link |
| [`GET /<code>`](#open-a-link) | No | Sends the visitor to the long address |
| [`POST /api/v1/links/revoke`](#end-a-link) | Yes | Ends a link |
| [`GET /health`](#check-the-database) | No | Says whether the server reaches its database |
| [`GET /api/v1/keys`](#list-the-keys) | The main key | Lists your keys |
| [`POST /api/v1/keys`](#make-a-key) | The main key | Makes a key |
| [`POST /api/v1/keys/revoke`](#revoke-a-key) | The main key | Ends a key |
| [`GET /api/v1/keys/proof`](#prove-a-key) | No | Shows that the server knows a main key |

In the examples, `https://go.example.com` is the address of your copy.

## Make a link

```bash
curl https://go.example.com/api/v1/shorten \
  -H "Authorization: Bearer sk_your_key" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/some/long/path", "ttl": 86400}'
```

| Field | Needed | Value |
| --- | --- | --- |
| `url` | Yes | A complete `http` or `https` address with at most 8,000 characters. A space counts as three, because it's sent as `%20`. |
| `ttl` | No | How long the link works, in whole seconds, from 60 up. `"never"` makes a link without an end. Without this field, a link works for 7 days. |

The server never opens the address, so it can also lead into a private network, for example to `http://192.168.1.10:8123`.

The answer has the status 201:

```json
{
  "shortUrl": "https://go.example.com/hT7mK2pQx9Rb",
  "code": "hT7mK2pQx9Rb",
  "expiresAt": "2027-01-02T12:00:00.000Z"
}
```

`expiresAt` is `null` for a link without an end. If you send the same address twice, you get two different links.

`shortUrl` starts with the address that you sent the request to. Behind a web server of your own, it starts with `https` only if that server sends [`X-Forwarded-Proto: https`](./hosting.md#use-a-web-server-that-you-already-have).

A web page on any other site can call the API too. Don't put your key into a public page, because every visitor could read it there.

### Errors

An error is JSON with one field, for example `{"error":"Invalid API key"}`. The server checks the key first, then the rate limit, the size, `url`, `ttl` and the address, and it names the first problem that it finds.

| Status | `error` | Reason |
| --- | --- | --- |
| 400 | `Invalid JSON body` | The body isn't JSON |
| 400 | `Missing required field: url` | `url` is missing, empty or not a string |
| 400 | `TTL must be an integer or "never"` | `ttl` is something else, such as `"3600"`, `1.5` or `null` |
| 400 | `TTL must be at least 60 seconds` | |
| 400 | `TTL is too long, use "never" for a link without an end` | The link would end in the year 10000 or later |
| 400 | `Invalid URL format` | The address isn't complete. `example.com` needs `https://` in front. |
| 400 | `Only http and https URLs are allowed` | |
| 400 | `URL exceeds maximum length of 8000 characters` | |
| 401 | `Missing Authorization header` | The header is missing, or it isn't `Bearer` and a key |
| 401 | `Invalid API key format` | A key is `sk_` and 64 more characters |
| 401 | `Invalid API key` | The server doesn't know this key |
| 401 | `API key has been revoked` | |
| 413 | `Request body too large` | The body has more than 10,240 bytes |
| 429 | `Rate limit exceeded` | See [Rate limit](#rate-limit) |
| 500 | `Internal server error` | Most often, the database doesn't answer. The log of the server has the reason. |
| 500 | `Failed to generate unique code` | Five random codes in a row were taken. Try again. |

A 401 also has the header `WWW-Authenticate: Bearer realm="api"`.

On Vercel, the host itself [answers 403](./architecture.md#why-it-works-this-way) to every request with a body of more than 20,000 bytes, and to a `POST`, `PUT`, `PATCH` or `DELETE` without the header `Content-Length`.

### Rate limit

Each key can make 10 links in any 60 seconds, and keys don't share this limit. Only links that were made count, so a request that fails costs nothing. Requests that arrive at the same moment can pass the limit by a few.

| Header | Comes with | Value |
| --- | --- | --- |
| `X-RateLimit-Remaining` | 201, 429 | How many links the key can still make now |
| `Retry-After` | 429 | How many seconds you have to wait |
| `X-RateLimit-Reset` | 429 | When the wait is over, for example `2027-01-01T12:00:30.000Z` |

## Open a link

```bash
curl -i https://go.example.com/hT7mK2pQx9Rb
```

| Status | Meaning |
| --- | --- |
| 302 | The link works. The header `Location` has the long address. |
| 404 | No link has this code |
| 410 | The link has ended, or somebody revoked it |
| 503 | The database doesn't answer. Try again after the 60 seconds in `Retry-After`. |

The answers 404, 410 and 503 are pages that tell the visitor what happened.

Browsers ask the server on every click, so a revoked link stops for everybody at once. Vercel is the exception: its network keeps a 302, 404 or 410 for up to a day, though never past the end of the link. When you [end a link](#end-a-link), the server clears it there too.

A 302 also has the header `X-Robots-Tag: noindex`, which asks search engines to leave the short link out.

## End a link

```bash
curl https://go.example.com/api/v1/links/revoke \
  -H "Authorization: Bearer sk_your_key" \
  -H "Content-Type: application/json" \
  -d '{"code": "hT7mK2pQx9Rb"}'
```

`code` is the last 12 characters of the short link. The main key can end every link, and every other key only the links that it made. The [extension](../extension/README.md#end-a-link) has a button for this.

The answer is 204 without a body, also for a link that has ended before. You can't bring the link back. Copies from before version 2.2 don't have this address.

The errors 401, 413 and 500 are the same as [for a new link](#errors).

| Status | `error` | Reason |
| --- | --- | --- |
| 400 | `Invalid JSON body` | The body isn't JSON |
| 400 | `Missing required field: code` | `code` is missing, empty or not a string |
| 403 | `This key made no link with this code` | Another key made the link, or nobody did. Try the main key. |
| 404 | `No link has this code` | |

A 500 can also mean that Vercel's network didn't answer. Send the request again, because people could still get to the old address.

## Check the database

`GET /health` sends one small query to the database. The answer is 200 with `{"status":"healthy"}`, or 503 with `{"status":"unhealthy"}`. It doesn't check whether the tables exist.

## Manage keys

Only the main key can do this. It's the key that [`API_KEY`](../README.md#configuration) stands for, or the one that [replaced it](./hosting.md#change-the-key). Every other key can only make links and end its own. The [extension](../extension/README.md#manage-your-keys) has buttons for all of this.

### List the keys

```bash
curl https://go.example.com/api/v1/keys \
  -H "Authorization: Bearer sk_your_main_key"
```

The answer has every key that works, the newest first. It never contains the keys themselves.

```json
{
  "keys": [
    {
      "id": "5f0c6a52-3d0e-4a57-9a53-0e5f4c1f8b6d",
      "name": "my laptop",
      "main": false,
      "current": false,
      "createdAt": "2027-01-01T12:00:00.000Z",
      "lastLinkAt": null
    }
  ]
}
```

| Field | Value |
| --- | --- |
| `id` | What you need to revoke the key |
| `name` | The name from when it was made, or `null`. A main key has the name `API_KEY`. |
| `main` | `true` for a main key |
| `current` | `true` for the key that you sent |
| `lastLinkAt` | When the key made its newest link, or `null` if it has none |

### Make a key

```bash
curl https://go.example.com/api/v1/keys \
  -H "Authorization: Bearer sk_your_main_key" \
  -H "Content-Type: application/json" \
  -d '{"name": "my laptop"}'
```

The name has 1 to 60 characters. To make another main key, send `{"main": true}` and no name. A server can have 100 keys that work, and 100 main keys. The answer has the status 201, and it's the only one that shows the key:

```json
{
  "id": "5f0c6a52-3d0e-4a57-9a53-0e5f4c1f8b6d",
  "key": "sk_..."
}
```

### Revoke a key

```bash
curl https://go.example.com/api/v1/keys/revoke \
  -H "Authorization: Bearer sk_your_main_key" \
  -H "Content-Type: application/json" \
  -d '{"id": "5f0c6a52-3d0e-4a57-9a53-0e5f4c1f8b6d"}'
```

The answer is 204 without a body, also for a key that was revoked before. The key stops working right away, and its links stay. A key can't revoke itself. To replace the main key, make a new main key and revoke the old one with it.

### Prove a key

The setup of the extension sends this request before it sends its key. Until your new server is there, a stranger could take its address, and would then get the key. Only a server that has the check code of the key can give the right answer.

```bash
curl "https://go.example.com/api/v1/keys/proof?nonce=$(openssl rand -hex 32)"
```

`nonce` has 64 characters from 0-9 and a-f. Use new random ones each time. The answer has one proof for each main key, also for those that have ended. It has at most 20: first the keys that work, then those that ended last.

```json
{
  "proofs": ["9517ab4f9d7f0768cb698adf02a03d33ceb9c7e51704ad4a4d56b6c2817edbea"]
}
```

A proof is an HMAC-SHA256. Its secret is the check code without `sha256:`, as text. If the server has an `API_KEY_PEPPER`, that is true only for a key that came as a check code. Its text is the nonce, a space and the host, for example `go.example.com`. So a proof is good for one question and one address, and nobody can find the key or the check code from it. If you use [a web server of your own](./hosting.md#use-a-web-server-that-you-already-have), it has to send your domain as `Host`, and not the name that a visitor asks for.

### Errors about keys

The errors 401, 413 and 500 are the same as [for a link](#errors).

| Status | `error` | Reason |
| --- | --- | --- |
| 400 | `Invalid JSON body` | The body isn't JSON |
| 400 | `Name must have 1 to 60 characters, and "API_KEY" is taken` | The name is missing, too long, or contains a line break |
| 400 | `Missing required field: id` | |
| 400 | `A key cannot revoke itself` | |
| 400 | `nonce must have 64 characters from 0-9 and a-f` | |
| 403 | `Only the main key can manage keys` | The key works, but only for links |
| 404 | `No key has this ID` | |
| 409 | `The server already has 100 keys, so revoke one first` | For a main key, it says `100 main keys` |
| 429 | `Rate limit exceeded` | The server makes at most 10 keys in any 60 seconds. Wait as long as `Retry-After` says. |

## Other requests

`/` and `/privacy` are pages. Every other address gets the 404 page. A request with the wrong method, such as `GET /api/v1/shorten`, gets a 405 without a body, and the header `Allow` names the right ones.
