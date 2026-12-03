// Run against unpacked Chrome for Testing with Playwright installed as a development tool.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.QD_PLAYWRIGHT || "playwright");
const ext = path.resolve(__dirname, "..");
const origin = "https://www.reddit.com";
const postPath = "/r/fixture/comments/abc123/test/";
const img = "https://i.redd.it/abcdef1234567.jpg",
  gif = "https://i.redd.it/abcdef1234567.gif";
const post = {
  name: "t3_abc123",
  id: "abc123",
  title: "A gallery and a thread",
  author: "Poster",
  subreddit: "fixture",
  score: 2085,
  likes: null,
  num_comments: 3,
  permalink: postPath,
  created_utc: Math.floor(Date.now() / 1000) - 900,
  selftext: "A post body",
  gallery_data: {
    items: [{ media_id: "abcdef1234567" }, { media_id: "fedcba7654321" }],
  },
  media_metadata: {
    abcdef1234567: { s: { u: img } },
    fedcba7654321: { s: { u: "https://i.redd.it/fedcba7654321.jpg" } },
  },
};
const listing = (children, after = null) => ({
  kind: "Listing",
  data: { children, after },
});
const item = (kind, data) => ({ kind, data });
function comment(name, author, body, replies = "") {
  return item("t1", {
    name,
    id: name.slice(3),
    author,
    body,
    score: 1,
    likes: null,
    permalink: postPath + name.slice(3) + "/",
    created_utc: post.created_utc,
    replies,
  });
}
const docs = [
  comment(
    "t1_mod",
    "AutoModerator",
    "Please read the rules",
    listing([comment("t1_kid", "reader", gif)]),
  ),
  comment("t1_pic", "artist", img),
  item("more", { children: ["extra"] }),
];
const fixture =
  '<!doctype html><title>Original Reddit</title><link rel="icon" href="/favicon.ico"><shreddit-app><main><shreddit-post id="t3_abc123" author="Poster" score="2085" subreddit-prefixed-name="r/fixture" post-title="' +
  post.title +
  '" permalink="' +
  postPath +
  '"><div slot="text-body">A post body</div></shreddit-post></main></shreddit-app>';
const wait = (locator) => locator.waitFor({ timeout: 5000 });
(async () => {
  const ctx = await chromium.launchPersistentContext("", {
    headless: true,
    chromiumSandbox: true,
    executablePath: process.env.QD_CHROME,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--load-extension=" + ext],
    viewport: { width: 1440, height: 900 },
  });
  try {
    const p = ctx.pages()[0],
      errors = [],
      requests = [];
    p.setDefaultTimeout(5000);
    p.on("pageerror", (err) => errors.push(err.message));
    let member = false,
      user = "sample",
      fail = false,
      rejectReply = false,
      domOnly = false,
      paged = false;
    const nativeHtml =
      fixture.replace(
        "</main>",
        '<shreddit-comment id="t1_bot123" author="AutoModerator" score="4"><div slot="comment">Native moderator</div><shreddit-comment-action-row></shreddit-comment-action-row></shreddit-comment></main>',
      ) +
      `<script>const row=document.querySelector("shreddit-comment-action-row");const root=row.attachShadow({mode:"open"});const up=document.createElement("button");up.setAttribute("upvote","");up.setAttribute("aria-pressed","false");root.append(up);up.onclick=()=>up.setAttribute("aria-pressed",String(up.getAttribute("aria-pressed")==="false"));</script>`;
    await ctx.route("**/*", async (r) => {
      const url = new URL(r.request().url());
      if (url.protocol === "chrome-extension:") return r.continue();
      if (url.origin !== origin)
        return r.fulfill({
          status: 200,
          contentType: "image/gif",
          body: Buffer.from(
            "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
            "base64",
          ),
        });
      const pathname = url.pathname;
      if (pathname === "/search/" && url.searchParams.get("type") === "link")
        return r.fulfill({ contentType: "text/html", body:
          '<main style="padding-top:200vh"><a data-testid="post-title" href="/r/fixture/comments/abc/test/">First result</a></main>' +
          '<script>window.onscroll = () => document.querySelector("main").insertAdjacentHTML("beforeend",\'<a data-testid="post-title" href="/r/fixture/comments/def/test/">Next result</a>\')</script>' });
      if (pathname === "/search.json")
        return r.fulfill({ status: 403, body: "Denied" });
      if (pathname === "/search/" && url.searchParams.get("type") === "comments")
        return r.fulfill({ contentType: "text/html", body:
          '<main><article><a href="' + postPath + 'mod/">A matching comment</a></article></main>' });
      if (
        pathname === "/notifications/" &&
        r.request().resourceType() === "document"
      )
        return r.fulfill({
          contentType: "text/html",
          body:
            fixture +
            '<main><article><a data-testid="notification-link" href="' +
            postPath +
            '">A new reply to your post</a></article></main>',
        });
      if (url.searchParams.get("comment") === "extra")
        return r.fulfill({
          json: [
            listing([item("t3", post)]),
            listing([comment("t1_extra", "reader", "Another fetched comment")]),
          ],
        });
      if (pathname === "/api/morechildren.json")
        return r.fulfill({
          json: {
            json: { data: { things: [] } },
          },
        });
      if (pathname === "/user/sample/saved.json")
        return r.fulfill({ json: listing([]) });
      if (pathname === "/r/popular.json")
        return r.fulfill({
          json: listing([
            item("t3", {
              ...post,
              id: "popular",
              name: "t3_popular",
              title: "Popular only",
            }),
          ]),
        });
      if (pathname === "/login/")
        return r.fulfill({
          contentType: "text/html",
          body: '<main><form><label>Username<input name="username"></label><button type="submit">Log in</button></form></main>',
        });
      if (r.request().method() === "POST") {
        const body = new URLSearchParams(r.request().postData());
        requests.push([pathname, Object.fromEntries(body)]);
        if (pathname === "/api/vote")
          return r.fulfill(
            fail ? { status: 403, body: "Denied" } : { json: {} },
          );
        if (pathname === "/api/comment")
          return r.fulfill({
            json: {
              json: rejectReply
                ? { errors: [["RATE", "Wait a minute.", "text"]] }
                : {
                    data: {
                      things: [comment("t1_posted", user, body.get("text"))],
                    },
                  },
            },
          });
        if (pathname === "/api/subscribe") {
          member = body.get("action") === "sub";
          return r.fulfill({ json: {} });
        }
        if (pathname.endsWith("/logout")) {
          user = "";
          return r.fulfill({ json: {} });
        }
      }
      if (pathname === "/api/me.json")
        return r.fulfill({
          json: { data: user ? { name: user, modhash: "fixture" } : {} },
        });
      if (pathname.includes("/mine/") || pathname === "/subreddits/search.json")
        return r.fulfill({
          json: listing([item("t5", { display_name: "fixture" })]),
        });
      if (pathname.endsWith("/about.json"))
        return r.fulfill({
          json: {
            data: {
              title: "Community news",
              public_description: "The community description.",
              user_is_subscriber: member,
            },
          },
        });
      if (pathname.endsWith("/about/rules.json"))
        return r.fulfill({
          json: {
            rules: [
              {
                short_name: "Be kind",
                description: "Treat others with respect.",
              },
            ],
          },
        });
      if (pathname.includes("/comments/") && pathname.endsWith(".json"))
        return r.fulfill(
          domOnly
            ? { status: 403, body: "Denied" }
            : { json: [listing([item("t3", post)]), listing(docs)] },
        );
      if (pathname.endsWith(".json")) {
        if (paged && url.searchParams.has("after"))
          return r.fulfill({
            json: listing([
              item("t3", {
                ...post,
                id: "second",
                name: "t3_second",
                title: "A second page",
              }),
            ]),
          });
        return r.fulfill({
          json: listing([item("t3", post)], paged ? "t3_abc123" : null),
        });
      }
      return r.fulfill({
        contentType: "text/html",
        body: domOnly ? nativeHtml : fixture,
      });
    });
    // Stall the native page between document_start and the reader mount.
    let finishPage;
    const hold = new Promise((resolve) => {
      finishPage = resolve;
    });
    await ctx.route(origin + "/qd-block.js", async (route) => {
      await hold;
      await route.fulfill({ contentType: "application/javascript", body: "" });
    });
    await ctx.route(origin + "/r/transition/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<html><head><script src="/qd-block.js"></script></head><body></body></html>',
      }),
    );
    const entering = p.goto(origin + "/r/transition/");
    try {
      await p.waitForFunction(() =>
        document.documentElement.classList.contains("quiet-desk-starting"),
      );
      assert.match(
        await p.evaluate(
          () =>
            getComputedStyle(document.documentElement, "::after")
              .backgroundImage,
        ),
        /linear-gradient/,
      );
    } finally {
      finishPage();
    }
    await entering;
    await wait(p.locator("#quiet-desk .ribbon"));
    await p.waitForFunction(
      () => !document.documentElement.classList.contains("quiet-desk-starting"),
    );
    const worker =
      ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
    const extOrigin = "chrome-extension://" + new URL(worker.url()).host;
    await p.goto(origin + "/search/?q=fixture&type=link");
    await p.getByRole("button", { name: "Load more posts" }).click();
    await wait(p.locator("#quiet-desk .row").getByText("Next result"));
    await p.goto(origin + "/search/?q=fixture&type=communities");
    await wait(p.locator("#quiet-desk .row").getByText("r/fixture").first());
    await p.goto(origin + "/search/?q=fixture&type=comments");
    await wait(p.locator("#quiet-desk .row").getByText("A matching comment").first());
    await p.goto(origin + "/user/sample/");
    await wait(p.locator("#quiet-desk .list-heading").getByText("u/sample"));
    await p.goto(origin + "/user/sample/saved/");
    await wait(p.getByText("No items in this folder."));
    assert.equal(await p.locator("#quiet-desk .row").count(), 0);
    await p.goto(origin + "/r/popular/");
    await wait(p.locator("#quiet-desk .row").getByText("Popular only"));
    assert.equal(await p.locator("#quiet-desk .row").count(), 1);
    await p.goto(origin + "/");
    const desk = p.locator("#quiet-desk"),
      pane = desk.getByRole("region", { name: "Reading pane" }),
      row = desk.locator(".row").filter({ hasText: post.title });
    await wait(desk.getByText("Select an item to read"));
    await row.click();
    await wait(pane.getByText("Please read the rules", { exact: true }));
    const color = (locator) =>
      locator.evaluate((n) => getComputedStyle(n).backgroundColor);
    const newPost = desk.getByRole("button", { name: "New post", exact: true });
    await newPost.hover();
    assert.equal(await color(newPost), "rgb(17, 94, 163)");
    const arrow = desk.locator("form.search button").last();
    await arrow.hover();
    assert.equal(await color(arrow), "rgb(245, 245, 245)");
    assert.equal(
      await desk
        .locator(".folders")
        .evaluate((n) => getComputedStyle(n).scrollbarWidth),
      "none",
    );
    const rowWithMedia = desk.locator(".row").first();
    await rowWithMedia.hover();
    const boxes = await rowWithMedia
      .locator(".line")
      .first()
      .evaluate((n) =>
        [...n.querySelectorAll(":scope > .symbol, .row-action")]
          .map((e) => e.getBoundingClientRect())
          .map((r) => [r.x, r.right]),
      );
    assert.ok(boxes.length === 2 && boxes[0][1] <= boxes[1][0]);
    await pane.getByRole("button", { name: "Load more comments" }).click();
    await wait(pane.getByText("Another fetched comment"));
    const commentStyle = await pane
      .locator(".reply-card .prose")
      .first()
      .evaluate((n) => [
        getComputedStyle(n).fontSize,
        getComputedStyle(n).lineHeight,
        getComputedStyle(n).marginLeft,
      ]);
    assert.deepEqual(commentStyle, ["15px", "20px", "44px"]);
    const stats = pane.locator(".stats");
    const vote = async (label, expected) => {
      await pane
        .getByRole("button", { name: label, exact: true })
        .last()
        .click();
      await wait(stats.filter({ hasText: expected }));
    };
    await vote("Upvote", "2,086 points");
    await vote("Downvote", "2,084 points");
    await vote("Downvote", "2,085 points");
    const mod = pane
      .locator(".reply-card")
      .filter({ hasText: "AutoModerator" });
    const modUp = mod.getByRole("button", { name: "Upvote: AutoModerator" });
    await modUp.click();
    await wait(mod.getByText("2 points"));
    assert.equal(await modUp.getAttribute("aria-pressed"), "true");
    await mod.getByRole("button", { name: "Collapse comment" }).click();
    await pane.getByText("GIFs Disabled").waitFor({ state: "hidden" });
    await mod.getByRole("button", { name: "Expand comment" }).click();
    await wait(pane.getByText("GIFs Disabled"));
    fail = true;
    await modUp.click();
    await wait(mod.getByRole("alert"));
    assert.equal(await modUp.getAttribute("aria-pressed"), "true");
    assert.equal(p.url(), origin + "/");
    fail = false;
    assert.equal(
      await pane
        .getByRole("button", { name: "Show image", exact: true })
        .count(),
      2,
    );
    await pane
      .getByRole("button", { name: "Show image", exact: true })
      .first()
      .click();
    await pane.getByRole("button", { name: "Hide image", exact: true }).click();
    await wait(pane.getByText("Images Disabled"));
    await desk.getByRole("button", { name: "View settings" }).click();
    await desk.getByRole("button", { name: "Images hidden" }).click();
    await wait(
      pane.locator(".reply-card").getByRole("img", { name: "Attached image" }),
    );
    assert.equal(await pane.locator(".post-body img").count(), 2);
    await desk.getByRole("button", { name: "GIFs hidden" }).click();
    await wait(pane.getByRole("img", { name: "Attached GIF" }));
    await desk
      .getByRole("combobox", { name: "Date format" })
      .selectOption("relative");
    await wait(stats);
    await wait(pane.locator("time").first().filter({ hasText: "mins ago" }));
    assert.ok(await pane.locator("time").first().getAttribute("title"));
    await mod.getByRole("button", { name: "Reply to AutoModerator" }).click();
    const editor = mod.getByRole("textbox");
    await editor.fill("An inline reply");
    rejectReply = true;
    await mod.getByRole("button", { name: "Send reply" }).click();
    await wait(mod.getByText("Wait a minute."));
    assert.equal(await editor.inputValue(), "An inline reply");
    rejectReply = false;
    await mod.getByRole("button", { name: "Send reply" }).click();
    await wait(pane.getByText("An inline reply", { exact: true }));
    assert.equal(
      requests.filter(([url]) => url === "/api/comment").at(-1)[1].thing_id,
      "t1_mod",
    );
    await pane.getByRole("button", { name: "Comment", exact: true }).click();
    await pane
      .getByRole("textbox", { name: "Write a comment" })
      .fill("Top-level comment");
    await pane.getByRole("button", { name: "Post comment" }).click();
    await wait(pane.getByText("Top-level comment", { exact: true }));
    console.log(
      "Passed thread, post/comment vote transitions and rollback, collapse, media, timestamps, reply retry, and top-level comment.",
    );
    const folderPane = desk.locator(".folders");
    const communities = folderPane.getByRole("button", {
      name: "Communities",
      exact: true,
    });
    await communities.click();
    assert.equal(await communities.getAttribute("aria-expanded"), "false");
    await communities.click();
    await folderPane.getByRole("link", { name: "r/fixture" }).click();
    await wait(folderPane.getByRole("button", { name: "Recent", exact: true }));
    const box = desk.getByRole("region", { name: "Post inbox" });
    await box.getByRole("button", { name: "Join: r/fixture" }).click();
    let dialog = desk.getByRole("dialog");
    await dialog.getByRole("button", { name: "Join", exact: true }).click();
    await wait(box.getByRole("button", { name: "Joined: r/fixture" }));
    assert.equal(member, true);
    await box.getByRole("link", { name: "About" }).click();
    await wait(box.getByText("The community description."));
    await box.getByText("Be kind").click();
    await wait(box.getByText("Treat others with respect."));
    await box.getByRole("link", { name: "Feed" }).click();
    await box.getByRole("button", { name: "Sort posts" }).click();
    await desk.getByRole("menuitemradio", { name: "Top", exact: true }).click();
    await box.getByRole("button", { name: "Sort posts" }).click();
    await desk.getByRole("menuitemradio", { name: "This week" }).click();
    assert.equal(new URL(p.url()).searchParams.get("t"), "week");
    const settings = await ctx.newPage();
    await settings.goto(
      extOrigin +
        "/settings/options.html?tab=" +
        (await worker.evaluate(
          async () =>
            (await chrome.tabs.query({})).find((t) => !t.active)?.id || 0,
        )) +
        "#display",
    );
    await settings.getByRole("switch", { name: "Compact rows" }).check();
    await wait(desk.locator(".shell.compact"));
    await settings.getByRole("button", { name: "Titles & icon" }).click();
    await settings
      .getByRole("textbox", { name: "Reader header" })
      .fill("My Desk");
    await wait(desk.locator(".brand").getByText("My Desk"));
    await settings
      .getByRole("switch", { name: "Use the Quiet Desk tab icon" })
      .uncheck();
    assert.equal(
      await p.locator('link[rel="icon"][href="/favicon.ico"]').count(),
      1,
    );
    await settings.getByRole("button", { name: "Keyboard shortcuts" }).click();
    await settings
      .getByRole("button", { name: "Disable Focus search" })
      .click();
    await wait(settings.getByRole("button", { name: "Enable Focus search" }));
    await settings.close();
    await p.bringToFront();
    await desk.getByRole("button", { name: "Show original site" }).click();
    await wait(desk.getByRole("button", { name: "Resume inbox view" }));
    assert.equal(await p.title(), "Original Reddit");
    await desk.getByRole("button", { name: "Resume inbox view" }).click();
    await wait(desk.locator(".brand"));
    console.log(
      "Passed community membership, About, sorting, synchronized settings, shortcuts, and original-view restoration.",
    );
    await p.goto(origin + "/");
    domOnly = true;
    await row.click();
    const native = pane
      .locator(".reply-card")
      .filter({ hasText: "Native moderator" });
    await native.getByRole("button", { name: "Upvote: AutoModerator" }).click();
    await wait(native.getByText("5 points"));
    assert.equal(p.url(), origin + "/");
    await desk
      .locator(".folders")
      .getByRole("link", { name: "Notifications" })
      .click();
    await desk
      .getByRole("button", { name: /A new reply to your post/ })
      .click();
    assert.equal(new URL(p.url()).pathname, postPath);
    paged = true;
    domOnly = false;
    await p.goto(origin + "/");
    await desk
      .getByRole("button", { name: "Load more posts", exact: true })
      .click();
    await wait(desk.getByText("A second page", { exact: true }));
    await desk
      .getByRole("searchbox", { name: "Search Reddit" })
      .fill("fixture");
    await desk
      .locator(".search-pop")
      .getByRole("link", { name: "r/fixture", exact: true })
      .click();
    await wait(box.getByRole("link", { name: "About" }));
    const popup = await ctx.newPage();
    await popup.goto(extOrigin + "/settings/popup.html#display");
    await wait(popup.getByRole("heading", { name: "Display", exact: true }));
    assert.equal(
      await popup.getByRole("checkbox", { name: "Hide GIFs" }).count(),
      0,
    );
    assert.equal(
      await popup.getByRole("switch", { name: "Hide GIFs" }).isChecked(),
      false,
    );
    await popup.close();
    await desk
      .getByRole("button", { name: "Reddit account for sample" })
      .click();
    await wait(desk.getByRole("link", { name: "View profile" }));
    await desk.getByRole("button", { name: "Sign out", exact: true }).click();
    await wait(desk.getByRole("link", { name: "Sign in to Reddit" }));
    assert.equal(
      new URL(
        await desk
          .getByRole("link", { name: "Sign in to Reddit" })
          .getAttribute("href"),
      ).origin,
      origin,
    );
    await desk.getByRole("link", { name: "Sign in to Reddit" }).click();
    await wait(p.getByRole("button", { name: "Log in" }));
    assert.equal(await p.locator("#quiet-desk").count(), 0);
    assert.equal(
      await p
        .locator('button[type="submit"]')
        .evaluate((n) => getComputedStyle(n).backgroundColor),
      "rgb(15, 108, 189)",
    );
    assert.equal(await p.locator("form").count(), 1);
    console.log(
      "Passed native notifications, feed pagination, subreddit search, popup preferences, and Reddit's sign-in page.",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Passed native discussion fallback, moderator vote, account menu and sign-out. No uncaught page errors.",
    );
  } finally {
    await ctx.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
