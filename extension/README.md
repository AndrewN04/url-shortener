# Browser extension

It makes a short link from the page you're on, or from a link that you right-click, and copies the result. It works in Chrome, Edge and Firefox and makes the links on your own copy of this URL shortener.

## Install

### Chrome and Edge

Get it from the [Chrome Web Store](https://chromewebstore.google.com/detail/url-shortener-goa04dev/ojghfmbjkmgabjencgeoganicpiehpgh). Edge can use it too, and asks you to allow extensions from other stores.

To use your own server, you need version 2.0.0 or newer. If the store still has an older one, load the extension from this repository:

1. [Download the code](https://github.com/AndrewN04/url-shortener/archive/refs/heads/main.zip) and unpack it, or clone the repository. Put the folder where it can stay, because the browser loads the extension from there.
2. Open `chrome://extensions`, or `edge://extensions` in Edge.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder `extension/chrome`.

Chrome has to be version 99 or newer. An extension that you load this way doesn't update itself. For a new version, replace the folder and click the reload button of the extension on the same page.

### Firefox

The extension isn't on addons.mozilla.org, so you load it from this repository. You need Firefox 140 or newer.

1. [Download the code](https://github.com/AndrewN04/url-shortener/archive/refs/heads/main.zip) and unpack it, or clone the repository.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and choose the file `extension/firefox/manifest.json`.

Firefox removes it again when you close the browser. Only an extension that is [signed by Mozilla](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/) stays.

## Connect it to your server

You need the address of [your own copy](../docs/hosting.md) and a key for it.

1. Click the icon of the extension, then **Open settings**.
2. Enter the address as **Server**, for example `https://go.example.com`. It has to start with `https://`. On your own machine, `http://localhost:3000` works too.
3. Paste the key as **API key**.
4. Click **Save**. Below the button, the page says that the key is saved and shows its last four characters.

The bottom of this page shows the version of the extension.

## Manage your keys

If you save the main key, which is the one from the setup, the same page also lists all your keys.

- **Make a key** makes one for another device or person. It can only make links. Copy it right away, because you can't see it again. **Copy server and key** copies both, and on the other computer one paste fills both fields.
- **Revoke** ends a key. Its links stay.
- **Replace** gives you a new main key and ends the old one.

If the list shows a second main key that you don't know, revoke it. One can be left over when your connection breaks during **Replace**, or somebody made it with a stolen key.

With the same browser account and sync on, your other computers get the server and the key by themselves.

If you lost the main key, [get a new one](../docs/hosting.md#if-you-lost-the-main-key).

## Use it

1. Right-click a page and choose **Shorten this page**, or right-click a link and choose **Shorten this link**. A click on the icon works for the page too.
2. Choose how long the link should last: 1 hour, 1 day, 7 days, 30 days or no end. **Custom** takes any time from one minute up.
3. Click **Shorten link** or press Enter. The short link is copied as soon as it's there.

Keep the popup open while the button says "Shortening… keep this open". If you close it too early, the link may exist without you seeing it.

The QR code holds the original address and not the short link, so it still works after the link has ended. **Download** saves it as a PNG.

**History** shows the last 50 links that you made in this browser, until they end. A link that you revoke on the server stays in the list until its end.

If the address of a page contains a user name and a password, as in `https://name:password@example.com`, the extension leaves them out.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | Fills in the address of the current tab when you open the extension |
| `contextMenus` | Adds the two items to the right-click menu |
| `storage` | Saves your server, your key and your last 50 links. With sync on in your browser, the server and the key are on your other devices too. |
| `clipboardWrite`, only in Firefox | Copies the link when the server takes a while to answer |

The extension doesn't run in private windows. The [privacy policy](https://go.a04.dev/privacy) lists everything that it saves and sends.

## Change the code

Edit the files in `extension/chrome`. In `extension/firefox`, only `manifest.json` is a file of its own, and everything else is a copy. After each change, run this in the main folder of the repository:

```bash
npm run pack:extension
```

It copies the files to `extension/firefox` and packs both folders into `extension/url-shortener-chrome.zip` and `extension/url-shortener-firefox.zip`, which is what the stores want. Then click the reload button of the extension in your browser.

The tests are in `tests/extension`, and `npm test` runs them with all the others.

If you publish a version of your own, change its name in both `manifest.json` files and the `id` in the one for Firefox.
