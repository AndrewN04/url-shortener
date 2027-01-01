# API reference

| Request | API key | What it does |
| --- | --- | --- |
| [`POST /api/v1/shorten`](#make-a-link) | Yes | Makes a short link |
| [`GET /<code>`](#open-a-link) | No | Sends the visitor to the long address |
| [`GET /health`](#check-the-database) | No | Says whether the server reaches its database |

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

One key can make 10 links in any 60 seconds. Only links that were made count, so a request that fails costs nothing. Requests that arrive at the same moment can pass the limit by a few.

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

Browsers ask the server on every click, so a revoked link stops for everybody at once. Vercel is the exception: its network keeps a 302, 404 or 410 for up to a day, though never past the end of the link. [Stop a link](./hosting.md#stop-a-link) shows how to clear it.

A 302 also has the header `X-Robots-Tag: noindex`, which asks search engines to leave the short link out.

## Check the database

`GET /health` sends one small query to the database. The answer is 200 with `{"status":"healthy"}`, or 503 with `{"status":"unhealthy"}`. It doesn't check whether the tables exist.

## Other requests

`/` and `/privacy` are pages. Every other address gets the 404 page. A request with the wrong method, such as `GET /api/v1/shorten`, gets a 405 without a body, and the header `Allow` names the right ones.
