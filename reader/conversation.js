(() => {
  const { el, button, link, icon, avatar, time, body, reddit } = Desk;
  const points = (score) =>
    score == null
      ? "Score hidden"
      : score.toLocaleString("en-GB") + (Math.abs(score) === 1 ? " point" : " points");
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function findControl(root, selector) {
    if (!root) return null;
    const direct = root.querySelector(selector);
    if (direct) return direct;
    for (const node of root.querySelectorAll("*")) {
      if (node.shadowRoot) {
        const control = findControl(node.shadowRoot, selector);
        if (control) return control;
      }
    }
    return null;
  }
  function discussion(app, pane) {
    let current,
      children = [],
      more = [],
      frame,
      loading = false,
      loadError = "",
      generation = 0,
      composer = "";
    const folded = new Set(),
      drafts = new Map(),
      pending = new Set(),
      messages = new Map(),
      votes = new Map();
    function dispose() {
      generation++;
      frame?.remove();
      frame = null;
      current = null;
      children = [];
      more = [];
      composer = "";
      loading = false;
      loadError = "";
    }
    function message(id, text, error = false) {
      messages.set(id, { text, error });
    }
    function status(id) {
      const msg = messages.get(id);
      return msg
        ? el(
            "p",
            {
              class: msg.error ? "error" : "status",
              role: msg.error ? "alert" : "status",
              "data-feedback": true,
            },
            msg.text,
          )
        : null;
    }
    function voteValue(item) {
      return votes.get(item.id) || item;
    }
    function refreshVote(item) {
      const card = pane.querySelector('[data-item="' + CSS.escape(item.id) + '"]');
      if (!card) return;
      const state = voteValue(item);
      card.querySelectorAll("[data-vote]").forEach((control) => {
        control.setAttribute("aria-pressed", String(Number(control.dataset.vote) === state.vote));
        control.disabled = pending.has(item.id);
      });
      card.querySelector("[data-score]").textContent = points(state.score);
      card.querySelector("[data-feedback]")?.remove();
      const feedback = status(item.id);
      if (feedback) card.append(feedback);
    }
    async function vote(item, dir) {
      if (pending.has(item.id)) return;
      const before = voteValue(item),
        target = before.vote === dir ? 0 : dir;
      const state = {
        vote: target,
        score: before.score == null ? null : before.score + target - before.vote,
      };
      pending.add(item.id);
      votes.set(item.id, state);
      messages.delete(item.id);
      refreshVote(item);
      try {
        const direction = dir === 1 ? "upvote" : "downvote";
        const selector =
          "button[" +
          direction +
          '],button[data-action-bar-action="' +
          direction +
          '"],button[aria-label^="' +
          direction +
          '" i]';
        const doc = frame?.contentDocument || document;
        const native =
          item.native ||
          doc.getElementById(item.id) ||
          doc.querySelector('[thingid="' + CSS.escape(item.id) + '"]');
        const isComment = item.id.startsWith("t1_");
        const account = await app.account();
        if (!account.name && !reddit.signedIn()) throw Error("Sign in to Reddit to vote.");
        const belongsToItem = (node) => !isComment || node.closest("shreddit-comment") === native;
        const details =
          isComment &&
          [...(native?.querySelectorAll("details:not([open])") || [])].find(belongsToItem);
        if (details && !account.name) {
          details.open = true;
          await sleep(160);
        }
        const row = [
          ...(native?.querySelectorAll(
            isComment ? "shreddit-comment-action-row" : "rpl-action-bar,shreddit-post-vote-button",
          ) || []),
        ].find(belongsToItem);
        const nativeButton = findControl(row || native?.shadowRoot, selector);
        if (nativeButton && !nativeButton.disabled && !account.name) {
          nativeButton.click();
          let accepted = false;
          for (let i = 0; i < 20; i++) {
            await sleep(100);
            const pressed = nativeButton.getAttribute("aria-pressed");
            if (
              pressed === String(target !== 0) ||
              native.getAttribute("vote-state") ===
                (target === 1 ? "UP" : target === -1 ? "DOWN" : "NONE")
            ) {
              accepted = true;
              break;
            }
          }
          if (!accepted) throw Error("Reddit did not confirm the vote. Try again.");
        } else await reddit.action("vote", { id: item.id, dir: String(target) }, account);
      } catch (error) {
        votes.set(item.id, before);
        message(item.id, error.message, true);
      } finally {
        pending.delete(item.id);
        refreshVote(item);
      }
    }
    function voteButton(item, dir, small = false, isComment = false) {
      const label = dir === 1 ? "Upvote" : "Downvote";
      return button(label, dir === 1 ? "upvote" : "downvote", () => vote(item, dir), {
        onlyIcon: small,
        class: "vote " + (dir === 1 ? "up" : "down"),
        "data-vote": dir,
        "aria-label": label + (isComment ? ": " + item.author : ""),
        "aria-pressed": String(voteValue(item).vote === dir),
        disabled: pending.has(item.id),
      });
    }
    async function openComposer(item) {
      composer = item.id;
      messages.delete(item.id);
      draw();
      await app.account();
      if (composer === item.id) {
        draw();
        pane.querySelector("textarea")?.focus();
      }
    }
    function editor(item, reply) {
      if (composer !== item.id) return null;
      if (!app.user?.name && !reddit.signedIn())
        return el(
          "div",
          { class: "editor" },
          link("Sign in to Reddit", reddit.loginUrl(), "person"),
        );
      const label = reply ? "Reply to " + item.author : "Write a comment";
      const textarea = el("textarea", {
        "aria-label": label,
        placeholder: label,
        rows: 3,
        maxlength: 10000,
      });
      textarea.value = drafts.get(item.id) || "";
      const busy = pending.has("send:" + item.id);
      textarea.disabled = busy;
      const send = button(
        busy ? "Sending…" : reply ? "Send reply" : "Post comment",
        "send",
        async () => {
          const text = textarea.value.trim(),
            thread = current;
          if (!text || pending.has("send:" + item.id)) return;
          pending.add("send:" + item.id);
          messages.delete(item.id);
          draw();
          try {
            const data = await reddit.action(
              "comment",
              { thing_id: item.id, text },
              await app.account(),
            );
            const created = data.things?.find((t) => t.kind === "t1");
            if (!created) throw Error("Reddit did not confirm the comment.");
            const node = reddit.fromJSON(
              {
                ...created.data,
                body: created.data.body || text,
                author: created.data.author || app.user.name,
                score: created.data.score ?? 1,
                likes: true,
                created_utc: created.data.created_utc || Date.now() / 1000,
              },
              "t1",
            );
            if (thread?.id === current?.id) {
              const findParent = (nodes) => {
                for (const n of nodes) {
                  if (n.id === item.id) return n;
                  const match = findParent(n.children);
                  if (match) return match;
                }
              };
              const destination = reply ? findParent(children)?.children : children;
              if (destination && !destination.some((n) => n.id === node.id)) {
                destination.unshift(node);
                current.count++;
              }
              folded.delete(item.id);
              if (composer === item.id) composer = "";
            }
            drafts.delete(item.id);
            message(item.id, "Posted to Reddit");
          } catch (error) {
            message(item.id, error.message, true);
          } finally {
            pending.delete("send:" + item.id);
            draw();
          }
        },
        { class: "primary", disabled: busy || !textarea.value.trim() },
      );
      textarea.oninput = () => {
        drafts.set(item.id, textarea.value);
        send.disabled = !textarea.value.trim();
      };
      return el(
        "div",
        { class: "editor" },
        el("strong", {}, label),
        textarea,
        el(
          "div",
          { class: "actions" },
          send,
          button(
            "Cancel",
            null,
            () => {
              composer = "";
              draw();
            },
            { disabled: busy },
          ),
        ),
      );
    }
    function original(label, url, symbol) {
      return app.originalLink(label, url, symbol);
    }
    function comment(node, depth) {
      const collapsed = folded.has(node.id);
      const card = el("article", { class: "card reply-card", "data-item": node.id });
      card.style.setProperty("--depth", Math.min(depth, 6));
      card.append(
        el(
          "header",
          { class: "comment-meta" },
          avatar(node.author),
          el("strong", {}, node.author),
          el("small", { "data-score": true }, points(voteValue(node).score)),
          el("span", { class: "space" }),
          time(node.stamp, app.prefs),
          button(
            collapsed ? "Expand comment" : "Collapse comment",
            collapsed ? "chevron" : "chevronDown",
            () => {
              collapsed ? folded.delete(node.id) : folded.add(node.id);
              draw();
            },
            { onlyIcon: true, "aria-expanded": String(!collapsed), size: 14 },
          ),
        ),
      );
      const result = [card];
      if (!collapsed) {
        card.append(
          body(node, app.prefs, true),
          el(
            "div",
            { class: "actions reply-actions" },
            voteButton(node, 1, false, true),
            voteButton(node, -1, false, true),
            button("Reply", "reply", () => openComposer(node), {
              "aria-label": "Reply to " + node.author,
              disabled: node.locked,
            }),
            node.url && original("Open original reply", node.url),
          ),
        );
        card.append(...[editor(node, true), status(node.id)].filter(Boolean));
        if (node.more?.length) card.append(loadMore(node, depth + 1));
        for (const child of node.children) result.push(...comment(child, depth + 1));
      }
      return result;
    }
    function loadMore(parent, depth) {
      const id = "more:" + parent.id;
      const control = button(
        pending.has(id) ? "Loading…" : "Load more comments",
        "chat",
        async () => {
          if (pending.has(id)) return;
          const token = generation;
          const ids = parent.more.slice(0, 50);
          pending.add(id);
          messages.delete(id);
          draw();
          try {
            const u = new URL("/api/morechildren.json", location.href);
            u.search = new URLSearchParams({
              api_type: "json",
              raw_json: "1",
              link_id: current.id,
              children: ids.join(","),
            });
            u.searchParams.set("sort", "confidence");
            let things;
            try {
              const resp = await reddit.json(u);
              things = resp.json?.data?.things;
            } catch (error) {
              if (/too many requests/i.test(error.message)) throw error;
            }
            if (token !== generation) return;
            let consumed = ids.length;
            if (!Array.isArray(things) || !things.some((t) => t.kind === "t1")) {
              // Reddit can return an empty expansion for a stale "more" node.
              const focused = await reddit.json(
                reddit.listingURL(current.url, { comment: ids[0], context: "0", limit: "50" }),
              );
              const flatten = (listing) =>
                reddit
                  .list(listing)
                  .flatMap((t) => (t.kind === "t1" ? [t, ...flatten(t.data.replies)] : [t]));
              const branch = flatten(focused?.[1]);
              if (branch.some((t) => t.kind === "t1" && t.data.id === ids[0])) {
                things = branch;
                consumed = 1;
              }
            }
            if (!Array.isArray(things)) throw Error("Reddit could not load more comments.");
            if (token !== generation) return;
            if (!things.some((t) => t.kind === "t1"))
              throw Error(
                "Reddit returned no additional comments. Try again or open the full thread.",
              );
            parent.more.splice(0, consumed);
            const map = new Map([[parent.id, parent]]);
            for (const t of things)
              if (t.kind === "t1") map.set(t.data.name, reddit.fromJSON(t.data, "t1"));
            for (const t of things) {
              const dest = map.get(t.data.parent_id) || parent;
              if (t.kind === "t1") dest.children.push(map.get(t.data.name));
              if (t.kind === "more") dest.more.push(...t.data.children);
            }
          } catch (error) {
            if (token === generation) message(id, error.message, true);
          } finally {
            pending.delete(id);
            draw();
          }
        },
        { class: "more-comments", disabled: pending.has(id) },
      );
      return el("div", { class: "more-container" }, control, status(id));
    }
    function draw() {
      if (!current) {
        pane.replaceChildren(
          el(
            "div",
            { class: "empty" },
            el("img", { src: Desk.asset("open-envelope.svg"), alt: "" }),
            el("strong", {}, "Select an item to read"),
            el("span", {}, "Nothing is selected"),
          ),
        );
        return;
      }
      const item = current;
      const showVoting = !!(
        app.user?.name ||
        reddit.signedIn() ||
        item.native?.querySelector("rpl-action-bar")
      );
      const post = el("article", { class: "card post-card", "data-item": item.id });
      const reply = () => openComposer(item);
      const repost = () => app.goOriginal("/submit?source_id=" + encodeURIComponent(item.id));
      post.append(
        el(
          "header",
          { class: "post-meta" },
          avatar(item.author, 40),
          el(
            "div",
            {},
            el("strong", {}, item.author + "<u/" + item.author + ">"),
            el("div", {}, "In: ", link(item.sub || "Reddit", "/" + item.sub + "/")),
          ),
          el(
            "div",
            { class: "end" },
            el(
              "div",
              { class: "icon-actions" },
              showVoting && [
                voteButton(item, 1, true),
                voteButton(item, -1, true),
                button("Repost on Reddit", "repost", repost, { onlyIcon: true }),
              ],
              original("", item.url, "external"),
            ),
            time(item.stamp, app.prefs, true),
          ),
        ),
      );
      const content = el(
        "div",
        { class: "post-body" },
        body(item, app.prefs),
        el(
          "p",
          { class: "stats" },
          el("span", { "data-score": true }, points(voteValue(item).score)),
          " · " +
            item.count.toLocaleString("en-GB") +
            (item.count === 1 ? " comment" : " comments") +
            (item.flair ? " · " + item.flair : ""),
        ),
        el(
          "div",
          { class: "actions" },
          showVoting && [
            voteButton(item, 1),
            voteButton(item, -1),
            button("Repost on Reddit", "repost", repost),
          ],
          button("Comment", "reply", reply, { disabled: item.locked }),
          link("Open full thread", item.url, "thread"),
        ),
        editor(item, false),
        status(item.id),
      );
      post.append(content);
      const title = el(
        "div",
        { class: "card subject" },
        el("strong", {}, item.title),
        original("Open original post", item.url, "external"),
      );
      const tally = (nodes) => nodes.reduce((sum, n) => sum + 1 + tally(n.children), 0);
      const segment = el(
        "section",
        { class: "comments" },
        el(
          "div",
          { class: "comment-heading" },
          el("strong", {}, "Comments"),
          " ",
          !loading && el("small", {}, tally(children) + " loaded"),
        ),
      );
      if (loading)
        segment.append(
          el(
            "div",
            { class: "card loading", role: "status" },
            el("i", { "aria-hidden": "true" }),
            "Loading comments…",
          ),
        );
      for (const child of children) segment.append(...comment(child, 0));
      if (more.length) segment.append(loadMore({ id: item.id, children, more }, 0));
      if (loadError)
        segment.append(
          el(
            "div",
            { class: "card info", role: "status" },
            loadError,
            button("Retry", "refresh", () => open(current)),
          ),
        );
      pane.replaceChildren(title, post, segment);
    }
    async function readNative(item, token) {
      let doc = document;
      if (!location.pathname.includes("/comments/")) {
        frame = el("iframe", {
          class: "source-frame",
          src: item.url,
          title: "Reddit discussion",
          tabindex: "-1",
          "aria-hidden": "true",
        });
        const loaded = new Promise((resolve) => {
          frame.onload = resolve;
        });
        app.shadow.append(frame);
        await Promise.race([loaded, sleep(9000)]);
        if (token !== generation) return;
        doc = frame?.contentDocument;
      }
      if (!doc) throw Error("Reddit could not open this discussion.");
      const read = () => reddit.comments(doc);
      let found = read();
      for (let i = 0; i < 8 && !found.length; i++) {
        await sleep(180);
        if (token !== generation) return;
        found = read();
      }
      const native = reddit.posts(doc).find((n) => n.id === item.id);
      if (!native && !found.length) throw Error("Reddit could not load this discussion.");
      if (native) current = { ...item, ...native };
      children = found;
    }
    async function open(item) {
      dispose();
      current = item;
      const token = generation;
      loading = true;
      pane.scrollTop = 0;
      draw();
      try {
        let response;
        try {
          response = await reddit.json(reddit.listingURL(item.url, { limit: "100" }));
        } catch {}
        if (token !== generation) return;
        if (Array.isArray(response) && Array.isArray(response[1]?.data?.children)) {
          const post = reddit.list(response[0])[0];
          if (post?.kind === "t3")
            current = { ...item, ...reddit.fromJSON(post.data, "t3"), native: item.native };
          const tree = reddit.commentsFrom(reddit.list(response[1]));
          children = tree.children;
          more = tree.more;
        } else await readNative(item, token);
      } catch (error) {
        if (token === generation) loadError = error.message;
      } finally {
        if (token === generation) {
          loading = false;
          draw();
        }
      }
    }
    return {
      open,
      draw,
      close() {
        dispose();
        draw();
      },
      dispose,
      reply: () => current && openComposer(current),
      get selected() {
        return current;
      },
    };
  }
  Desk.discussion = discussion;
})();
