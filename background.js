chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === "show-original" && tab?.id) {
    await chrome.tabs.sendMessage(tab.id, { type: "toggle-original" }).catch(() => {});
  }
});
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type === "settings" && sender.tab) {
    const url = new URL(chrome.runtime.getURL("settings/options.html"));
    url.searchParams.set("tab", sender.tab.id);
    chrome.tabs.create({ url: url.href });
  }
});
