# Browser extension

It makes a short link from the page you're on, or from a link that you right-click, and copies the result. It works in Chrome, Edge and Firefox and makes the links on your own copy of this URL shortener.

## Install

### Chrome and Edge

Get it from the [Chrome Web Store](https://chromewebstore.google.com/detail/url-shortener-goa04dev/ojghfmbjkmgabjencgeoganicpiehpgh). Edge can use it too, and asks you to allow extensions from other stores.

To use your own server, you need version 2.0.0 or newer. Version 2.1 or newer can also set up the server for you. If the store still has a version that is too old, load the extension from this repository:

1. [Download the code](https://github.com/AndrewN04/url-shortener/archive/refs/heads/main.zip) and unpack it, or clone the repository. Put the folder where it can stay, because the browser loads the extension from there.
2. Open `chrome://extensions`, or `edge://extensions` in Edge.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder `extension/chrome`.

Chrome has to be version 99 or newer. An extension that you load this way doesn't update itself. For a new version, replace the folder and click the reload button of the extension on the same page.

### Firefox

Get it from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/url-shortener-goa04dev/). You need Firefox 142 or newer on a computer.

You can also load it from this repository, for example to try a change of your own:

1. [Download the code](https://github.com/AndrewN04/url-shortener/archive/refs/heads/main.zip) and unpack it, or clone the repository.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and choose the file `extension/firefox/manifest.json`.

Firefox removes an extension that you load this way when you close the browser, because only an extension that is [signed by Mozilla](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/) stays. When you load it again, your server and your key are still there.

## Connect it to your server

Version 2.1 or newer opens its setup by itself after the install. Later, click the icon of the extension and then the settings button at the top right. The bottom of that page shows the version.

If you have no server yet, click **Create my server**. You need a free [GitHub account](https://github.com/signup), but no commands and no key to copy. The [guide](../docs/hosting.md#from-the-extension) shows each step.

If you have [your own copy](../docs/hosting.md) already, you need its address and a key for it. Click **I have a server already**. Version 2.0 has no such button and shows the fields at once.

1. Enter the address as **Server**, for example `https://go.example.com`. It has to start with `https://`. On your own machine, `http://localhost:3000` works too.
2. Paste the key as **API key**.
3. Click **Save**. Below the button, the page says that the key is saved and shows its last four characters.

If your server gets a new address later, for example your own domain, enter it as **Server**, and click **Keep my key**. Version 2.0 has no such button. There, click **Show** and copy the key, click **Clear key**, and enter the new address and the key.

## Manage your keys

With the main key, which is the one from the setup, the same page also lists all your keys.

- **Make a key** makes one for another device. It can only make links and end its own. Copy it right away, because you can't see it again. **Copy server and key** copies both, and on the other computer one paste fills both fields.
- **Revoke** ends a key. Its links stay.
- **Replace** gives you a new main key and ends the old one.

If the list shows a second main key that you don't know, revoke it. One can be left over when your connection breaks during **Replace**, or somebody made it with a stolen key.

With the same browser account and sync on, your other computers get the address of your server and the key by themselves.

If you lost the main key, [get a new one](../docs/hosting.md#if-you-lost-the-main-key).

## Use it

1. Right-click a page and choose **Shorten this page**, or right-click a link and choose **Shorten this link**. A click on the icon works for the page too.
2. Choose how long the link should last: 1 hour, 1 day, 7 days, 30 days or no end. **Custom** takes any time from one minute up.
3. Click **Shorten link** or press Enter. The short link is copied as soon as it's there.

Keep the popup open while the button says "Shortening… keep this open". If you close it too early, the link may exist without you seeing it.

The QR code holds the original address and not the short link, so it still works after the link has ended. **Download** saves it as a PNG.

**History** shows the last 50 links that you made in this browser, until they end.

### End a link

Version 2.2 or newer can end a link before its time:

1. Open **History** and click **End** beside the time of the link.
2. Click **End link**. The link stops right away, and you can't bring it back.

Your server has to be version 2.2 or newer too. If it's older, [update it](../docs/hosting.md#update-on-vercel-or-netlify) first. The main key can end every link, and every other key only the ones that it made. For a link that isn't in the list, the guide shows [other ways](../docs/hosting.md#stop-a-link). A link that you end in one of those ways stays in the list until its time is over.

If the address of a page contains a user name and a password, as in `https://name:password@example.com`, the extension leaves them out.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | Fills in the address of the current tab when you open the extension |
| `contextMenus` | Adds the two items to the right-click menu |
| `storage` | Saves the address of your server, your key and your last 50 links. With sync on in your browser, the address and the key are on your other devices too. |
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
