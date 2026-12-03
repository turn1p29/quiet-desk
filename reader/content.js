(() => {
  const { el, button, link, safeUrl, reddit } = Desk;
  function attachment(item, prefs, inline) {
    const gif = item.kind === "gif";
    const video = item.kind === "video" || (gif && /\.mp4(?:\?|$)/i.test(item.url));
    const hidden = gif ? prefs.hideGifs : video ? prefs.collapseVideos : prefs.collapseImages;
    if (hidden && inline && (!video || gif))
      return el("span", { class: "disabled-media" }, gif ? "GIFs Disabled" : "Images Disabled");
    function display() {
      if (!video)
        return el("img", {
          class: "attachment",
          src: item.url,
          alt: item.caption || (gif ? "Attached GIF" : "Attached image"),
          loading: "lazy",
          referrerpolicy: "no-referrer",
        });
      const player = el(
        "video",
        {
          class: "attachment",
          controls: true,
          playsinline: true,
          preload: "metadata",
          poster: item.poster,
        },
        el("source", { src: item.url }),
      );
      if (item.fallback && item.fallback !== item.url)
        player.append(el("source", { src: item.fallback, type: "video/mp4" }));
      return player;
    }
    if (!hidden)
      return inline
        ? el(
            "span",
            { class: "inline-media" },
            display(),
            link(
              "Open original " + (gif ? "GIF" : video ? "video" : "image"),
              item.url,
              "external",
              { target: "_blank", rel: "noopener noreferrer" },
            ),
          )
        : display();
    const box = el("div", { class: "attachment-slot" });
    const label = gif ? "GIF" : video ? "video" : "image";
    function toggle(open) {
      const control = button(
        (open ? "Hide " : video ? "Play " : "Show ") + label,
        video ? "play" : gif ? "gif" : "image",
        () => {
          toggle(!open);
          box.querySelector("button").focus();
        },
        { "aria-expanded": String(open) },
      );
      box.replaceChildren(control);
      if (open) box.append(display());
    }
    toggle(false);
    return box;
  }
  const allowed = new Set(
    "p br a strong b i em del s blockquote ul ol li pre code h1 h2 h3 h4 hr table thead tbody tr th td details summary sup sub".split(
      " ",
    ),
  );
  function body(item, prefs, inline = false) {
    const output = el("div", { class: "prose" });
    const seen = new Set();
    function media(raw, kind) {
      const [entry] = reddit.uniqueMedia([{ url: raw, kind }]);
      if (!entry || seen.has(entry.url)) return document.createDocumentFragment();
      if (!inline && reddit.uniqueMedia([...item.media, entry]).length === item.media.length)
        return document.createDocumentFragment();
      seen.add(entry.url);
      return attachment(entry, prefs, inline);
    }
    function textNodes(text) {
      const frag = document.createDocumentFragment();
      const regex = /https?:\/\/[^\s<>\])]+/gi;
      let offset = 0;
      for (const match of text.matchAll(regex)) {
        frag.append(text.slice(offset, match.index));
        const url = match[0].replace(/[.,;:!?]+$/, ""),
          kind = reddit.mediaKind(url);
        frag.append(
          kind
            ? media(url, kind)
            : link(url, url, "external", { target: "_blank", rel: "noopener noreferrer" }),
        );
        frag.append(match[0].slice(url.length));
        offset = match.index + match[0].length;
      }
      frag.append(text.slice(offset));
      return frag;
    }
    function convert(source) {
      if (source.nodeType === 3) return textNodes(source.textContent);
      const tag = source.localName;
      if (
        !tag ||
        [
          "style",
          "script",
          "iframe",
          "form",
          "input",
          "button",
          "object",
          "embed",
          "template",
          "svg",
        ].includes(tag)
      )
        return "";
      const href = safeUrl(source.getAttribute("href"));
      if (tag === "a" && href) {
        const kind = reddit.mediaKind(href);
        if (kind) return media(href, kind);
        return link(source.textContent.trim() || href, href, "external", {
          target: "_blank",
          rel: "noopener noreferrer",
        });
      }
      if (tag === "img" || tag === "video") {
        const url = safeUrl(
          source.getAttribute("src") || source.querySelector("source")?.getAttribute("src"),
        );
        return url
          ? media(url, reddit.mediaKind(url) || (tag === "video" ? "video" : "image"))
          : "";
      }
      const dest = allowed.has(tag) ? el(tag) : document.createDocumentFragment();
      for (const child of source.childNodes) dest.append(convert(child));
      return dest;
    }
    if (item.html) {
      output.classList.add("rich-text");
      // A template keeps remote media inert until the display preference has been applied.
      let html = item.html;
      if (/^\s*&lt;/.test(html)) {
        const decoder = el("textarea");
        decoder.innerHTML = html;
        html = decoder.value;
      }
      const template = el("template");
      template.innerHTML = html;
      for (const node of template.content.childNodes) output.append(convert(node));
    } else if (item.text) output.append(textNodes(item.text));
    for (const entry of item.media)
      if (!seen.has(entry.url)) output.append(attachment(entry, prefs, inline));
    if (
      !inline &&
      item.external &&
      !item.media.length &&
      item.external !== item.url &&
      !item.external.startsWith(location.origin + "/r/") &&
      !item.external.includes("/gallery/")
    )
      output.append(
        link(item.external, item.external, "external", {
          target: "_blank",
          rel: "noopener noreferrer",
        }),
      );
    return output;
  }
  Object.assign(Desk, { body });
})();
