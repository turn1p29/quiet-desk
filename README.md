# Quiet Desk

Quiet Desk 0.1.1 is a Chrome extension that displays Reddit as a three-pane inbox. The folder containing this README is the unpacked extension. It runs directly from the JavaScript, CSS, HTML, and assets in this directory.

## Install

1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Choose **Load unpacked** and select the folder containing this README and `manifest.json`.
3. Open or refresh a Reddit tab. If you already use another Quiet Desk or Office Disguise installation, enable just one in that profile so the readers do not compete for the same page.

Chrome assigns this unpacked folder its own extension identity. It starts with fresh display preferences and read indicators. Reddit keeps the account session for the browser profile.

## Using the inbox

- Choose a folder or search for a subreddit. Community folders have Feed and About tabs, sorting, and join or leave controls.
- Select a post to open its reading pane. Vote on the post or a comment, reply inline, or use the chevron next to a comment’s timestamp to fold its entire branch.
- Use **View** for folders, compact rows, dates, images, and GIFs. Images and GIFs start hidden. Hover over a date to see its full timestamp.
- Use the extension toolbar button for the settings popup. **Open full settings** includes the same preferences. You can change the reader name, tab title and icon, and keyboard shortcuts.
- **Show original site** reveals Reddit in the same tab. **Resume inbox view** restores the reader. Sign-in takes place on Reddit. Voting, subscriptions, and replies use the current Reddit session.

## Privacy and your Reddit session

Quiet Desk presents Reddit content in an inbox-style interface. Sign-in takes place on Reddit's own page, and the extension does not collect or store your password. Reddit keeps your session in your browser.

The extension reads Reddit page and account information to display your feed and sends actions such as votes, replies, and subscriptions directly to Reddit using your existing session. For sign-out, it reads Reddit's CSRF token and sends it to Reddit. It does not send this information to a Quiet Desk server.

Quiet Desk stores display preferences, recent communities, and read indicators locally in your browser. Images, GIFs, videos, and links can load from their respective hosts when displayed or opened.

## Source

The reader, settings pages, and service worker are written for this standalone edition. It has no build step or runtime package dependencies. The inbox concept was inspired by Office Disguise. The Quiet Desk application icon is the project's mail-over-chat design. The empty-pane illustration was drawn for this edition.

Toolbar symbols come from [Microsoft Fluent System Icons](https://github.com/microsoft/fluentui-system-icons), package `@fluentui/svg-icons` 1.1.347. The [MIT license](assets/FLUENT-LICENSE.txt) is included.

## Development checks

Run the model tests with `node --test tests/model.cjs`. The browser regression suite uses Playwright and Chrome for Testing with a temporary profile and intercepted Reddit requests. Set `QD_PLAYWRIGHT` to the installed Playwright module path if it is outside Node’s module search path. Set `QD_CHROME` to your Chrome for Testing executable, then run `node tests/browser.cjs`. Browser tests exercise votes, replies, membership, settings and account controls using fixtures.

Reader code lives in `reader/`, shared DOM and preference helpers in `common/`, and the popup and full settings page in `settings/`. After editing an installed copy, reload it on the extensions page and refresh the Reddit tab.
