const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const context = vm.createContext({
  URL,
  URLSearchParams,
  Date,
  location: new URL("https://www.reddit.com/"),
});
context.chrome = { runtime: { getURL: (name) => "chrome-extension://fixture/" + name } };
for (const file of ["common/preferences.js", "common/elements.js", "reader/reddit.js"])
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
const { defaults, formatTime, chord, reddit, safeUrl } = context.Desk;
test("dates reflect calendar days across midnight and retain absolute hover text", () => {
  const now = new Date(2026, 11, 2, 15, 0);
  const cases = [
    [new Date(2026, 11, 2, 14, 59, 59), "Just now"],
    [new Date(2026, 11, 2, 14, 55), "5 mins ago"],
    [new Date(2026, 11, 2, 13), "2 hours ago"],
    [new Date(2026, 11, 2, 8), "Today · 08:00"],
    [new Date(2026, 11, 1, 23, 50), "Yesterday · 23:50"],
    [new Date(2026, 10, 27, 10), "5 days ago · 10:00"],
  ];
  for (const [date, label] of cases) {
    const actual = formatTime(date, "relative", false, now);
    assert.equal(actual.label, label);
    assert.ok(actual.title.includes("2026"));
  }
  assert.match(
    formatTime(new Date(2025, 11, 31), "standard", false, new Date(2026, 0, 1)).label,
    /2025/,
  );
  assert.equal(formatTime(null, "standard").label, "");
  assert.equal(formatTime("bad", "standard").label, "");
});
test("same Reddit gallery file appears once, in order, across original and slugged preview URLs", () => {
  const ids = ["t0shyvyynr3i1", "2cg93vyynr3i1", "eh964vyynr3i1", "yrjdfvyynr3i1"];
  const variants = [
    ...ids.map((id) => ({
      url: "https://preview.redd.it/post-title-v0-" + id + ".jpeg?width=320&amp;auto=webp",
    })),
    ...ids.map((id) => ({ url: "https://i.redd.it/" + id + ".jpg" })),
  ];
  assert.deepEqual(
    Array.from(reddit.uniqueMedia(variants), (m) => m.url),
    ids.map((id) => "https://i.redd.it/" + id + ".jpg"),
  );
  assert.equal(reddit.mediaKind("https://external-preview.redd.it/sample.gif?auto=webp"), "gif");
  assert.equal(reddit.mediaKind("https://i.redd.it/sample.gif"), "gif");
  assert.equal(reddit.mediaKind("https://preview.redd.it/sample.png"), "image");
  assert.equal(safeUrl("javascript:alert(1)"), "");
});
test("reader defaults, keyboard chords, and same-origin listing paths", () => {
  assert.ok(defaults.collapseImages && defaults.hideGifs && defaults.replaceIcon);
  assert.equal(chord({ key: "O", altKey: true, shiftKey: true }), "Alt+Shift+O");
  assert.equal(reddit.listingURL("/").pathname, "/.json");
  const u = reddit.listingURL("/r/test/top/?t=week", { after: "t3_123" });
  assert.equal(u.pathname, "/r/test/top.json");
  assert.equal(u.searchParams.get("after"), "t3_123");
  assert.equal(u.searchParams.get("t"), "week");
  assert.throws(() => reddit.listingURL("https://example.org/"));
});
test("discussion replies and deferred children retain their parent", () => {
  const root = {
    kind: "t1",
    data: {
      name: "t1_a",
      score: 2,
      likes: true,
      replies: {
        data: {
          children: [
            { kind: "t1", data: { name: "t1_b", score_hidden: true, likes: false } },
            { kind: "more", data: { children: ["later"] } },
          ],
        },
      },
    },
  };
  const tree = reddit.commentsFrom([root]);
  assert.equal(tree.children[0].children[0].vote, -1);
  assert.equal(tree.children[0].children[0].score, null);
  assert.equal(tree.children[0].more[0], "later");
});
test("manifest contains only Reddit matches and every entry point exists", () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.deepEqual(m.permissions, ["storage"]);
  assert.equal(m.version, "0.1.1");
  const files = [
    ...Object.values(m.icons),
    m.options_ui.page,
    m.action.default_popup,
    m.background.service_worker,
  ];
  for (const script of m.content_scripts) {
    assert.ok(script.matches.every((s) => /^https:\/\/(?:www\.)?reddit\.com\//.test(s)));
    files.push(...(script.js || []), ...(script.css || []));
  }
  for (const f of files) assert.ok(fs.existsSync(path.join(root, f)), f);
});
