(async () => {
  const { el, icon, button, defaults, save } = Desk;
  const popup = document.body.classList.contains("popup");
  let prefs = await Desk.loadPrefs(),
    target,
    active = false,
    attached = false,
    recording = null;
  const sections = [
    ["reader", "Reader", "Reader", "inbox"],
    ["display", "Display", "Display", "panel"],
    ["titles", "Titles", "Titles & icon", "compose"],
    ["keys", "Keys", "Keyboard shortcuts", "keyboard"],
    ["advanced", "Advanced", "Advanced", "settings"],
  ];
  const keys = {
    close: "Close selected email",
    next: "Open next email / post",
    previous: "Open previous email / post",
    original: "Show original site",
    reply: "Reply to selected post",
    search: "Focus search",
    play: "Play / pause video",
    rewind: "Video back 5 seconds",
    forward: "Video forward 5 seconds",
  };
  const symbols = { Escape: "Esc", ArrowDown: "↓", ArrowUp: "↑", ArrowLeft: "←", ArrowRight: "→" };
  const panel = document.querySelector("#panel"),
    feedback = document.querySelector("#feedback"),
    nav = document.querySelector("nav");
  function current() {
    return sections.find(([id]) => id === location.hash.slice(1)) || sections[0];
  }
  function group(label, ...children) {
    return el("div", {}, el("h3", {}, label), el("div", { class: "group" }, children));
  }
  function toggle(key, label, caption) {
    const field = el("input", {
      type: "checkbox",
      role: "switch",
      "aria-label": label,
      checked: prefs[key],
      onchange: (e) => persist({ [key]: e.target.checked }),
    });
    return el(
      "label",
      { class: "setting" },
      el("span", {}, el("strong", {}, label), caption && el("small", {}, caption)),
      field,
    );
  }
  function field(key, label) {
    return el(
      "div",
      { class: "field" },
      el("label", { for: key }, label),
      el(
        "div",
        {},
        el("input", {
          id: key,
          maxlength: 80,
          value: prefs[key],
          placeholder: defaults[key],
          oninput: (e) => persist({ [key]: e.target.value }),
        }),
        button("Reset", null, () => persist({ [key]: defaults[key] }), {
          "aria-label": "Reset " + label,
          disabled: prefs[key] === defaults[key],
        }),
      ),
    );
  }
  function changeKey(key, value) {
    const found = Object.entries(prefs.shortcuts).find(
      ([name, chord]) => value && name !== key && chord === value,
    );
    if (found) {
      feedback.textContent = "That shortcut is assigned to " + keys[found[0]] + ".";
      return;
    }
    recording = null;
    persist({ shortcuts: { ...prefs.shortcuts, [key]: value } });
    render();
  }
  async function persist(patch) {
    Object.assign(prefs, patch);
    try {
      await save(patch);
      feedback.textContent = "Saved on this device";
    } catch {
      feedback.textContent = "Could not save preferences.";
    }
  }
  function render() {
    const [id, , title] = current();
    document.querySelector("h2").textContent = title;
    nav.replaceChildren(
      ...sections.map(([key, short, label, glyph]) =>
        button(
          popup ? short : label,
          glyph,
          () => {
            location.hash = key;
          },
          { "aria-current": id === key ? "page" : null, size: 17 },
        ),
      ),
    );
    if (id === "reader") {
      const status = attached
        ? active
          ? "Reddit inbox is active"
          : prefs.enabled && prefs.reddit
            ? "Reddit is showing the original site"
            : "Reddit inbox is off"
        : "Open Reddit to use the reader";
      panel.replaceChildren(
        el(
          "div",
          { class: "session" },
          el("p", { role: "status", class: active ? "active" : "" }, status),
          button(
            "Show original site",
            "external",
            async () => {
              try {
                await chrome.tabs.sendMessage(target, { type: "original" });
                await check();
                render();
              } catch {
                feedback.textContent = "Refresh the Reddit tab to reconnect.";
              }
            },
            { disabled: !active, size: 14 },
          ),
        ),
        group("Availability", toggle("enabled", "Enable Quiet Desk"), toggle("reddit", "Reddit")),
      );
    } else if (id === "display") {
      const select = el(
        "select",
        { id: "date-format", onchange: (e) => persist({ dateFormat: e.target.value }) },
        el("option", { value: "standard" }, "Day and time"),
        el("option", { value: "relative" }, "Relative time"),
      );
      select.value = prefs.dateFormat;
      panel.replaceChildren(
        group(
          "Inbox",
          toggle("compact", "Compact rows"),
          toggle("collapseNavigation", "Collapse folders"),
          toggle(
            "allRead",
            "Show posts as read",
            "Posts you mark unread keep their unread indicator.",
          ),
        ),
        group(
          "Dates",
          el("div", { class: "field" }, el("label", { for: "date-format" }, "Date format"), select),
        ),
        group(
          "Attachments",
          toggle("collapseImages", "Hide images"),
          toggle("hideGifs", "Hide GIFs"),
          toggle("collapseVideos", "Collapse videos"),
        ),
      );
    } else if (id === "titles") {
      panel.replaceChildren(
        group(
          "Names",
          field("headerName", "Reader header"),
          field("tabTitleReddit", "Reddit tab title"),
        ),
        group("Browser tab", toggle("replaceIcon", "Use the Quiet Desk tab icon")),
      );
    } else if (id === "keys") {
      panel.replaceChildren(
        el(
          "p",
          {},
          "Keys work while the inbox is active, outside text fields. Arrows open the next or previous post. Closing leaves read state unchanged.",
        ),
        group(
          "Shortcuts",
          ...Object.entries(keys).map(([key, label]) =>
            el(
              "div",
              { class: "shortcut" },
              el("span", {}, label),
              el(
                "kbd",
                {},
                recording === key
                  ? "Press keys…"
                  : (symbols[prefs.shortcuts[key]] || prefs.shortcuts[key] || "Off").replaceAll(
                      "+",
                      " + ",
                    ),
              ),
              button(
                "Change",
                null,
                () => {
                  recording = key;
                  render();
                },
                { "aria-label": "Change " + label },
              ),
              button(
                prefs.shortcuts[key] ? "Disable" : "Enable",
                null,
                () => changeKey(key, prefs.shortcuts[key] ? null : defaults.shortcuts[key]),
                { "aria-label": (prefs.shortcuts[key] ? "Disable " : "Enable ") + label },
              ),
              button("Reset", null, () => changeKey(key, defaults.shortcuts[key]), {
                "aria-label": "Reset " + label,
              }),
            ),
          ),
        ),
        button("Reset all shortcuts", null, () =>
          persist({ shortcuts: { ...defaults.shortcuts } }),
        ),
      );
    } else
      panel.replaceChildren(
        group(
          "Preferences",
          el(
            "div",
            { class: "actions" },
            button("Restore defaults", null, () => {
              if (confirm("Reset Quiet Desk preferences and in-page shortcuts?"))
                persist({ ...defaults });
            }),
            el(
              "a",
              { href: "notices.html", target: "_blank", rel: "noopener" },
              "Third-party notices",
            ),
          ),
        ),
      );
  }
  document.addEventListener("keydown", (e) => {
    if (!recording) return;
    const value = Desk.chord(e);
    if (!value) return;
    e.preventDefault();
    e.stopPropagation();
    changeKey(recording, value);
  });
  async function check() {
    const explicit = new URL(location.href).searchParams.get("tab");
    const candidates = explicit
      ? [{ id: Number(explicit) }]
      : (await chrome.tabs.query({ currentWindow: true })).sort(
          (a, b) =>
            Number(b.active) - Number(a.active) || (b.lastAccessed || 0) - (a.lastAccessed || 0),
        );
    active = false;
    attached = false;
    for (const t of candidates) {
      try {
        const state = await chrome.tabs.sendMessage(t.id, { type: "status" });
        if (state) {
          target = t.id;
          active = state.active;
          attached = true;
          break;
        }
      } catch {}
    }
  }
  if (popup)
    document.querySelector("footer>div").append(
      button(
        "Open full settings",
        "external",
        () => {
          const u = new URL(chrome.runtime.getURL("settings/options.html"));
          if (target != null) u.searchParams.set("tab", target);
          u.hash = current()[0];
          chrome.tabs.create({ url: u.href });
        },
        { class: "text-button", size: 14 },
      ),
    );
  window.addEventListener("hashchange", () => {
    recording = null;
    render();
  });
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local" || !Object.keys(changes).some((k) => k in defaults)) return;
    const focused = document.activeElement,
      typing = focused.matches('input:not([type="checkbox"])'),
      id = focused.id,
      start = typing ? focused.selectionStart : null,
      end = typing ? focused.selectionEnd : null;
    prefs = await Desk.loadPrefs();
    if (changes.enabled || changes.reddit) await check();
    render();
    if (typing && id) {
      const field = document.getElementById(id);
      field?.focus();
      field?.setSelectionRange(start, end);
    }
  });
  render();
  await check();
  render();
})();
