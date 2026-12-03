(() => {
  const { el, button, icon, avatar, link, asset, reddit } = Desk;
  const supported = () =>
    /^\/(?:(?:r\/[\w+]+|user\/[\w-]+|u\/[\w-]+|comments\/\w+|search|notifications|message|best|hot|top|new|rising|popular)(?:\/.*)?|)?$/.test(
      location.pathname,
    ) && !/\/(?:submit|mod|wiki)(?:\/|$)|\.json\/?$/.test(location.pathname);
  const accessGate = () =>
    /prove your humanity|you.ve been blocked by network security|verify you are human/i.test(
      document.title + " " + (document.querySelector("main h1,body h1")?.textContent || ""),
    );
  if (!supported() || accessGate()) {
    globalThis.releaseDeskCover?.();
    return;
  }
  let app,
    observer,
    timer,
    cleanup,
    sessionRequest,
    prefs,
    readState = {},
    activeMenu,
    menuTrigger,
    folderOverride = false,
    original = false,
    previousURL = location.href;
  let recent = [];
  const subscriptions = new Set(),
    closedGroups = new Set();
  let knownUser = null,
    tab = "Home",
    searchSeq = 0,
    observedTitle,
    favicon,
    oldIcons = [],
    muted = [];
  const host = el("div", { id: "quiet-desk" });
  const shadow = host.attachShadow({ mode: "open" });
  const sheet = el("link", { rel: "stylesheet", href: chrome.runtime.getURL("reader/inbox.css") });
  shadow.append(sheet);
  function connected() {
    try {
      return !!chrome.runtime.id;
    } catch {
      return false;
    }
  }
  function validApp(candidate) {
    return app === candidate && connected();
  }
  function closeMenu(focus = false) {
    activeMenu?.remove();
    activeMenu = null;
    if (focus && menuTrigger?.isConnected) menuTrigger.focus();
    menuTrigger = null;
  }
  function pop(anchor, content, right = false) {
    if (menuTrigger === anchor && activeMenu) {
      closeMenu();
      return;
    }
    closeMenu();
    activeMenu = content;
    menuTrigger = anchor;
    shadow.append(content);
    const rect = anchor.getBoundingClientRect(),
      w = content.getBoundingClientRect().width;
    content.style.left =
      Math.max(4, Math.min(innerWidth - w - 4, right ? rect.right - w : rect.left)) + "px";
    content.style.top =
      Math.min(rect.bottom + 3, Math.max(4, innerHeight - content.offsetHeight - 5)) + "px";
    content.onkeydown = (e) => {
      if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
      const buttons = [...content.querySelectorAll("a[href],button:not(:disabled)")];
      if (!buttons.length) return;
      e.preventDefault();
      e.stopPropagation();
      const index = buttons.indexOf(shadow.activeElement);
      buttons[
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? buttons.length - 1
            : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
      ].focus();
    };
  }
  function setOriginal(value) {
    original = value;
    sessionStorage.setItem("quietDesk.original", value ? location.pathname + location.search : "");
    update();
  }
  function goOriginal(url) {
    const u = new URL(url, location.origin);
    if (u.origin !== location.origin) {
      window.open(u.href, "_blank", "noopener");
      return;
    }
    if (u.pathname + u.search === location.pathname + location.search) setOriginal(true);
    else {
      sessionStorage.setItem("quietDesk.original", u.pathname + u.search);
      location.assign(u.href);
    }
  }
  function originalLink(label, url, symbol) {
    if (!url) return null;
    return link(label, url, symbol, {
      class: "original-link",
      title: label || "Open original post",
      "aria-label": label || "Open original post",
      onclick: (e) => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
          e.preventDefault();
          goOriginal(url);
        }
      },
    });
  }
  function identity(active) {
    if (active && observedTitle === undefined) observedTitle = document.title;
    if (active) document.title = prefs.tabTitleReddit || Desk.defaults.tabTitleReddit;
    else if (observedTitle !== undefined) {
      document.title = observedTitle;
      observedTitle = undefined;
    }
    if (active && prefs.replaceIcon) {
      if (!favicon) {
        favicon = el("link", { rel: "icon", href: asset("32.png"), type: "image/png" });
      }
      for (const node of document.querySelectorAll('link[rel~="icon"]'))
        if (node !== favicon) {
          oldIcons.push([node, node.rel]);
          node.rel = "quiet-desk-original-icon";
        }
      if (!favicon.isConnected) document.head?.append(favicon);
    } else {
      favicon?.remove();
      favicon = null;
      for (const [node, rel] of oldIcons) node.rel = rel;
      oldIcons = [];
    }
  }
  function tearDown() {
    observer?.disconnect();
    observer = null;
    clearTimeout(timer);
    timer = null;
    cleanup?.();
    cleanup = null;
    if (app) {
      app.box.dispose();
      app.thread.dispose();
      app = null;
    }
    closeMenu();
    shadow.replaceChildren(sheet);
    host.remove();
    for (const [node, inert] of muted) node.inert = inert;
    muted = [];
    identity(false);
    document.documentElement.classList.remove("quiet-desk-mounted");
  }
  function showNotice() {
    shadow.replaceChildren(
      sheet,
      el(
        "aside",
        { class: "notice" },
        icon("mail"),
        el("strong", {}, "Original view"),
        button("Resume inbox view", null, () => setOriginal(false), { class: "primary" }),
        button("Dismiss", "close", () => host.remove(), { onlyIcon: true }),
      ),
    );
    host.className = "notice-host";
    document.body.append(host);
  }
  function account() {
    if (!sessionRequest)
      sessionRequest = reddit
        .me()
        .then((data) => {
          knownUser = data;
          return data;
        })
        .catch(() => {
          sessionRequest = null;
          return knownUser || {};
        });
    return sessionRequest;
  }
  function mount() {
    host.className = "reader-host";
    document.body.append(host);
    let folders, tools, rail, header, work, list, pane, shell, searchBox, searchTimer;
    const localApp = {
      shadow,
      pop,
      goOriginal,
      originalLink,
      account,
      get prefs() {
        return prefs;
      },
      get user() {
        return knownUser;
      },
      get read() {
        return readState;
      },
      membership(name, joined) {
        joined ? subscriptions.add(name) : subscriptions.delete(name);
        drawFolders();
      },
      folders: drawFolders,
      controls: drawControls,
    };
    app = localApp;
    function tabs() {
      return el(
        "nav",
        { class: "tabs", role: "tablist" },
        button("Folder pane", "menu", toggleFolders, { onlyIcon: true }),
        ...["Home", "View"].map((name) =>
          button(
            name,
            null,
            () => {
              tab = name;
              closeMenu();
              drawControls();
            },
            { role: "tab", "aria-selected": String(name === tab) },
          ),
        ),
      );
    }
    function toggleFolders() {
      if (innerWidth <= 1100) {
        folderOverride = !folderOverride;
        shell.classList.toggle("folders-open", folderOverride);
      } else Desk.save({ collapseNavigation: !prefs.collapseNavigation });
    }
    function drawControls() {
      const conversation = localApp.thread?.selected,
        bar = el("div", { class: "ribbon" });
      const ribbonButton = (label, name, handler, options) => button(label, name, handler, options);
      if (tab === "Home") {
        bar.append(
          button(
            "New post",
            "compose",
            () => goOriginal((localApp.box?.sub ? "/r/" + localApp.box.sub : "") + "/submit/"),
            { class: "primary new-post" },
          ),
          el("i", { class: "divider" }),
        );
        for (const group of [
          [
            ["Archive", "archive"],
            ["Sweep", "sweep"],
            ["Move to", "moveTo"],
          ],
          [
            ["Categorize", "categorize"],
            ["Flag", "flag"],
            ["Snooze", "snooze"],
          ],
        ]) {
          bar.append(
            el(
              "div",
              { class: "placeholders" },
              group.map(([label, key]) =>
                button(label, key, null, { onlyIcon: true, disabled: true, class: key }),
              ),
            ),
          );
        }
        bar.append(
          el("i", { class: "divider" }),
          ribbonButton("Open thread", "thread", () => location.assign(conversation.url), {
            class: "reduce",
            disabled: !conversation,
          }),
          ribbonButton("Open original", "external", () => goOriginal(conversation.url), {
            class: "reduce",
            disabled: !conversation,
          }),
          el("i", { class: "divider" }),
          ribbonButton("Mark listed as read", "readMultiple", () => localApp.box.markAll(), {
            class: "reduce",
          }),
          ribbonButton("Read / Unread", "unread", () => localApp.box.toggleRead(), {
            class: "reduce",
            disabled: !conversation,
          }),
        );
      } else {
        for (const [label, key, symbol, invert] of [
          ["Folder pane", "collapseNavigation", "panel", true],
          ["Compact density", "compact", "density"],
          [prefs.collapseImages ? "Images hidden" : "Images shown", "collapseImages", "image"],
          [prefs.hideGifs ? "GIFs hidden" : "GIFs shown", "hideGifs", "gif"],
        ]) {
          bar.append(
            button(label, symbol, () => Desk.save({ [key]: !prefs[key] }), {
              "aria-pressed": String(invert ? !prefs[key] : prefs[key]),
            }),
          );
        }
        const format = el(
          "select",
          {
            "aria-label": "Date format",
            onchange: (e) => Desk.save({ dateFormat: e.target.value }),
          },
          el("option", { value: "standard" }, "Day and time"),
          el("option", { value: "relative" }, "Relative time"),
        );
        format.value = prefs.dateFormat;
        bar.append(
          el("label", { class: "format" }, "Date format ", format),
          el("small", {}, "Settings stay on this device. More options in the extension popup."),
        );
      }
      tools.replaceChildren(tabs(), bar);
    }
    function destinations() {
      const user = knownUser?.name;
      return [
        ["Inbox", "inbox", "/"],
        ["Popular", "popular", "/r/popular/"],
        ...(user
          ? [
              ["Saved", "bookmark", "/user/" + encodeURIComponent(user) + "/saved/"],
              ["Your posts", "person", "/user/" + encodeURIComponent(user) + "/submitted/"],
              ["Notifications", "notifications", "/notifications/"],
            ]
          : []),
      ];
    }
    function drawFolders() {
      if (!folders || !localApp.box) return;
      const entries = destinations(),
        box = localApp.box;
      function navEntry([label, symbol, url], small = false) {
        const current =
          label === "Inbox"
            ? box.home
            : location.pathname.toLowerCase().startsWith(url.toLowerCase());
        return el(
          "a",
          {
            class: "folder" + (current ? " active" : ""),
            href: url,
            title: label,
            "aria-label": label,
            "aria-current": current ? "page" : null,
          },
          icon(symbol, small ? 20 : 18),
          small ? null : label,
          !small && label === "Inbox" && box.unread > 0 ? el("b", {}, String(box.unread)) : null,
        );
      }
      rail.replaceChildren(...entries.map((e) => navEntry(e, true)));
      folders.replaceChildren();
      const namesInSidebar = (selector) =>
        Array.from(document.querySelectorAll(selector)).flatMap((section) =>
          Array.from(
            section.querySelectorAll('a[href*="/r/"]'),
            (a) => a.pathname.match(/^\/r\/(\w+)\/?$/i)?.[1],
          ).filter(Boolean),
        );
      const recentNames = new Set([
        ...recent,
        ...namesInSidebar(
          'shreddit-recent-pages,[id*="recent-communities"],[aria-label="Recent" i]',
        ),
      ]);
      const communityNames = new Set([
        ...subscriptions,
        ...namesInSidebar(
          '[id="communities_section"],[aria-label="Communities" i],shreddit-subscribed-communities',
        ),
      ]);
      for (const [group, links] of [
        ["Favourites", entries.slice(0, 1)],
        ["Reddit", entries.slice(1)],
      ]) {
        folders.append(
          button(
            group,
            closedGroups.has(group) ? "chevron" : "chevronDown",
            () => {
              closedGroups.has(group) ? closedGroups.delete(group) : closedGroups.add(group);
              drawFolders();
            },
            { class: "folder-name", size: 12, "aria-expanded": String(!closedGroups.has(group)) },
          ),
        );
        if (closedGroups.has(group)) continue;
        folders.append(...links.map((e) => navEntry(e)));
        if (group === "Reddit")
          for (const [name, names] of [
            ["Recent", recentNames],
            ["Communities", communityNames],
          ]) {
            const branch = el("div", { class: "subfolders" });
            branch.append(
              button(
                name,
                closedGroups.has(name) ? "chevron" : "chevronDown",
                () => {
                  closedGroups.has(name) ? closedGroups.delete(name) : closedGroups.add(name);
                  drawFolders();
                },
                {
                  class: "folder-name",
                  size: 12,
                  "aria-expanded": String(!closedGroups.has(name)),
                },
              ),
            );
            if (!closedGroups.has(name))
              for (const sub of names)
                branch.append(navEntry(["r/" + sub, "folder", "/r/" + sub + "/"]));
            folders.append(branch);
          }
      }
    }
    function accountMenu(anchor) {
      const user = knownUser.name;
      const status = el("div", { role: "alert", class: "error" });
      const signOut = button("Sign out", null, async () => {
        signOut.disabled = true;
        try {
          await reddit.logout();
          location.reload();
        } catch (error) {
          status.textContent = error.message;
          signOut.disabled = false;
        }
      });
      const menu = el(
        "section",
        { class: "account-pop pop", role: "region", "aria-label": "Reddit account" },
        el("div", { class: "line" }, "Reddit", el("span", { class: "space" }), signOut),
        el(
          "div",
          { class: "account-info" },
          avatar(user, 64),
          el(
            "div",
            {},
            el("strong", {}, user),
            el("small", {}, "u/" + user),
            link("View profile", "/user/" + encodeURIComponent(user) + "/"),
          ),
        ),
        status,
      );
      pop(anchor, menu, true);
    }
    function drawHeader() {
      const sub = localApp.box?.sub;
      const scoped = el(
        "button",
        {
          type: "button",
          class: "scope",
          title: "Search all of Reddit",
          onclick: () => {
            scoped.remove();
            searchBox.placeholder = "Search";
            searchBox.focus();
          },
        },
        sub ? "r/" + sub + " ×" : "",
      );
      const searchURL = (query, type = "") => {
        const url = new URL(
          sub && scoped.isConnected ? "/r/" + sub + "/search/" : "/search/",
          location.origin,
        );
        url.searchParams.set("q", query);
        if (type) url.searchParams.set("type", type);
        if (sub && scoped.isConnected) url.searchParams.set("restrict_sr", "1");
        return url.href;
      };
      const find = async () => {
        const query = searchBox.value.trim(),
          seq = ++searchSeq;
        closeMenu();
        if (!query) return;
        const menu = el(
          "div",
          { class: "search-pop pop" },
          link("Search posts for “" + query + "”", searchURL(query, "link"), "search"),
          link("Search communities for “" + query + "”", searchURL(query, "communities"), "folder"),
          link("Search comments for “" + query + "”", searchURL(query, "comments"), "chat"),
        );
        if (/^(?:r\/)?[\w]{2,21}$/.test(query)) {
          const name = query.replace(/^r\//i, "");
          menu.append(link("r/" + name, "/r/" + name + "/", "folder"));
        }
        pop(searchBox, menu);
        if (menuTrigger === searchBox) searchBox.focus();
        try {
          const data = await reddit.json(
            "/subreddits/search.json?limit=6&q=" + encodeURIComponent(query),
          );
          if (seq !== searchSeq || activeMenu !== menu) return;
          for (const r of reddit.list(data)) {
            const name = r.data.display_name;
            if (
              /^\w+$/.test(name) &&
              !menu.textContent.toLowerCase().includes("r/" + name.toLowerCase())
            )
              menu.append(link("r/" + name, "/r/" + name + "/", "folder"));
          }
        } catch {}
      };
      searchBox = el("input", {
        type: "search",
        placeholder: sub ? "Search r/" + sub : "Search",
        "aria-label": "Search Reddit",
        autocomplete: "off",
        oninput: () => {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(find, 200);
        },
        onkeydown: (e) => {
          if (e.key === "ArrowDown" && activeMenu) {
            e.preventDefault();
            activeMenu.querySelector("a")?.focus();
          }
        },
      });
      const form = el(
        "form",
        {
          class: "search",
          onsubmit: (e) => {
            e.preventDefault();
            if (searchBox.value.trim()) location.assign(searchURL(searchBox.value.trim()));
          },
        },
        icon("search", 16),
        sub && scoped,
        searchBox,
        button("Search Reddit", "chevron", () => form.requestSubmit(), {
          onlyIcon: true,
          size: 14,
        }),
      );
      const user = knownUser?.name;
      header.replaceChildren(
        el(
          "a",
          { class: "brand", href: "/" },
          el("img", { src: asset("32.png"), width: 24, height: 24, alt: "" }),
          el("strong", {}, prefs.headerName || "Quiet Desk"),
        ),
        form,
        el("span", { class: "space" }),
        (user &&
          link("", "/notifications/", "notifications", {
            class: "top-icon",
            "aria-label": "Notifications",
            title: "Notifications",
          })) ||
          document.createTextNode(""),
        button(
          "View settings",
          "settings",
          () => {
            tab = "View";
            drawControls();
          },
          { onlyIcon: true, class: "top-icon" },
        ),
        button("Show original site", null, () => setOriginal(true), { class: "show-original" }),
        user
          ? button(user, "person", (e) => accountMenu(e.currentTarget), {
              class: "account",
              "aria-label": "Reddit account for " + user,
            })
          : link("Sign in", reddit.loginUrl(), "person", {
              class: "account",
              "aria-label": "Sign in to Reddit",
            }),
      );
    }
    shell = el("div", { class: "shell" });
    header = el("header", { class: "topbar" });
    rail = el("nav", { class: "rail", "aria-label": "Quick navigation" });
    tools = el("div", { class: "tools" });
    folders = el("nav", { class: "folders", "aria-label": "Folders" });
    list = el("section", { class: "inbox", "aria-label": "Post inbox" });
    pane = el("section", { class: "reading", "aria-label": "Reading pane" });
    work = el("div", { class: "workspace" }, folders, list, pane);
    shell.append(header, rail, el("main", {}, tools, work));
    shadow.append(shell);
    localApp.thread = Desk.discussion(localApp, pane);
    localApp.box = Desk.mailbox(localApp, list);
    localApp.refresh = () => {
      shell.classList.toggle("compact", prefs.compact);
      shell.classList.toggle("folders-off", prefs.collapseNavigation);
      drawHeader();
      drawControls();
      drawFolders();
      localApp.box.draw();
      localApp.thread.draw();
      identity(true);
    };
    localApp.refresh();
    localApp.box.start();
    document.documentElement.classList.add("quiet-desk-mounted");
    for (const node of document.body.children)
      if (
        node !== host &&
        node instanceof HTMLElement &&
        !["STYLE", "SCRIPT", "LINK"].includes(node.tagName)
      ) {
        muted.push([node, node.inert]);
        node.inert = true;
      }
    document.querySelectorAll("video,audio").forEach((n) => n.pause());
    observer = new MutationObserver((records) => {
      if (!connected()) {
        tearDown();
        return;
      }
      if (!host.isConnected && document.body) {
        update();
        return;
      }
      if (
        timer ||
        !records.some(
          (r) =>
            location.pathname.startsWith("/notifications") ||
            r.target.closest?.("shreddit-post,shreddit-ad-post") ||
            [...r.addedNodes].some(
              (n) =>
                n.nodeType === 1 &&
                (n.matches("shreddit-post,shreddit-ad-post") ||
                  n.querySelector("shreddit-post,shreddit-ad-post")),
            ),
        )
      )
        return;
      timer = setTimeout(() => {
        timer = null;
        if (validApp(localApp)) localApp.box.syncNative();
      }, 150);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["post-title", "score", "comment-count"],
    });
    const clock = setInterval(() => {
      if (!connected()) {
        tearDown();
        return;
      }
      for (const node of shadow.querySelectorAll("time[datetime]")) {
        const result = Desk.formatTime(
          node.dateTime,
          prefs.dateFormat,
          node.dataset.long === "true",
        );
        if (node.textContent !== result.label) node.textContent = result.label;
      }
    }, 30000);
    // Notification widgets can hydrate inside their own shadow root.
    const noticeTimer = location.pathname.startsWith("/notifications")
      ? setInterval(() => {
          if (!document.hidden && validApp(localApp)) localApp.box.syncNative();
        }, 2000)
      : null;
    cleanup = () => {
      clearInterval(noticeTimer);
      clearInterval(clock);
      clearTimeout(searchTimer);
    };
    account().then(async (user) => {
      if (!validApp(localApp)) return;
      if (user.name) {
        drawHeader();
        drawFolders();
        localApp.box.draw();
        localApp.thread.draw();
        try {
          let next = "";
          do {
            const data = await reddit.json(
              "/subreddits/mine/subscriber.json?limit=100&after=" + encodeURIComponent(next),
            );
            if (!validApp(localApp)) return;
            const old = next;
            for (const r of reddit.list(data))
              if (r.data.display_name) subscriptions.add(r.data.display_name);
            next = data?.data?.after || "";
            if (next === old) break;
          } while (next && subscriptions.size < 500);
          drawFolders();
        } catch {}
      }
    });
    localApp.focusSearch = () => searchBox.focus();
  }
  function update() {
    tearDown();
    if (!prefs?.enabled || !prefs.reddit || !supported() || accessGate()) return;
    if (original) showNotice();
    else mount();
  }
  shadow.addEventListener("pointerdown", (e) => {
    if (
      activeMenu &&
      !e.composedPath().includes(activeMenu) &&
      !e.composedPath().includes(menuTrigger)
    )
      closeMenu();
  });
  window.addEventListener("resize", () => closeMenu());
  document.addEventListener(
    "keydown",
    (e) => {
      if (!app || !connected()) return;
      if (e.key === "Escape" && activeMenu) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeMenu(true);
        return;
      }
      if (
        e
          .composedPath()
          .some(
            (n) =>
              n instanceof Element &&
              n.matches("input,textarea,select,[contenteditable=true],dialog"),
          )
      )
        return;
      const action = Object.keys(prefs.shortcuts).find(
        (key) => prefs.shortcuts[key] === Desk.chord(e),
      );
      if (!action || (e.repeat && !["next", "previous", "rewind", "forward"].includes(action)))
        return;
      const media = shadow.querySelector("video");
      const handlers = {
        close: () => {
          app.thread.close();
          app.box.draw();
          app.controls();
        },
        next: () => app.box.next(1),
        previous: () => app.box.next(-1),
        original: () => setOriginal(true),
        reply: () => app.thread.reply(),
        search: () => app.focusSearch(),
        play: () => media && (media.paused ? media.play().catch(() => {}) : media.pause()),
        rewind: () => {
          if (media) media.currentTime = Math.max(0, media.currentTime - 5);
        },
        forward: () => {
          if (media) media.currentTime += 5;
        },
      };
      if (handlers[action]) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handlers[action]();
      }
    },
    true,
  );
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.type === "status") reply({ active: !!app });
    if (prefs && ["original", "toggle-original"].includes(message.type)) {
      setOriginal(message.type === "original" || !original);
      reply({ active: !!app });
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (!prefs || area !== "local") return;
    let redraw = false,
      rebuild = false,
      seen = false;
    for (const [key, change] of Object.entries(changes)) {
      if (key.startsWith("read.")) {
        if (change.newValue == null) delete readState[key.slice(5)];
        else readState[key.slice(5)] = change.newValue;
        seen = true;
      }
      if (key in Desk.defaults) {
        prefs[key] = change.newValue ?? Desk.defaults[key];
        redraw = true;
        rebuild ||= key === "enabled" || key === "reddit";
      }
    }
    if (rebuild) update();
    else if (redraw) app?.refresh();
    else if (seen) {
      app?.box.draw();
      app?.folders();
    }
  });
  const routeChange = () => {
    if (location.href !== previousURL) {
      if (
        new URL(previousURL).pathname !== location.pathname ||
        new URL(previousURL).search !== location.search
      ) {
        location.reload();
        return;
      }
      previousURL = location.href;
      original =
        sessionStorage.getItem("quietDesk.original") === location.pathname + location.search;
      update();
    }
  };
  window.navigation?.addEventListener("currententrychange", () => setTimeout(routeChange, 0));
  window.addEventListener("popstate", routeChange);
  chrome.storage.local.get(null).then((stored) => {
    prefs = {
      ...Desk.defaults,
      ...Object.fromEntries(Object.entries(stored).filter(([key]) => key in Desk.defaults)),
    };
    prefs.shortcuts = { ...Desk.defaults.shortcuts, ...prefs.shortcuts };
    recent = Array.isArray(stored.recentCommunities) ? stored.recentCommunities : [];
    const visited = location.pathname.match(/^\/r\/(\w+)(?:\/|$)/i)?.[1];
    if (visited && !/^(all|popular)$/i.test(visited)) {
      recent = [visited, ...recent.filter((n) => n.toLowerCase() !== visited.toLowerCase())].slice(
        0,
        20,
      );
      Desk.save({ recentCommunities: recent });
    }
    for (const [key, value] of Object.entries(stored))
      if (key.startsWith("read.")) readState[key.slice(5)] = value;
    original = sessionStorage.getItem("quietDesk.original") === location.pathname + location.search;
    update();
    if (!app || sheet.sheet) globalThis.releaseDeskCover?.();
    else sheet.addEventListener("load", () => globalThis.releaseDeskCover?.(), { once: true });
  });
})();
