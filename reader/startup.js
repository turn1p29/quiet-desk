// Cover the native page until the isolated reader stylesheet has loaded.
(() => {
  if (
    !/^\/(?:$|(?:r|u|user|comments|notifications|message|search|best|hot|new|top|rising|popular)(?:\/|$))/.test(
      location.pathname,
    ) ||
    /\/(?:submit|mod|wiki)(?:\/|$)|\.json\/?$/.test(location.pathname) ||
    sessionStorage.getItem("quietDesk.original") === location.pathname + location.search
  )
    return;
  const html = document.documentElement;
  html?.classList.add("quiet-desk-starting");
  const release = () => html?.classList.remove("quiet-desk-starting");
  const timeout = setTimeout(release, 4000);
  globalThis.releaseDeskCover = () => {
    clearTimeout(timeout);
    release();
  };
  chrome.storage.local
    .get({ enabled: true, reddit: true })
    .then((p) => {
      if (!p.enabled || !p.reddit) globalThis.releaseDeskCover();
    })
    .catch(release);
})();
