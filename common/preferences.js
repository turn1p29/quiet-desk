globalThis.Desk = {};
(() => {
  const shortcuts = {
    close: "Escape",
    next: "ArrowDown",
    previous: "ArrowUp",
    original: "Alt+Shift+O",
    reply: "R",
    search: "/",
    play: "Space",
    rewind: "ArrowLeft",
    forward: "ArrowRight",
  };
  const defaults = {
    enabled: true,
    reddit: true,
    compact: false,
    collapseNavigation: false,
    allRead: false,
    dateFormat: "standard",
    collapseImages: true,
    hideGifs: true,
    collapseVideos: true,
    replaceIcon: true,
    headerName: "Quiet Desk",
    tabTitleReddit: "Inbox - Quiet Desk",
    shortcuts,
  };
  function chord(event) {
    if (["Shift", "Control", "Meta", "Alt"].includes(event.key)) return "";
    const key =
      event.key === " " ? "Space" : event.key.length === 1 ? event.key.toUpperCase() : event.key;
    return [
      event.ctrlKey && "Ctrl",
      event.altKey && "Alt",
      event.shiftKey && "Shift",
      event.metaKey && "Meta",
      key,
    ]
      .filter(Boolean)
      .join("+");
  }
  function formatTime(value, mode, long = false, now = new Date()) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) return { label: "", title: "" };
    const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const title = date.toLocaleString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
    const age = day(now) - day(date);
    const minutes = Math.max(0, Math.floor((now - date) / 60000));
    let label;
    if (mode === "relative") {
      if (age === 0 && minutes < 1) label = "Just now";
      else if (age === 0 && minutes < 60)
        label = minutes + (minutes === 1 ? " min ago" : " mins ago");
      else if (age === 0 && minutes < 360) {
        const hours = Math.floor(minutes / 60);
        label = hours + (hours === 1 ? " hour ago" : " hours ago");
      } else
        label =
          (age === 0
            ? "Today"
            : age === 1
              ? "Yesterday"
              : age > 1
                ? age + " days ago"
                : date.toLocaleDateString("en-GB")) +
          " · " +
          time;
    } else if (long)
      label =
        date.toLocaleDateString("en-GB", {
          weekday: "short",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        }) +
        " " +
        time;
    else if (date.getFullYear() !== now.getFullYear()) label = date.toLocaleDateString("en-GB");
    else if (!age) label = time;
    else
      label =
        date.toLocaleDateString("en-GB", { weekday: "short" }) +
        " " +
        (age < 7 ? time : date.toLocaleDateString("en-GB", { month: "2-digit", day: "2-digit" }));
    return { label, title };
  }
  Object.assign(Desk, {
    defaults,
    chord,
    formatTime,
    loadPrefs: () => chrome.storage.local.get(defaults),
    save: (patch) => chrome.storage.local.set(patch),
  });
})();
