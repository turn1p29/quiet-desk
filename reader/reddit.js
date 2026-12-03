(() => {
  const { safeUrl } = Desk;
  const list = (response) => response?.data?.children || [];
  const timestamp = (seconds) =>
    seconds ? new Date(seconds * 1000).toISOString() : "";
  const clean = (value) => (value || "").replaceAll("&amp;", "&");
  const signedIn = () =>
    document.querySelector("shreddit-app[user-logged-in]") !== null;
  function local(url) {
    const resolved = new URL(url, location.origin);
    if (resolved.origin !== location.origin)
      throw Error("This action requires a Reddit page.");
    return resolved;
  }
  async function json(url, options = {}) {
    const response = await fetch(local(url), {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
    });
    if (!response.ok)
      throw Error(
        response.status === 429
          ? "Reddit is receiving too many requests. Try again shortly."
          : "Reddit could not complete this request (" + response.status + ").",
      );
    return response.json();
  }
  function listingURL(path, parameters = {}) {
    const url = local(path);
    url.pathname =
      url.pathname.replace(/\/$/, "").replace(/\.json$/, "") +
      (url.pathname === "/" ? "/.json" : ".json");
    for (const [key, value] of Object.entries({ raw_json: "1", ...parameters }))
      if (value) url.searchParams.set(key, value);
    return url;
  }
  function mediaKind(value) {
    const raw = safeUrl(clean(value));
    if (!raw) return "";
    const url = new URL(raw);
    const path = url.pathname.toLowerCase();
    if (
      /\.gifv?$/.test(path) ||
      /^(?:i\.)?giphy\.com$/.test(url.hostname) ||
      /^(?:media\d*\.)giphy\.com$/.test(url.hostname) ||
      url.searchParams.get("format") === "gif"
    )
      return "gif";
    if (/\.(mp4|webm|m3u8|mpd)$/.test(path) || url.hostname === "v.redd.it")
      return "video";
    if (
      /\.(jpe?g|png|webp|avif)$/.test(path) ||
      /^(i|preview|external-preview)\.redd\.it$/.test(url.hostname)
    )
      return "image";
    return "";
  }
  function uniqueMedia(items) {
    const media = new Map();
    for (const item of items) {
      const url = safeUrl(clean(item?.url));
      if (!url) continue;
      const address = new URL(url);
      let key = address.origin + address.pathname;
      if (/^(i|preview)\.redd\.it$/.test(address.hostname)) {
        const stem = address.pathname
          .split("/")
          .pop()
          .replace(/\.\w+$/, "");
        key =
          "reddit:" +
          (stem.match(/(?:^|[-_])([a-z0-9]{12,14})$/i)?.[1] || stem);
      }
      const kind = item.kind || mediaKind(url);
      if (!kind) continue;
      if (!media.has(key) || address.hostname === "i.redd.it")
        media.set(key, { ...item, url, kind });
    }
    return [...media.values()];
  }
  function fromJSON(data, kind) {
    const items = [];
    if (data.gallery_data?.items) {
      for (const { media_id } of data.gallery_data.items) {
        const m = data.media_metadata?.[media_id];
        if (m?.s)
          items.push({
            url: m.s.gif || m.s.mp4 || m.s.u,
            kind: m.e === "AnimatedImage" ? "gif" : "image",
          });
      }
    }
    const video = (data.secure_media || data.media)?.reddit_video;
    if (video)
      items.push({
        url: video.hls_url || video.fallback_url,
        fallback: video.fallback_url,
        kind: "video",
      });
    if (!items.length && data.url && mediaKind(data.url))
      items.push({ url: data.url });
    const isComment = kind === "t1";
    return {
      id: data.name || kind + "_" + data.id,
      author: data.author || "[deleted]",
      sub:
        data.subreddit_name_prefixed ||
        (data.subreddit ? "r/" + data.subreddit : ""),
      title: data.title || data.subject || "",
      text: data.selftext || data.body || "",
      html: data.selftext_html || data.body_html || "",
      url: safeUrl(
        data.permalink || data.context || (isComment ? "" : data.url),
      ),
      external: safeUrl(data.url_overridden_by_dest),
      stamp: timestamp(data.created_utc),
      score: data.score_hidden ? null : (data.score ?? null),
      count: data.num_comments || 0,
      vote: data.likes === true ? 1 : data.likes === false ? -1 : 0,
      media: uniqueMedia(items),
      flair: data.link_flair_text || "",
      ad: !!data.promoted,
      parent: data.parent_id,
      children: [],
      more: [],
      locked: !!(data.locked || data.archived),
    };
  }
  function commentsFrom(children) {
    const comments = [],
      more = [];
    for (const entry of children || []) {
      if (entry.kind === "more") {
        more.push(...entry.data.children);
        continue;
      }
      if (entry.kind !== "t1") continue;
      const node = fromJSON(entry.data, "t1");
      Object.assign(node, commentsFrom(list(entry.data.replies)));
      comments.push(node);
    }
    return { children: comments, more };
  }
  function itemFromDOM(node, isComment) {
    const attr = (name) => node.getAttribute(name) || "";
    const title = node.querySelector('[slot="title"]');
    const body = node.querySelector(
      isComment
        ? '[slot="comment"]'
        : '[slot="text-body"],[slot="post-media-container"] [id$="-post-rtjson-content"]',
    );
    const permalink = attr("permalink") || title?.getAttribute("href");
    const id = (attr("thingid") || node.id || "").match(
      /t[13]_[a-z0-9]+/i,
    )?.[0];
    if (!id || (!permalink && !isComment)) return null;
    const text = body?.textContent?.trim() || "";
    const items = [];
    if (!isComment) {
      const mediaNodes = node.querySelectorAll(
        'gallery-carousel img, shreddit-gallery-carousel img, [slot="post-media-container"] img, img[alt="Post image"], shreddit-player, video',
      );
      for (const m of mediaNodes) {
        const source =
          m.getAttribute("src") ||
          m.getAttribute("playback-url") ||
          m.querySelector("source")?.src;
        if (source)
          items.push({
            url: source,
            kind: m.matches("shreddit-player,video") ? "video" : undefined,
          });
      }
      const source = attr("content-href");
      if (source && mediaKind(source) !== "video")
        items.push({ url: mediaKind(source) ? source : "" });
    }
    const state = (attr("vote-state") || "").toLowerCase();
    const score = attr("score");
    return {
      id,
      author: attr("author") || "[deleted]",
      title: attr("post-title") || title?.textContent?.trim() || "",
      sub:
        attr("subreddit-prefixed-name") ||
        (permalink?.match(/\/r\/[^/]+/i)?.[0] || "").slice(1),
      stamp:
        attr("created-timestamp") || node.querySelector("time")?.dateTime || "",
      url: safeUrl(permalink),
      external: safeUrl(attr("content-href")),
      text,
      html: body?.innerHTML || "",
      score:
        score !== "" && Number.isFinite(Number(score)) ? Number(score) : null,
      vote: /^up/.test(state) ? 1 : /^down/.test(state) ? -1 : 0,
      count: Number(attr("comment-count")) || 0,
      flair:
        node.querySelector('[slot="post-flair"]')?.textContent?.trim() || "",
      media: uniqueMedia(items),
      ad: node.hasAttribute("promoted") || node.matches("shreddit-ad-post"),
      children: [],
      more: [],
      native: node,
      parent: attr("parentid") || attr("parent-id"),
      locked: node.hasAttribute("archived") || node.hasAttribute("locked"),
    };
  }
  function posts(doc) {
    const notices =
      location.pathname.startsWith("/notifications") && doc === document;
    const mapped = notices
      ? []
      : [...doc.querySelectorAll("shreddit-post,shreddit-ad-post")]
          .map((n) => itemFromDOM(n, false))
          .filter(Boolean);

    if (!notices && mapped.length) return mapped;
    const selector = notices
      ? 'shreddit-notification a[href],shreddit-inbox-notification a[href],faceplate-tracker[source*="notification"] a[href],shreddit-notifications-inbox li a[href],main[aria-label="Notifications" i] li a[href],notification-list-item a[href],[data-testid*="notification"] a[href],a[data-testid*="notification"],a[id^="notification-"],a[href*="notification_id="]'
      : 'main a[data-testid="post-title"],main a[data-testid="search-post-title"],[data-testid="post-title"] a[href*="/comments/"],[data-testid="search-post-unit"] a[href*="/comments/"]';
    const entries = new Map();
    const roots = [doc];
    if (notices)
      for (const scope of roots) {
        for (const component of scope.querySelectorAll(
          "shreddit-app,shreddit-notifications-inbox,shreddit-inbox,shreddit-notification,shreddit-inbox-notification,notification-list-item",
        ))
          if (component.shadowRoot) roots.push(component.shadowRoot);
      }
    const anchors = roots.flatMap((scope) => {
      let match = selector;
      if (
        scope.host?.matches(
          "shreddit-notification,shreddit-inbox-notification,notification-list-item",
        )
      )
        match += ",a[href]";
      else if (scope.host?.matches("shreddit-notifications-inbox"))
        match += ",li a[href]";
      return [...scope.querySelectorAll(match)];
    });
    for (const anchor of anchors) {
      const url = safeUrl(anchor.getAttribute("href"));
      if (!url || new URL(url).origin !== location.origin) continue;
      if (
        notices &&
        new URL(url).pathname.replace(/\/$/, "") === "/notifications"
      )
        continue;
      const path = new URL(url).pathname,
        match = path.match(/\/comments\/([a-z0-9]+)/i);
      if (!match && !notices) continue;
      const container =
        anchor.closest(
          '[data-testid="search-post-unit"],article,li,shreddit-notification',
        ) || anchor;
      const title = (
        anchor.getAttribute("aria-label") ||
        anchor.textContent ||
        ""
      ).trim();
      if (!title) continue;
      const entry = fromJSON(
        {
          name: notices ? "notice-" + url : "t3_" + match[1],
          title,
          permalink: notices ? url : path,
          author:
            container.querySelector('a[href*="/user/"],a[href*="/u/"]')?.textContent.trim() ||
            (notices ? "Reddit" : path.match(/\/r\/\w+/i)?.[0].slice(1)),
          subreddit_name_prefixed: path.match(/r\/[^/]+/)?.[0],
        },
        "t3",
      );
      entry.stamp = container.querySelector("time")?.dateTime || "";
      if (!notices) entry.native = anchor;
      if (notices) entry.notification = true;
      if (!entries.has(entry.id)) entries.set(entry.id, entry);
    }
    return [...entries.values()];
  }
  function comments(doc) {
    const roots = [],
      byId = new Map(),
      ancestors = [];
    for (const node of doc.querySelectorAll("shreddit-comment")) {
      const entry = itemFromDOM(node, true);
      if (entry) byId.set(entry.id, entry);
    }
    for (const entry of byId.values()) {
      const depth = Number(entry.native.getAttribute("depth")) || 0;
      const container = entry.native.parentElement?.closest("shreddit-comment");
      const parent =
        byId.get(entry.parent) ||
        byId.get(container?.getAttribute("thingid") || container?.id) ||
        ancestors[depth - 1];
      (parent?.children || roots).push(entry);
      ancestors.length = depth;
      ancestors[depth] = entry;
    }
    return roots;
  }
  async function me() {
    try {
      return (await json("/api/me.json"))?.data || {};
    } catch (error) {
      const app = document.querySelector("shreddit-app[user-logged-in]");
      const profile = document.querySelector(
        'a[data-testid="profile"],a[id*="profile"][href^="/user/"]',
      );
      const name =
        app?.getAttribute("user-name") ||
        app?.getAttribute("username") ||
        (app && profile?.getAttribute("href")?.match(/^\/user\/([\w-]+)/)?.[1]);
      if (name) return { name };
      throw error;
    }
  }
  async function action(endpoint, values, account) {
    if (!account?.name) throw Error("Sign in to Reddit to continue.");
    const body = new URLSearchParams({ api_type: "json", ...values });
    const headers = {};
    if (account.modhash) {
      body.set("uh", account.modhash);
      headers["X-Modhash"] = account.modhash;
    }
    const response = await fetch(local("/api/" + endpoint), {
      method: "POST",
      headers,
      body,
      credentials: "same-origin",
    });
    if (!response.ok)
      throw Error(
        "Reddit could not " + endpoint + " (" + response.status + ").",
      );
    const raw = await response.text();
    const data = raw.trim() ? JSON.parse(raw) : {};
    if (data.json?.errors?.length)
      throw Error(data.json.errors.map((e) => e[1]).join(" "));
    if (data.error || data.success === false)
      throw Error(data.message || "Reddit declined this action.");
    return data.json?.data || data;
  }
  function loginUrl() {
    const u = local("/login/");
    u.search = new URLSearchParams({
      dest: location.href,
      qd_theme: "outlook",
    });
    return u.href;
  }
  async function logout() {
    const cookie = document.cookie
      .split("; ")
      .find((s) => s.startsWith("csrf_token="));
    const csrf_token = cookie ? decodeURIComponent(cookie.slice(11)) : "";
    const response = await fetch("/svc/shreddit/account/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csrf_token }),
    });
    if (!response.ok || (await me()).name)
      throw Error("Reddit couldn’t sign you out. Try again.");
  }
  Object.assign(Desk, {
    reddit: {
      json,
      list,
      listingURL,
      fromJSON,
      commentsFrom,
      posts,
      comments,
      me,
      action,
      loginUrl,
      logout,
      signedIn,
      mediaKind,
      uniqueMedia,
    },
  });
})();
