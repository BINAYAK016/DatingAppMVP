const el = (id) => document.getElementById(id);
let access = "",
  tab = "overview",
  generation = 0;
const urls = new Set();
function node(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}
function clear() {
  for (const url of urls) URL.revokeObjectURL(url);
  urls.clear();
  el("content").replaceChildren();
}
function button(text, fn, cls) {
  const b = node("button", text, cls);
  b.onclick = async () => {
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      el("status").textContent = e.message;
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
async function request(path, body) {
  const r = await fetch("/v1/admin/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-admin-key": access, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) {
    if (r.status === 401) lock();
    throw Error(d.message || "Request failed");
  }
  return d;
}
function pill(text) {
  return node(
    "span",
    text,
    "pill " +
      (["approved", "verified", "active"].includes(text)
        ? "good"
        : text === "pending"
          ? "warn"
          : text === "rejected" || text === "suspended"
            ? "bad"
            : ""),
  );
}
function panel(title) {
  const p = node("div", undefined, "panel");
  if (title) p.append(node("h2", title));
  return p;
}
function metric(label, value, note) {
  const n = node("div", undefined, "metric");
  n.append(
    node("span", label),
    node("strong", value ?? 0),
    node("small", note),
  );
  return n;
}
function empty(text) {
  el("content").append(node("div", text, "panel empty"));
}
function lock() {
  access = "";
  generation++;
  clear();
  el("key").value = "";
  el("login").hidden = false;
  el("status").textContent = "";
}
function date(s) {
  return new Date(s).toLocaleString();
}
async function load() {
  const epoch = ++generation;
  el("status").textContent = "";
  el("content").setAttribute("aria-busy", "true");
  const titles = {
    overview: "Community overview",
    users: "People & accounts",
    verifications: "Photo verification",
    reports: "Safety reports",
    audit: "Activity log",
    system: "System health",
  };
  el("title").textContent = titles[tab];
  try {
    const data = await request(
      tab === "system"
        ? "metrics"
        : tab === "users"
          ? "users?q=" + encodeURIComponent(el("search")?.value || "")
          : tab,
    );
    if (epoch !== generation) return;
    clear();
    if (tab === "overview") {
      const { users: u, activity: a, verification: v } = data;
      const grid = node("div", undefined, "grid");
      grid.append(
        metric("Registered accounts", u.real, "Synthetic demos excluded"),
        metric("Matched pairs", a.matches, "Current mutual matches"),
        metric("Pending reviews", v.pending, "Selfies needing attention"),
        metric("Open safety reports", a.open_reports, "Awaiting a decision"),
      );
      el("content").append(grid);
      const split = node("div", undefined, "split"),
        chart = panel("Moments this week"),
        bars = node("div", undefined, "chart");
      const max = Math.max(1, ...data.trend.map((d) => d.moments));
      for (const d of data.trend) {
        const c = node("div", undefined, "barcol"),
          b = node("div", undefined, "bar");
        b.style.height = (120 * d.moments) / max + "px";
        b.setAttribute("aria-label", d.day + ": " + d.moments + " moments");
        c.append(node("small", d.moments), b, node("small", d.day));
        bars.append(c);
      }
      chart.append(
        node("p", "Daily posts across the community, including test accounts."),
        bars,
      );
      const health = panel("Verification & trust");
      health.append(
        node(
          "p",
          u.email_verified +
            " accounts have verified email. " +
            u.onboarded +
            " completed onboarding.",
        ),
        pill(
          data.faceComparisonEnabled
            ? "AWS comparison enabled"
            : "Manual review · AWS disabled",
        ),
        node(
          "p",
          v.approved +
            " approved reviews · " +
            v.rejected +
            " rejected reviews",
        ),
        node(
          "small",
          "Photo comparison is probabilistic. It does not verify age, legal identity or liveness.",
        ),
      );
      split.append(chart, health);
      el("content").append(split);
      const lower = node("div", undefined, "grid");
      lower.append(
        metric("Moments", a.moments, a.weekly_moments + " in the last 7 days"),
        metric("Messages", a.messages, "Count only · private content excluded"),
        metric(
          "Active sessions",
          a.signed_in,
          "Accounts with unexpired sessions",
        ),
        metric("Test profiles", u.demo, u.suspended + " accounts suspended"),
      );
      el("content").append(lower);
    } else if (tab === "users") {
      const tools = node("form", undefined, "toolbar"),
        input = node("input");
      input.id = "search";
      input.placeholder = "Search name or account ID";
      input.setAttribute("aria-label", "Search people");
      const search = node("button", "Search");
      tools.append(input, search);
      tools.onsubmit = (e) => {
        e.preventDefault();
        load();
      };
      el("content").append(tools);
      const wrap = panel(),
        table = node("table"),
        head = node("tr");
      for (const t of ["Person", "Area", "Verification", "Status", "Action"])
        head.append(node("th", t));
      table.append(head);
      for (const u of data) {
        const tr = node("tr"),
          name = node("td", u.name);
        name.append(
          node("small", u.demo ? "Demo account" : "Member"),
          node("code", u.id),
        );
        const area = node("td", u.city),
          verified = node("td");
        verified.append(
          pill(
            u.selfie_verified
              ? "Selfie compared"
              : u.email_verified
                ? "Email confirmed"
                : "Email pending",
          ),
        );
        const status = node("td");
        status.append(pill(u.suspended ? "suspended" : "active"));
        const action = node("td");
        action.append(
          button(
            u.suspended ? "Restore" : "Suspend",
            async () => {
              const reason = prompt(
                "Reason for this account decision (at least 5 characters)",
              );
              if (!reason) return;
              await request("users/" + u.id, {
                suspended: !u.suspended,
                reason,
              });
              await load();
            },
            u.suspended ? "" : "danger",
          ),
        );
        tr.append(name, area, verified, status, action);
        table.append(tr);
      }
      wrap.classList.add("scroll");
      wrap.append(table);
      el("content").append(wrap);
    } else if (tab === "verifications") {
      const p = panel();
      p.append(
        node(
          "p",
          "Compare the captured selfie with every reference photo. Approval applies only to those images. Selfies are private and removed after seven days. Review access and decisions are audited.",
        ),
      );
      el("content").append(p);
      if (!data.length) empty("The verification queue is clear.");
      for (const v of data) {
        const card = node("article"),
          row = node("div", undefined, "row");
        row.append(node("h2", v.name), pill(v.state));
        card.append(
          row,
          node(
            "small",
            (v.post_id ? "Moment photos" : "Profile photo") +
              " · " +
              date(v.created_at) +
              " · " +
              v.method,
          ),
          node("p", v.reason),
        );
        if (v.evidence_available) {
          let evidenceSeen = false;
          card.append(
            button("Open private evidence", async () => {
              const preview = node("div", undefined, "evidence");
              card.insertBefore(preview, card.querySelector("textarea"));
              for (const index of [
                "selfie",
                ...Array.from({ length: v.photo_count }, (_, i) => String(i)),
              ]) {
                const r = await fetch(
                  "/v1/admin/verifications/" + v.id + "/evidence/" + index,
                  { headers: { "x-admin-key": access } },
                );
                if (!r.ok) throw Error("Evidence unavailable");
                const url = URL.createObjectURL(await r.blob());
                if (epoch !== generation) {
                  URL.revokeObjectURL(url);
                  return;
                }
                urls.add(url);
                const img = node("img");
                img.src = url;
                img.alt =
                  index === "selfie"
                    ? "Private verification selfie"
                    : "Reference photo " + (Number(index) + 1);
                const f = node("figure");
                f.append(
                  img,
                  node(
                    "figcaption",
                    index === "selfie"
                      ? "Verification selfie"
                      : "Reference " + (Number(index) + 1),
                  ),
                );
                preview.append(f);
                await img.decode();
              }
              evidenceSeen = true;
            }),
          );
          const note = node("textarea");
          note.placeholder = "Decision reason shown to the member";
          note.setAttribute("aria-label", "Review reason");
          const label = node("label", undefined, "row"),
            check = node("input");
          check.type = "checkbox";
          label.append(
            check,
            node("span", "I compared the selfie with every reference photo"),
          );
          card.append(note, label);
          const actions = node("div", undefined, "row");
          for (const state of ["approved", "rejected"])
            actions.append(
              button(
                state === "approved"
                  ? "Approve photos"
                  : "Reject / request retake",
                async () => {
                  if (state === "approved" && !evidenceSeen)
                    throw Error(
                      "Open and review every private photo before approving.",
                    );
                  await request("verifications/" + v.id, {
                    state,
                    reason: note.value,
                    comparedAll: check.checked,
                  });
                  await load();
                },
                state === "approved" ? "primary" : "danger",
              ),
            );
          card.append(actions);
        } else
          card.append(
            node("p", "Private evidence has expired or was withdrawn."),
          );
        el("content").append(card);
      }
    } else if (tab === "reports") {
      if (!data.length) empty("No reports to review.");
      for (const report of data) {
        const card = node("article"),
          row = node("div", undefined, "row");
        row.append(
          node("h2", report.target_name || "Deleted account"),
          pill(report.state),
        );
        const note = node("textarea");
        note.placeholder = "Resolution shown to the reporter";
        note.setAttribute("aria-label", "Report resolution");
        card.append(
          row,
          node("p", report.reason),
          node("p", report.context),
          node("small", date(report.created_at)),
          note,
        );
        const actions = node("div", undefined, "row");
        for (const action of ["resolve", "dismiss", "suspend"])
          actions.append(
            button(
              action,
              async () => {
                await request("reports/" + report.id, {
                  action,
                  resolution: note.value,
                });
                await load();
              },
              action === "suspend" ? "danger" : "",
            ),
          );
        card.append(actions);
        el("content").append(card);
      }
    } else if (tab === "audit") {
      const wrap = panel(),
        table = node("table");
      for (const r of data) {
        const tr = node("tr");
        tr.append(
          node("td", date(r.created_at)),
          node("td", r.action),
          node("td", r.target || "—"),
        );
        table.append(tr);
      }
      wrap.classList.add("scroll");
      wrap.append(table);
      el("content").append(wrap);
    } else {
      const stats = node("div", undefined, "grid");
      const mib = (bytes) => Math.round(bytes / 1048576) + " MiB";
      stats.append(
        metric(
          "API memory",
          mib(data.memory.rssBytes),
          mib(data.availableMemoryBytes) + " available",
        ),
        metric(
          "CPU time",
          Math.round((data.cpuMicros.user + data.cpuMicros.system) / 1000000) +
            " s",
          "Since the last restart",
        ),
        metric(
          "Database queue",
          data.databasePool.waiting,
          data.databaseLockWaiters + " sessions waiting for locks",
        ),
        metric(
          "Live connections",
          data.live.connections,
          data.live.online ? "Listening for updates" : "Using polling",
        ),
      );
      el("content").append(stats);
      const p = panel("API and background jobs");
      p.append(node("p", "Request metrics reset when the API restarts."));
      const pre = node("pre", JSON.stringify(data, null, 2));
      pre.style.cssText =
        "white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px";
      p.append(pre);
      el("content").append(p);
    }
    el("updated").textContent = "Updated " + date(new Date());
  } catch (e) {
    el("status").textContent = e.message;
  } finally {
    el("content").removeAttribute("aria-busy");
  }
}
el("sign-in").onsubmit = async (e) => {
  e.preventDefault();
  access = el("key").value;
  try {
    await request("overview");
    el("key").value = "";
    el("login").hidden = true;
    await load();
  } catch (e) {
    el("login-error").textContent = e.message;
  }
};
document.querySelectorAll("[data-tab]").forEach(
  (b) =>
    (b.onclick = () => {
      tab = b.dataset.tab;
      document
        .querySelectorAll("[data-tab]")
        .forEach((n) => n.removeAttribute("aria-current"));
      b.setAttribute("aria-current", "page");
      load();
    }),
);
el("refresh").onclick = load;
el("logout").onclick = lock;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    for (const u of urls) URL.revokeObjectURL(u);
    urls.clear();
    document.querySelectorAll(".evidence").forEach((n) => n.remove());
  }
});
