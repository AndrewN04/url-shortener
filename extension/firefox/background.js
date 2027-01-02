// Opens the setup after the install, and adds two items to the right-click menu. Each one opens the popup with the address that was clicked.
const api = globalThis.browser ?? chrome;
const action = api.action ?? api.browserAction;
const WEB = ["https://*/*", "http://*/*"];

// The popup asks for this address when it opens. It gets it once, and only right after the click,
// so a popup that is opened from the toolbar later starts with the current tab.
let clicked = null;

api.runtime.onInstalled.addListener(async ({ reason }) => {
  await api.contextMenus.removeAll(); // the items outlive an update of the browser
  api.contextMenus.create({ id: "page", title: "Shorten this page", contexts: ["page"], documentUrlPatterns: WEB });
  api.contextMenus.create({ id: "link", title: "Shorten this link", contexts: ["link"], targetUrlPatterns: WEB });

  const { account, apiKey } = await api.storage.sync.get(["account", "apiKey"]); // sync can have brought them already
  if (reason === "install" && !account?.apiKey && !apiKey) await api.runtime.openOptionsPage();
});

api.contextMenus.onClicked.addListener(async ({ menuItemId, linkUrl, pageUrl }) => {
  const address = menuItemId === "link" ? linkUrl : pageUrl;
  clicked = { address, time: Date.now() };
  try {
    // Firefox allows this only inside the click itself: do not wait for anything before it.
    await action.openPopup();
  } catch {
    // An older Chrome, or a window without a toolbar.
    clicked = null;
    const url = `popup.html?address=${encodeURIComponent(address)}`;
    api.windows.create({ url, type: "popup", width: 500, height: 640 });
  }
});

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message !== "clicked-address") return;
  sendResponse(clicked && Date.now() - clicked.time < 10_000 ? clicked.address : null);
  clicked = null;
});
