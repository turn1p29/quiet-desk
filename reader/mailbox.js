(() => {
  const { el, button, link, icon, avatar, time, reddit } = Desk;
  const periods = {
    hour: "This hour",
    day: "Today",
    week: "This week",
    month: "This month",
    year: "This year",
    all: "All time",
  };
  const sorts = ["Best", "Hot", "New", "Top", "Rising"];
  function mailbox(app, box) {
    const path = location.pathname;
    const sub = path.match(/^\/r\/([\w]+)(?:\/|$)/i)?.[1] || "";
    const popular = /^(popular|all)$/i.test(sub);
    const community = sub && !popular ? sub : "";
    const about = !!community && /\/about\/?$/.test(path);
    const search = /(^|\/)search\/?$/.test(path);
    const searchType = search && new URL(location.href).searchParams.get("type");
    const thread = /\/comments\/[\w]+/.test(path);
    const home = !sub && /^\/(?:(?:hot|new|top|best|rising)\/?)?$/.test(path);
    const nativeFeedTab = (type) => document.getElementById("feed-tab-" + type);
    let following =
      nativeFeedTab("following")?.getAttribute("aria-selected") === "true" ||
      (home && new URL(location.href).searchParams.get("feed") === "following");
    let nativeFeed = false;
    const sort = path.match(/\/(best|hot|new|top|rising)\/?$/i)?.[1] || (home ? "best" : "hot");
    const title = popular
      ? sub[0].toUpperCase() + sub.slice(1)
      : /\/saved\/?$/.test(path)
        ? "Saved"
        : /^\/(?:message|notifications)/.test(path)
          ? path.startsWith("/notifications")
            ? "Notifications"
            : "Messages"
          : /^\/(user|u)\//.test(path)
            ? /\/submitted\/?$/.test(path)
              ? "Your posts"
              : "u/" + path.split("/")[2]
            : search
              ? "Search results"
              : "Inbox";
    let items = [],
      after = "",
      nativePaging = false,
      busy = false,
      loaded = false,
      notice = "",
      disposed = false,
      expandedGroup = new Set(),
      info = {},
      rules = [],
      revision = 0;
    const notifications = /^\/notifications\/?$/.test(path);
    let authoritative = false;
    function nativeItems() {
      if (searchType === "sr" || searchType === "communities" || searchType === "comment" || searchType === "comments") {
        const communities = ["sr", "communities"].includes(searchType);
        const results = new Map();
        for (const a of document.querySelectorAll("main a[href]")) {
          const url = new URL(a.href, location.href);
          if (url.origin !== location.origin) continue;
          const match = communities
            ? url.pathname.match(/^\/r\/(\w+)\/?$/i)
            : url.pathname.match(/\/comments\/\w+\/[^/]+\/([a-z0-9]+)\/?$/i);
          if (!match || results.has(match[1])) continue;
          const card = a.closest('article,li,[data-testid*="unit"]') || a.parentElement;
          const text = card.innerText.trim() || a.textContent.trim();
          const entry = reddit.fromJSON({
            id: match[1], title: communities ? "r/" + match[1] : text.split("\n").filter(Boolean).at(-1),
            author: communities ? "r/" + match[1] : card.querySelector('a[href*="/user/"],a[href*="/u/"]')?.textContent.trim(),
            permalink: url.pathname, body: text,
          }, communities ? "t5" : "t1");
          entry.searchDestination = true;
          entry.native = a;
          results.set(match[1], entry);
        }
        return [...results.values()];
      }
      if (notifications) return reddit.posts(document).filter((n) => n.notification);
      if (location.pathname !== path) return [];
      if (title === "Saved")
        return reddit
          .posts(document)
          .filter((n) => n.native?.closest('[data-testid="saved-feed"],[page-type="saved"]'));
      if (path.startsWith("/user/") || path.startsWith("/u/")) {
        return reddit
          .posts(document)
          .filter((n) => n.author.toLowerCase() === path.split("/")[2].toLowerCase());
      }
      return reddit.posts(document);
    }
    const list = el("div", { class: "rows" });
    const heading = el("div", { class: "list-heading" });
    const top = el("div", { class: "community-banner" });
    const nativeSnapshots = new Map();
    box.append(top, heading, list);
    const route = (suffix = "") => (sub ? "/r/" + sub : "") + "/" + suffix;
    const selected = () => app.thread.selected?.id;
    function isRead(id) {
      return app.read[id] ?? app.prefs.allRead;
    }
    function read(id, value) {
      app.read[id] = value;
      return Desk.save({ ["read." + id]: value });
    }
    function select(item, mark = true) {
      if (item.communityResult || item.searchDestination) {
        location.assign(item.url);
        return;
      }
      if (mark) read(item.id, true);
      if (item.notification) {
        location.assign(item.url);
        return;
      }
      app.thread.open(item);
      drawRows();
      app.controls();
    }
    function groupOf(stamp) {
      if (!stamp) return "";
      const now = new Date(),
        d = new Date(stamp);
      const day = (x) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
      const gap = (day(now) - day(d)) / 86400000;
      return gap <= 0
        ? "Today"
        : gap === 1
          ? "Yesterday"
          : gap < 7
            ? "This week"
            : gap < 14
              ? "Last week"
              : "Older";
    }
    function row(item) {
      const picked = item.id === selected(),
        readFlag = isRead(item.id);
      const media = item.media[0]?.kind;
      const sample =
        item.flair ||
        item.text.trim().replace(/\s+/g, " ") ||
        (media ? (media === "video" ? "Video attached" : "Image attached") : "");
      const row = el(
        "div",
        {
          class: "row " + (readFlag ? "read" : "unread") + (picked ? " selected" : ""),
          role: "button",
          tabindex: "0",
          "aria-current": picked ? "true" : null,
          onclick: () => select(item),
          onkeydown: (event) => {
            if (event.target === row && ["Enter", " "].includes(event.key)) {
              event.preventDefault();
              select(item);
            }
          },
        },
        avatar(item.author),
        el(
          "div",
          { class: "row-lines" },
          el(
            "div",
            { class: "line" },
            el("span", { class: "sender" }, item.author),
            el("span", { class: "space" }),
            item.ad && el("small", { class: "ad" }, "Ad"),
            media && icon(media === "video" ? "play16" : "attach16", 16),
          ),
          el(
            "div",
            { class: "line" },
            el("span", { class: "row-subject" }, item.title),
            time(item.stamp, app.prefs),
          ),
          el("div", { class: "preview" }, [item.sub, sample].filter(Boolean).join(" · ")),
        ),
      );
      const toggle = button(
        readFlag ? "Mark unread" : "Mark read",
        readFlag ? "unread" : "read",
        (event) => {
          event.stopPropagation();
          read(item.id, !readFlag);
          drawRows();
          app.folders();
        },
        { onlyIcon: true, class: "row-action", size: 15 },
      );
      row.querySelector(".line").append(toggle);
      return row;
    }
    function drawRows() {
      if (disposed || about) return;
      const parts = [];
      let last;
      for (const item of items) {
        const group = !community && !popular && !app.user?.name ? groupOf(item.stamp) : "";
        if (group && group !== last)
          parts.push(
            button(
              group,
              expandedGroup.has(group) ? "chevron" : "chevronDown",
              () => {
                expandedGroup.has(group) ? expandedGroup.delete(group) : expandedGroup.add(group);
                drawRows();
              },
              { class: "group", size: 12, "aria-expanded": String(!expandedGroup.has(group)) },
            ),
          );
        last = group;
        if (!expandedGroup.has(group)) parts.push(row(item));
      }
      if (notice)
        parts.push(
          el(
            "div",
            { class: "list-status", role: "status" },
            notice,
            button("Retry", "refresh", () => load(!items.length)),
          ),
        );
      else if (!parts.length)
        parts.push(
          el(
            "div",
            { class: "list-status", role: "status" },
            busy
              ? "Loading posts…"
              : loaded
                ? notifications
                  ? "No notifications to display."
                  : "No items in this folder."
                : "Loading…",
          ),
        );
      if ((after || nativePaging) && !notice)
        parts.push(
          button(
            busy ? "Loading more posts…" : "Load more posts",
            "chevronDown",
            () => load(false),
            { class: "more-posts", disabled: busy },
          ),
        );
      list.replaceChildren(...parts);
    }
    function sortMenu(anchor) {
      const menu = el(
        "div",
        { class: "sort-menu pop", role: "menu", "aria-label": "Sort by" },
        el("strong", {}, "Sort by"),
      );
      function option(label, checked, url) {
        menu.append(
          el(
            "a",
            { href: url, role: "menuitemradio", "aria-checked": String(checked) },
            checked ? icon("check") : el("span", { class: "check-gap" }),
            label,
          ),
        );
      }
      if (search) {
        const active = new URL(location.href).searchParams.get("sort") || "relevance";
        for (const key of ["relevance", "hot", "top", "new", "comments"]) {
          const url = new URL(location.href);
          url.searchParams.set("sort", key);
          option(key[0].toUpperCase() + key.slice(1), key === active, url.href);
        }
      } else {
        for (const label of sorts) {
          const key = label.toLowerCase();
          option(label, sort === key, route(key + "/"));
        }
        if (sort === "top") {
          menu.append(el("hr"), el("strong", {}, "Time range"));
          const period = new URL(location.href).searchParams.get("t") || "all";
          for (const [key, label] of Object.entries(periods))
            option(label, key === period, route("top/?t=" + key));
        }
      }
      app.pop(anchor, menu);
      (menu.querySelector('[aria-checked="true"]') || menu.querySelector("a"))?.focus();
    }
    function header() {
      top.hidden = !community;
      if (community) {
        const joined =
          info.user_is_subscriber ?? !!document.querySelector("shreddit-join-button[subscribed]");
        top.replaceChildren(
          avatar(community, 40),
          el(
            "div",
            { class: "community-name" },
            el("strong", {}, "r/" + community),
            el("small", {}, info.title || ""),
          ),
          el("span", { class: "space" }),
          button(joined ? "Joined" : "Join", joined ? "check" : "add", () => membership(joined), {
            "aria-label": (joined ? "Joined: r/" : "Join: r/") + community,
          }),
        );
      }
      const left = el("div", { class: "list-tabs" });
      if (community && !thread && !search) {
        left.append(
          link("Feed", route(), null, { class: !about ? "active" : "" }),
          link("About", route("about/"), null, { class: about ? "active" : "" }),
        );
      } else if (home && (app.user?.name || nativeFeedTab("following"))) {
        for (const [key, label] of [
          ["for-you", "For You"],
          ["following", "Following"],
        ]) {
          const native = nativeFeedTab(key);
          left.append(
            link(label, key === "following" ? "/?feed=following" : "/", null, {
              class: (key === "following") === following ? "active" : "",
              onclick: native
                ? (e) => {
                    e.preventDefault();
                    if (following === (key === "following")) return;
                    nativeFeed = true;
                    authoritative = false;
                    following = key === "following";
                    revision++;
                    busy = false;
                    after = "";
                    notice = "";
                    items = [];
                    nativeSnapshots.clear();
                    app.thread.close();
                    app.controls();
                    native.click();
                    header();
                    drawRows();
                  }
                : null,
            }),
          );
        }
      } else left.append(el("strong", {}, title));
      const sortEnabled = !about && (sub || home || search) && !thread;
      heading.replaceChildren(
        left,
        el("span", { class: "space" }),
        button("Refresh", "refresh", refresh, { onlyIcon: true }),
        button("Sort posts", sortEnabled ? "sort" : "filter", (e) => sortMenu(e.currentTarget), {
          onlyIcon: true,
          disabled: !sortEnabled,
        }),
      );
      if (about) {
        const summary =
          info.public_description ||
          document.querySelector("shreddit-subreddit-header")?.getAttribute("description");
        const blocks = [
          el("h3", {}, "About r/" + community),
          summary && el("p", {}, summary),
          info.subscribers != null &&
            el("p", {}, Number(info.subscribers).toLocaleString() + " members"),
        ];
        for (const rule of rules)
          blocks.push(
            el(
              "details",
              {},
              el("summary", {}, rule.short_name),
              el("p", {}, rule.description || ""),
            ),
          );
        for (const rule of document.querySelectorAll("shreddit-subreddit-rules details"))
          if (!rules.length)
            blocks.push(
              el(
                "details",
                {},
                el("summary", {}, rule.querySelector("summary")?.textContent),
                el("p", {}, rule.querySelector("p")?.textContent),
              ),
            );
        list.replaceChildren(el("div", { class: "about" }, blocks));
      }
    }
    async function membership(joined) {
      const account = await app.account();
      const dialog = el("dialog", {
        class: "dialog",
        "aria-label": (joined ? "Leave r/" : "Join r/") + community,
      });
      const close = () => {
        dialog.close();
        dialog.remove();
      };
      dialog.addEventListener("close", () => dialog.remove(), { once: true });
      const error = el("p", { role: "alert", class: "error" });
      const submit = button(
        joined ? "Leave" : "Join",
        null,
        async () => {
          submit.disabled = true;
          try {
            const control = document.querySelector("shreddit-join-button");
            const native = control?.shadowRoot?.querySelector("button");
            if (native) {
              control.setAttribute("suppress-community-guide", "");
              native.click();
              let confirmed = false;
              for (let i = 0; i < 24; i++) {
                await new Promise((r) => setTimeout(r, 125));
                const actual =
                  native.getAttribute("aria-pressed") === "true" ||
                  /^joined$/i.test(native.textContent.trim()) ||
                  control.hasAttribute("subscribed");
                if (actual !== joined) {
                  confirmed = true;
                  break;
                }
              }
              if (!confirmed) throw Error("Reddit did not confirm the membership change.");
            } else
              await reddit.action(
                "subscribe",
                { action: joined ? "unsub" : "sub", sr_name: community },
                account,
              );
            info.user_is_subscriber = !joined;
            app.membership(community, !joined);
            header();
            close();
          } catch (e) {
            error.textContent = e.message;
            submit.disabled = false;
          }
        },
        { class: "primary" },
      );
      dialog.append(
        el("h2", {}, (joined ? "Leave r/" : "Join r/") + community + "?"),
        el(
          "p",
          {},
          account.name || reddit.signedIn()
            ? joined
              ? "Remove this community from your folders."
              : "Add this community to your folders."
            : "Sign in to Reddit to manage your communities.",
        ),
        error,
        el(
          "div",
          { class: "actions" },
          button("Cancel", null, close),
          account.name || reddit.signedIn()
            ? submit
            : link("Sign in to Reddit", reddit.loginUrl(), "person"),
        ),
      );
      app.shadow.append(dialog);
      dialog.showModal();
    }
    function merge(incoming) {
      const index = new Map(items.map((item) => [item.id, item]));
      for (const item of incoming) index.set(item.id, { ...index.get(item.id), ...item });
      items = [...index.values()];
    }
    function syncNative() {
      if (about || disposed || authoritative || (busy && !nativePaging && !notifications)) return;
      if (following && !nativeFeedTab("following")) return;
      const dom = nativeItems();
      if (notifications) {
        if (
          dom.length !== items.length ||
          dom.some((n, i) => n.id !== items[i].id || n.title !== items[i].title)
        ) {
          items = dom;
          drawRows();
          app.folders();
        }
        return;
      }
      const changed = dom.filter((n) => {
        const signature = [n.title, n.text, n.media.length, n.flair, n.stamp].join("\n");
        if (nativeSnapshots.get(n.id) === signature) return false;
        nativeSnapshots.set(n.id, signature);
        return true;
      });
      if (changed.length) {
        if (nativeFeed) items = dom;
        else merge(changed);
        if (search && !after) nativePaging = true;
        notice = "";
        drawRows();
        app.folders();
      }
    }
    async function load(reset = true) {
      if (disposed || about || (busy && !reset)) return;
      const token = ++revision;
      busy = true;
      notice = "";
      if (reset) {
        after = "";
        nativePaging = false;
        authoritative = false;
        items =
          (!thread && !home && !notifications) || (following && !nativeFeedTab("following"))
            ? []
            : nativeItems();
        if (thread) items = items.slice(0, 1);
      }
      drawRows();
      app.folders();
      if (thread && items.length && !selected()) select(items[0]);
      try {
        if (!reset && nativePaging && !after) {
          const previous = items.length;
          const last = items.findLast((n) => n.native?.isConnected);
          const nextPage = search && document.querySelector('main faceplate-partial[src*="cursor"],main [data-testid="feed-pagination"]');
          (nextPage || last?.native)?.scrollIntoView({ block: "start", behavior: "instant" });
          for (let i = 0; i < 16 && previous === items.length; i++) {
            await new Promise((r) => setTimeout(r, 180));
            if (disposed || token !== revision) return;
            syncNative();
          }
          nativePaging = items.length > previous;
          return;
        }
        if ((thread && items.length) || nativeFeed) return;
        let feed = location.href;
        if (searchType === "sr" || searchType === "communities") {
          const url = new URL("/subreddits/search/", location.origin);
          url.searchParams.set("q", new URL(location.href).searchParams.get("q") || "");
          feed = url.href;
        }
        if (following) {
          if (nativeFeedTab("following")) return;
          const subs = await reddit.json("/subreddits/mine/subscriber.json?limit=100");
          const names = reddit
            .list(subs)
            .map((t) => t.data.display_name)
            .filter((n) => /^\w+$/.test(n));
          if (!names.length) return;
          feed = "/r/" + names.join("+") + "/hot/";
        }
        if (notifications) return;
        if (searchType === "comments" || searchType === "comment") {
          items = nativeItems();
          nativePaging = items.length > 0;
          return;
        }
        const payload = await reddit.json(
          reddit.listingURL(feed, { limit: "50", after: reset ? "" : after }),
        );
        if (token !== revision || disposed) return;
        const listing = Array.isArray(payload) ? payload[0] : payload;
        if (!Array.isArray(listing?.data?.children)) throw Error("Reddit did not return a feed.");
        const incoming = reddit
          .list(listing)
          .filter((t) => ["t3", "t1", "t4", "t5"].includes(t.kind))
          .map((t) => {
            const item = reddit.fromJSON(t.data, t.kind);
            if (t.kind === "t5") {
              item.communityResult = true;
              item.author = "r/" + t.data.display_name;
              item.title = t.data.title || item.author;
              item.text = t.data.public_description || "";
              item.url = new URL("/r/" + t.data.display_name + "/", location.origin).href;
            }
            if (!item.title) item.title = item.text.split("\n")[0];
            if (!item.url && t.kind === "t4")
              item.url = location.origin + "/message/messages/" + t.data.id;
            return item;
          });
        if (reset) {
          const source = nativeItems();
          const lookup = new Map(source.map((n) => [n.id, n.native]));
          const positions = new Map(incoming.map((n, i) => [n.id, i]));
          // Keep inline ads beside a post that Reddit returned for this feed.
          const ads = new Map();
          if (home || community || popular) {
            let nextIndex;
            for (let i = source.length - 1; i >= 0; i--) {
              const entry = source[i];
              if (positions.has(entry.id)) nextIndex = positions.get(entry.id);
              else if (entry.ad && nextIndex !== undefined) {
                if (!ads.has(nextIndex)) ads.set(nextIndex, []);
                ads.get(nextIndex).unshift(entry);
              }
            }
          }
          items = incoming.flatMap((n, i) => [
            ...(ads.get(i) || []),
            { ...n, native: lookup.get(n.id) },
          ]);
        } else merge(incoming);
        authoritative = true;
        after = listing.data.after || "";
        if (thread && items.length && !selected()) select(items[0]);
      } catch (e) {
        if (!disposed && token === revision) {
          if (reset && !items.length && !following) items = nativeItems();
          if (!items.length || !reset) notice = e.message;
          else
            nativePaging =
              !thread &&
              items.some((n) => n.native) &&
              (search || items.length >= 10 ||
                !!document.querySelector(
                  'faceplate-partial[src*="cursor"],[data-testid="feed-pagination"]',
                ));
        }
      } finally {
        if (token === revision && !disposed) {
          loaded = true;
          busy = false;
          drawRows();
          app.folders();
        }
      }
    }
    async function context() {
      if (!community) return;
      const tasks = [reddit.json(route("about.json"))];
      if (about) tasks.push(reddit.json(route("about/rules.json")));
      const [aboutData, ruleData] = await Promise.allSettled(tasks);
      if (disposed) return;
      info = { ...aboutData.value?.data, ...info };
      rules = ruleData?.value?.rules || [];
      header();
    }
    function refresh() {
      if (about) context();
      else load(true);
    }
    list.onscroll = () => {
      if (
        (after || nativePaging) &&
        !busy &&
        !notice &&
        list.scrollTop + list.clientHeight >= list.scrollHeight - 60
      )
        load(false);
    };
    return {
      get sub() {
        return community;
      },
      get title() {
        return title;
      },
      get unread() {
        return items.filter((n) => !isRead(n.id)).length;
      },
      get home() {
        return home;
      },
      start() {
        header();
        context();
        if (!about) load();
      },
      syncNative,
      draw() {
        header();
        drawRows();
      },
      dispose() {
        disposed = true;
        revision++;
      },
      next(delta) {
        const index = items.findIndex((n) => n.id === selected());
        const item = items[Math.max(0, Math.min(items.length - 1, index + delta))];
        if (item) select(item);
      },
      markAll() {
        const patch = {};
        for (const item of items) {
          app.read[item.id] = true;
          patch["read." + item.id] = true;
        }
        Desk.save(patch);
        drawRows();
        app.folders();
      },
      toggleRead() {
        if (selected()) {
          read(selected(), !isRead(selected()));
          drawRows();
          app.folders();
        }
      },
    };
  }
  Desk.mailbox = mailbox;
})();
