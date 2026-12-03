(() => {
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key.startsWith("on") && typeof value === "function")
        node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of children.flat(Infinity))
      if (child != null && child !== false) node.append(child);
    return node;
  }
  const assetBase = chrome.runtime.getURL("assets/");
  const asset = (name) => assetBase + name;
  function icon(name, size = 18) {
    const span = el("span", { class: "symbol", "aria-hidden": "true" });
    span.style.setProperty("--glyph", "url(" + asset("icons/" + name + ".svg") + ")");
    span.style.setProperty("--size", size + "px");
    return span;
  }
  function button(label, symbol, callback, options = {}) {
    const { onlyIcon = false, size = 18, ...attrs } = options;
    return el(
      "button",
      { type: "button", title: label, "aria-label": label, onclick: callback, ...attrs },
      symbol && icon(symbol, size),
      !onlyIcon && el("span", {}, label),
    );
  }
  function link(label, url, symbol, options = {}) {
    return el("a", { href: url, ...options }, symbol && icon(symbol), label);
  }
  function avatar(name, size = 32) {
    const colours = [
      "#a7d4f4",
      "#a5e4a2",
      "#d8c2ed",
      "#f6c3a7",
      "#93cbd6",
      "#f0db98",
      "#cdd7d9",
      "#efaeb9",
    ];
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    const node = el(
      "span",
      { class: "avatar", "aria-hidden": "true" },
      name.slice(0, 2).toUpperCase(),
    );
    node.style.cssText =
      "--size:" + size + "px;background:" + colours[Math.abs(hash) % colours.length];
    return node;
  }
  function time(value, prefs, long = false) {
    const result = Desk.formatTime(value, prefs.dateFormat, long);
    return el(
      "time",
      { datetime: value, title: result.title, "data-long": String(long) },
      result.label,
    );
  }
  const safeUrl = (value, base = location.href) => {
    if (!value) return "";
    try {
      const u = new URL(value, base);
      return ["http:", "https:"].includes(u.protocol) ? u.href : "";
    } catch {
      return "";
    }
  };
  Object.assign(Desk, { el, asset, icon, button, link, avatar, time, safeUrl });
})();
