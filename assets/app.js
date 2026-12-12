(function () {
  "use strict";

  var TAB_ORDER = ["p", "x", "b", "n", "r"];
  var TOKEN_SOURCE =
    "(\\\\\\*)|\\[([^\\]]+)\\]\\((https?:\\/\\/[^)\\s]+)\\)|(https?:\\/\\/[^\\s）)，。、]+)|\\*\\*([^*]+?)\\*\\*|\\*(?=\\S)([^*\\n]+?)\\*";

  var state = {
    days: [],
    selectedDate: "",
    activeTab: "",
    expandAllEn: false,
    theme: "auto", // "auto" | "light" | "dark"
  };

  function safeHref(raw) {
    if (typeof raw !== "string") return null;
    var trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      var parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function createExternalLink(href, label, className) {
    var safe = safeHref(href);
    if (!safe) {
      return document.createTextNode(label || href || "");
    }
    var a = document.createElement("a");
    if (className) a.className = className;
    a.href = safe;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = label || safe;
    return a;
  }

  function appendRich(parent, text) {
    if (!text) return;
    var str = String(text);
    var re = new RegExp(TOKEN_SOURCE, "g");
    var last = 0;
    var m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > last) {
        parent.appendChild(document.createTextNode(str.slice(last, m.index)));
      }
      if (m[1]) {
        parent.appendChild(document.createTextNode("*"));
      } else if (m[2] !== undefined) {
        parent.appendChild(createExternalLink(m[3], m[2]));
      } else if (m[4] !== undefined) {
        parent.appendChild(createExternalLink(m[4], m[4]));
      } else if (m[5] !== undefined) {
        var strong = document.createElement("strong");
        strong.textContent = m[5];
        parent.appendChild(strong);
      } else if (m[6] !== undefined) {
        var em = document.createElement("em");
        em.textContent = m[6];
        parent.appendChild(em);
      }
      last = re.lastIndex;
    }
    if (last < str.length) {
      parent.appendChild(document.createTextNode(str.slice(last)));
    }
  }

  function renderBlock(text, mbMode) {
    var cls = "text-block";
    if (mbMode === "tight") cls += " mb-tight";
    else if (mbMode === "none") cls += " mb-none";
    var wrap = createEl("div", cls);
    var lines = String(text || "").split("\n");
    lines.forEach(function (line) {
      var m = /^(\s*)[-*] (.*)$/.exec(line);
      if (m) {
        var row = createEl("div", m[1].length >= 2 ? "bullet-row nested" : "bullet-row");
        row.appendChild(createEl("span", "bullet-dot", "•"));
        var body = createEl("span", "bullet-body");
        appendRich(body, m[2]);
        row.appendChild(body);
        wrap.appendChild(row);
      } else {
        var div = document.createElement("div");
        appendRich(div, line);
        wrap.appendChild(div);
      }
    });
    return wrap;
  }

  function createEnToggle(en, opts) {
    var compact = Boolean(opts && opts.compact);
    var prefixText = opts && opts.prefixText ? opts.prefixText : "";
    var isOpen = Boolean(state.expandAllEn);

    var wrap = createEl("div", compact ? "en-compact-wrap" : "en-wrap");
    var btn = createEl("button", compact ? "en-inline-btn" : "en-pill-btn");
    btn.type = "button";

    var box = createEl("div", compact ? "en-compact-box" : "en-box");
    box.lang = "en";
    appendRich(box, en);

    function syncVisual() {
      btn.textContent = isOpen ? "收起英文 ▾" : "英文原文 ▸";
      btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      if (isOpen) {
        btn.classList.add("open");
        box.hidden = false;
      } else {
        btn.classList.remove("open");
        box.hidden = true;
      }
    }

    btn.addEventListener("click", function () {
      isOpen = !isOpen;
      syncVisual();
    });

    wrap._setEnOpen = function (nextOpen) {
      isOpen = Boolean(nextOpen);
      syncVisual();
    };
    wrap.dataset.enToggle = "1";

    if (compact) {
      var bar = createEl("div", "en-compact-bar");
      if (prefixText) {
        var pref = createEl("span", "en-compact-prefix");
        appendRich(pref, prefixText);
        bar.appendChild(pref);
      }
      bar.appendChild(btn);
      wrap.appendChild(bar);
    } else {
      wrap.appendChild(btn);
    }

    wrap.appendChild(box);
    syncVisual();
    return wrap;
  }

  function newsItemsCount(issue) {
    if (!issue) return 0;
    var n = (issue.lead || []).length;
    (issue.secs || []).forEach(function (sec) {
      (sec.blocks || []).forEach(function (b) {
        n += (b.items || []).length;
      });
    });
    return n;
  }

  function isPlaceholder(sec) {
    if (!sec) return true;
    if (sec.k === "r") return !sec.R || newsItemsCount(sec.R) === 0;
    if (sec.k === "n") return !sec.N;
    if (sec.k === "x") return !(sec.B && sec.B.length);
    if (sec.t) return false;
    var lines = sec.L || [];
    return lines.length === 0 || (lines.length === 1 && String(lines[0]).indexOf("今日无新增") === 0);
  }

  function collectItems(day) {
    var out = [];
    (day.S || []).forEach(function (s) {
      out.push({ s: s, add: false, p: day });
    });
    (day.A || []).forEach(function (part) {
      (part.S || []).forEach(function (s) {
        out.push({ s: s, add: true, p: part });
      });
    });
    return out;
  }

  function buildTabs(day) {
    var all = collectItems(day);
    var tabs = [];
    TAB_ORDER.forEach(function (k) {
      var items = all.filter(function (x) {
        return x.s.k === k && !isPlaceholder(x.s);
      });
      if (!items.length) return;
      var count =
        k === "x"
          ? items.reduce(function (sum, x) {
              return (
                sum +
                (x.s.B || []).reduce(function (acc, b) {
                  return acc + (b[3] ? b[3].length : 0);
                }, 0)
              );
            }, 0)
          : items.length;
      var label = "📰 AINews";
      if (k === "p") label = "🎙️ 播客";
      else if (k === "x") label = "🐦 X";
      else if (k === "b") label = "📝 博客";
      else if (k === "r") label = "追踪";
      tabs.push({ k: k, label: label, items: items, count: count });
    });
    return tabs;
  }

  function tweetCount(day) {
    var n = 0;
    var parts = [day].concat(day.A || []);
    parts.forEach(function (p) {
      (p.S || []).forEach(function (s) {
        (s.B || []).forEach(function (b) {
          n += b[3] ? b[3].length : 0;
        });
      });
    });
    return n;
  }

  function dayNavLabel(day) {
    var segs = String(day.d || "").split("-");
    if (segs.length !== 3) return day.d || "";
    return Number(segs[1]) + "月" + Number(segs[2]) + "日 " + (day.w || "");
  }

  function renderHeader(part, isAdd) {
    var wrap = document.createElement("div");
    wrap.appendChild(createEl(isAdd ? "h2" : "h1", isAdd ? "addendum-title" : "day-title", part.T || ""));
    if (part.H && part.H.length) {
      var meta = createEl("div", "header-meta");
      part.H.forEach(function (line) {
        var row = document.createElement("div");
        appendRich(row, line);
        meta.appendChild(row);
      });
      wrap.appendChild(meta);
    }
    return wrap;
  }

  function renderSummary(sec) {
    var card = createEl("section", "summary-card");
    card.appendChild(createEl("h2", "summary-heading", sec.h || "🎯 一句话总结"));
    (sec.L || []).forEach(function (p) {
      card.appendChild(renderBlock(p));
    });
    return card;
  }

  function renderTweet(tw) {
    var en = tw[0];
    var parts = tw[1] || [];
    var metrics = tw[2] || [];
    var url = tw[3];

    var wrap = createEl("div", "tweet-item");
    var firstQuoteIdx = -1;
    for (var idx = 0; idx < parts.length; idx++) {
      if (typeof parts[idx] !== "string") {
        firstQuoteIdx = idx;
        break;
      }
    }
    var cut = firstQuoteIdx < 0 ? parts.length : firstQuoteIdx;

    parts.forEach(function (p, i) {
      if (i === cut && en) {
        wrap.appendChild(createEnToggle(en, { compact: false }));
      }
      if (typeof p === "string") {
        if (p.indexOf("↳") === 0) {
          var note = createEl("div", "tweet-note");
          appendRich(note, p);
          wrap.appendChild(note);
        } else {
          wrap.appendChild(renderBlock(p));
        }
      } else if (Array.isArray(p)) {
        var qBox = createEl("div", "quote-box");
        qBox.appendChild(createEl("div", "quote-label", "↳ 引用 " + (p[0] || "")));
        var qBody = createEl("div", "quote-body");
        qBody.appendChild(renderBlock(p[2] || ""));
        qBox.appendChild(qBody);
        if (p[1]) {
          qBox.appendChild(createEnToggle(p[1], { compact: false }));
        }
        wrap.appendChild(qBox);
      }
    });

    if (cut === parts.length && en) {
      wrap.appendChild(createEnToggle(en, { compact: false }));
    }

    var metaRow = createEl("div", "tweet-metrics");
    metrics.forEach(function (m) {
      var num = typeof m[1] === "number" ? m[1].toLocaleString("en-US") : String(m[1] || "");
      metaRow.appendChild(createEl("span", "", (m[0] || "") + " " + num));
    });
    if (url) {
      metaRow.appendChild(createExternalLink(url, "查看 ↗", "tweet-link"));
    }
    wrap.appendChild(metaRow);
    return wrap;
  }

  function renderXSection(sec) {
    var wrap = document.createElement("section");
    wrap.appendChild(createEl("h2", "sec-h2", sec.h || "🐦 X / Twitter"));
    (sec.B || []).forEach(function (b) {
      var card = createEl("article", "card");
      var head = createEl("div", "builder-head");
      head.appendChild(createEl("span", "builder-name", b[0] || ""));
      var handle = String(b[1] || "");
      if (/^@\w+$/.test(handle)) {
        head.appendChild(createExternalLink("https://x.com/" + handle.slice(1), handle, "builder-handle"));
      } else {
        head.appendChild(createEl("span", "builder-handle", handle));
      }
      card.appendChild(head);

      (b[2] || []).forEach(function (bio) {
        var bioEl = createEl("div", "builder-bio");
        appendRich(bioEl, bio);
        card.appendChild(bioEl);
      });

      (b[3] || []).forEach(function (tw) {
        card.appendChild(renderTweet(tw));
      });
      wrap.appendChild(card);
    });
    return wrap;
  }

  function renderNewsItem(it) {
    var item = createEl("div", "news-item");
    var imgs = it.img || [];
    var hasAfter = imgs.length > 0 || Boolean(it.src) || Boolean(it.en);
    if (it.zh) {
      item.appendChild(renderBlock(it.zh, hasAfter ? "tight" : "none"));
    }
    imgs.forEach(function (im) {
      var safeSrc = safeHref(im && im.src);
      if (!safeSrc) return;
      var imgWrap = createEl("div", "news-img-wrap");
      var img = document.createElement("img");
      img.className = "news-img";
      img.src = safeSrc;
      img.alt = (im && im.alt) || "配图";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      imgWrap.appendChild(img);
      item.appendChild(imgWrap);
    });
    if (it.en) {
      item.appendChild(createEnToggle(it.en, { compact: true, prefixText: it.src || "" }));
    } else if (it.src) {
      var srcDiv = createEl("div", "news-src-only");
      appendRich(srcDiv, it.src);
      item.appendChild(srcDiv);
    }
    return item;
  }

  function renderTopicBlock(blk, isFirst) {
    var isH5 = blk.lvl === 5;
    var cls = "topic-block";
    if (blk.h) cls += isH5 ? " h5" : " h4";
    if (isFirst) cls += " first";
    var wrap = createEl("div", cls);
    if (blk.h) {
      wrap.appendChild(createEl("div", isH5 ? "topic-h5-title" : "topic-h4-title", blk.h));
    }
    (blk.items || []).forEach(function (it) {
      wrap.appendChild(renderNewsItem(it));
    });
    return wrap;
  }

  function renderIssueSection(heading, issue) {
    var wrap = document.createElement("section");
    wrap.appendChild(createEl("h2", "sec-h2", heading || issue.title || ""));
    var meta = createEl("div", "issue-meta");
    if (issue.url) {
      meta.appendChild(createExternalLink(issue.url, "原文链接"));
      if (issue.meta) {
        meta.appendChild(document.createTextNode(" · "));
        appendRich(meta, issue.meta);
      }
    } else if (issue.meta) {
      appendRich(meta, issue.meta);
    }
    wrap.appendChild(meta);

    (issue.lead || []).forEach(function (it) {
      wrap.appendChild(renderNewsItem(it));
    });
    (issue.secs || []).forEach(function (grp) {
      var gEl = createEl("div", "ainews-group");
      if (grp.h) gEl.appendChild(createEl("h3", "sec-h3", grp.h));
      (grp.blocks || []).forEach(function (b, j) {
        gEl.appendChild(renderTopicBlock(b, j === 0));
      });
      wrap.appendChild(gEl);
    });
    return wrap;
  }

  function renderSection(sec) {
    if (sec.k === "r" && sec.R) return renderIssueSection(sec.h, sec.R);
    if (sec.k === "n" && sec.N) return renderIssueSection(sec.h, sec.N);
    if (sec.k === "x" && sec.B) return renderXSection(sec);

    var wrap = document.createElement("section");
    wrap.appendChild(createEl("h2", "sec-h2", sec.h || ""));
    var body = createEl("div", sec.k === "p" || sec.t ? "card" : "");
    if (sec.t) {
      body.appendChild(createEl("h3", "sec-h3", sec.t));
    }
    (sec.L || []).forEach(function (p) {
      body.appendChild(renderBlock(p));
    });
    wrap.appendChild(body);
    return wrap;
  }

  /* Theme management */
  function loadTheme() {
    try {
      var saved = window.localStorage.getItem("digest-theme");
      if (saved === "light" || saved === "dark" || saved === "auto") {
        state.theme = saved;
      }
    } catch (_err) {
      state.theme = "auto";
    }
    applyTheme();
  }

  function applyTheme() {
    var root = document.documentElement;
    if (state.theme === "light" || state.theme === "dark") {
      root.setAttribute("data-theme", state.theme);
    } else {
      root.removeAttribute("data-theme");
    }
  }

  function effectiveDark() {
    if (state.theme === "dark") return true;
    if (state.theme === "light") return false;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function toggleTheme() {
    state.theme = effectiveDark() ? "light" : "dark";
    try {
      window.localStorage.setItem("digest-theme", state.theme);
    } catch (_err) {
      // ignore storage errors in private mode
    }
    applyTheme();
    renderApp(false);
  }

  /* Hash routing */
  function dateFromHash() {
    var raw = (window.location.hash || "").replace(/^#/, "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    return "";
  }

  function selectDay(dateStr, opts) {
    var found = state.days.some(function (d) {
      return d.d === dateStr;
    });
    if (!found && state.days.length) {
      dateStr = state.days[0].d;
    }
    if (!dateStr) return;
    state.selectedDate = dateStr;
    state.activeTab = "";
    state.expandAllEn = false;

    if (!opts || opts.updateHash !== false) {
      var targetHash = "#" + dateStr;
      if (window.location.hash !== targetHash) {
        if (window.history && window.history.pushState) {
          window.history.pushState(null, "", targetHash);
        } else {
          window.location.hash = targetHash;
        }
      }
    }
    renderApp(!opts || opts.scrollTop !== false);
  }

  function renderApp(scrollToTop) {
    var app = document.getElementById("app");
    if (!app) return;
    while (app.firstChild) app.removeChild(app.firstChild);

    if (!state.days.length) {
      app.appendChild(createEl("div", "error-state", "暂无可展示的日报数据。"));
      return;
    }

    var dayIdx = -1;
    for (var i = 0; i < state.days.length; i++) {
      if (state.days[i].d === state.selectedDate) {
        dayIdx = i;
        break;
      }
    }
    if (dayIdx < 0) dayIdx = 0;
    var day = state.days[dayIdx];
    state.selectedDate = day.d;
    var nextDay = dayIdx < state.days.length - 1 ? state.days[dayIdx + 1] : null;

    var layout = createEl("div", "layout");

    /* Sidebar */
    var nav = createEl("nav", "sidebar");
    nav.setAttribute("aria-label", "日期归档导航");
    nav.appendChild(createEl("div", "sidebar-brand", "AI Builders 每日精选"));
    var newest = state.days[0].d;
    var oldest = state.days[state.days.length - 1].d;
    nav.appendChild(
      createEl(
        "div",
        "sidebar-meta",
        state.days.length + " 天 · " + oldest + " 至 " + newest + " · 默认中文，点「英文原文 ▸」对照"
      )
    );

    var navList = createEl("div", "day-nav-list");
    state.days.forEach(function (d) {
      var btn = createEl("button", d.d === day.d ? "day-nav-btn active" : "day-nav-btn");
      btn.type = "button";
      btn.appendChild(createEl("div", "", dayNavLabel(d)));
      btn.appendChild(createEl("div", "day-nav-sub", tweetCount(d) + " 条推文"));
      btn.addEventListener("click", function () {
        selectDay(d.d, { updateHash: true, scrollTop: true });
      });
      navList.appendChild(btn);
    });
    nav.appendChild(navList);
    layout.appendChild(nav);

    /* Main pane */
    var main = createEl("main", "main-pane");

    /* Toolbar */
    var toolbar = createEl("div", "top-toolbar");
    var enAllBtn = createEl("button", state.expandAllEn ? "tool-btn active" : "tool-btn");
    enAllBtn.type = "button";
    enAllBtn.textContent = state.expandAllEn ? "收起本页英文" : "展开本页英文";
    enAllBtn.addEventListener("click", function () {
      state.expandAllEn = !state.expandAllEn;
      enAllBtn.textContent = state.expandAllEn ? "收起本页英文" : "展开本页英文";
      if (state.expandAllEn) enAllBtn.classList.add("active");
      else enAllBtn.classList.remove("active");
      var toggles = main.querySelectorAll('[data-en-toggle="1"]');
      for (var t = 0; t < toggles.length; t++) {
        if (typeof toggles[t]._setEnOpen === "function") {
          toggles[t]._setEnOpen(state.expandAllEn);
        }
      }
    });
    toolbar.appendChild(enAllBtn);

    var themeBtn = createEl("button", "tool-btn");
    themeBtn.type = "button";
    themeBtn.textContent = effectiveDark() ? "☀️ 浅色" : "🌙 深色";
    themeBtn.setAttribute("aria-label", "切换浅色或深色主题");
    themeBtn.addEventListener("click", toggleTheme);
    toolbar.appendChild(themeBtn);
    main.appendChild(toolbar);

    /* Header & Summary */
    main.appendChild(renderHeader(day, false));
    var sums = collectItems(day).filter(function (x) {
      return x.s.k === "s";
    });
    sums.forEach(function (x) {
      main.appendChild(renderSummary(x.s));
    });

    /* Tabs */
    var tabs = buildTabs(day);
    var active = null;
    for (var j = 0; j < tabs.length; j++) {
      if (tabs[j].k === state.activeTab) {
        active = tabs[j];
        break;
      }
    }
    if (!active && tabs.length) {
      active = tabs[0];
      state.activeTab = active.k;
    }

    var tabBar = null;
    if (tabs.length) {
      tabBar = createEl("div", "tab-bar");
      tabBar.setAttribute("role", "tablist");
      tabs.forEach(function (t) {
        var on = active && t.k === active.k;
        var tBtn = createEl("button", "tab-btn", t.label + " (" + t.count + ")");
        tBtn.type = "button";
        tBtn.setAttribute("role", "tab");
        tBtn.setAttribute("aria-selected", on ? "true" : "false");
        tBtn.addEventListener("click", function () {
          state.activeTab = t.k;
          state.expandAllEn = false;
          renderApp(false);
        });
        tabBar.appendChild(tBtn);
      });
      main.appendChild(tabBar);
    }

    /* Active tab content */
    if (active) {
      active.items.forEach(function (x, idx) {
        var holder = createEl("div", active.k === "r" && idx > 0 ? "tracking-sep" : "");
        if (x.add && (idx === 0 || active.items[idx - 1].p !== x.p)) {
          holder.appendChild(renderHeader(x.p, true));
        }
        holder.appendChild(renderSection(x.s));
        main.appendChild(holder);
      });
    }

    /* Bottom next tab / next day CTA */
    var activeIdx = active ? tabs.indexOf(active) : -1;
    var nextTab = activeIdx >= 0 && activeIdx < tabs.length - 1 ? tabs[activeIdx + 1] : null;

    if (nextTab) {
      var nb = createEl("div", "next-bar");
      var nBtn = createEl("button", "next-btn", "继续阅读：" + nextTab.label + " →");
      nBtn.type = "button";
      nBtn.addEventListener("click", function () {
        state.activeTab = nextTab.k;
        state.expandAllEn = false;
        renderApp(false);
        var tb = document.querySelector(".tab-bar");
        if (tb && tb.scrollIntoView) tb.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      nb.appendChild(nBtn);
      main.appendChild(nb);
    } else if (nextDay) {
      var segs = nextDay.d.split("-");
      var nextLabel = segs.length === 3 ? segs[1] + "/" + segs[2] : nextDay.d;
      var nb2 = createEl("div", "next-bar");
      var dBtn = createEl("button", "next-btn", "下一天：" + nextLabel + " →");
      dBtn.type = "button";
      dBtn.addEventListener("click", function () {
        selectDay(nextDay.d, { updateHash: true, scrollTop: true });
      });
      nb2.appendChild(dBtn);
      main.appendChild(nb2);
    }

    /* Footer */
    (day.F || []).forEach(function (f) {
      main.appendChild(createEl("div", "day-footer", f));
    });

    layout.appendChild(main);
    app.appendChild(layout);

    /* Sync toggle button visibility when no EnToggle exists in current view */
    if (!main.querySelector('[data-en-toggle="1"]')) {
      enAllBtn.hidden = true;
    }

    if (scrollToTop) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function boot() {
    loadTheme();
    window.addEventListener("hashchange", function () {
      var d = dateFromHash();
      if (d && d !== state.selectedDate) {
        selectDay(d, { updateHash: false, scrollTop: true });
      }
    });

    fetch("data/days.json", { cache: "no-cache" })
      .then(function (resp) {
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        return resp.json();
      })
      .then(function (days) {
        if (!Array.isArray(days) || !days.length) {
          throw new Error("归档数据为空");
        }
        state.days = days;
        var initial = dateFromHash() || days[0].d;
        selectDay(initial, { updateHash: false, scrollTop: false });
      })
      .catch(function (err) {
        var app = document.getElementById("app");
        if (!app) return;
        while (app.firstChild) app.removeChild(app.firstChild);
        app.appendChild(
          createEl("div", "error-state", "加载归档数据失败：" + (err && err.message ? err.message : String(err)))
        );
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
