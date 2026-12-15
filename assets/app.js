(function () {
  "use strict";

  var TAB_ORDER = ["p", "x", "b", "n", "r"];

  var state = {
    days: [],
    selectedDate: "",
    activeTab: "",
    activeAinewsIdx: 0,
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

  function findMatchingBracket(str, startIdx) {
    var depth = 0;
    for (var pos = startIdx; pos < str.length; pos++) {
      var ch = str.charAt(pos);
      if (ch === "\n") return -1;
      if (ch === "\\" && pos + 1 < str.length) {
        pos++;
        continue;
      }
      if (ch === "[") {
        depth++;
      } else if (ch === "]") {
        depth--;
        if (depth === 0) return pos;
      }
    }
    return -1;
  }

  function findMatchingParenUrl(str, openIdx) {
    if (str.charAt(openIdx) !== "(") return -1;
    var rest = str.slice(openIdx + 1);
    if (rest.indexOf("http://") !== 0 && rest.indexOf("https://") !== 0) return -1;
    var depth = 1;
    for (var pos = openIdx + 1; pos < str.length; pos++) {
      var ch = str.charAt(pos);
      if (/\s/.test(ch)) return -1;
      if (ch === "(") {
        depth++;
      } else if (ch === ")") {
        depth--;
        if (depth === 0) return pos;
      }
    }
    return -1;
  }

  function findInlineClosing(str, fromIdx, marker) {
    var mLen = marker.length;
    for (var pos = fromIdx; pos < str.length; pos++) {
      var ch = str.charAt(pos);
      if (ch === "\n") return -1;
      if (ch === "\\" && pos + 1 < str.length) {
        pos++;
        continue;
      }
      if (ch === "[") {
        var rb = findMatchingBracket(str, pos);
        if (rb > pos && str.charAt(rb + 1) === "(") {
          var rp = findMatchingParenUrl(str, rb + 1);
          if (rp > rb + 1) {
            pos = rp;
            continue;
          }
        }
      }
      if (str.slice(pos, pos + mLen) === marker) {
        if (mLen === 1 && str.slice(pos, pos + 2) === "**") {
          pos++;
          continue;
        }
        if (pos > fromIdx) {
          var prev = str.charAt(pos - 1);
          if (mLen === 2 || !/\s/.test(prev)) {
            return pos;
          }
        }
      }
    }
    return -1;
  }

  function scanBareUrl(str, startIdx) {
    if (str.slice(startIdx, startIdx + 7) !== "http://" && str.slice(startIdx, startIdx + 8) !== "https://") {
      return "";
    }
    var end = startIdx;
    while (end < str.length) {
      var ch = str.charAt(end);
      if (/[\s），。、；！？「」『』《》【】<>"']/.test(ch)) break;
      end++;
    }
    var raw = str.slice(startIdx, end);
    var opens = 0;
    var closes = 0;
    for (var k = 0; k < raw.length; k++) {
      if (raw.charAt(k) === "(") opens++;
      else if (raw.charAt(k) === ")") closes++;
    }
    while (raw.length > 8) {
      var tail = raw.charAt(raw.length - 1);
      if (tail === ")" && closes > opens) {
        raw = raw.slice(0, -1);
        closes--;
      } else if (tail === "." || tail === "," || tail === ";" || tail === ":") {
        raw = raw.slice(0, -1);
      } else {
        break;
      }
    }
    return raw;
  }

  function appendRich(parent, text, depth, inLink) {
    if (!text) return;
    var str = String(text);
    var curDepth = depth || 0;
    var insideLink = Boolean(inLink);
    if (curDepth > 6) {
      parent.appendChild(document.createTextNode(str));
      return;
    }

    var buf = "";
    function flushBuf() {
      if (buf) {
        parent.appendChild(document.createTextNode(buf));
        buf = "";
      }
    }

    var i = 0;
    while (i < str.length) {
      var ch = str.charAt(i);
      if (ch === "\\" && str.charAt(i + 1) === "*") {
        buf += "*";
        i += 2;
        continue;
      }
      if (ch === "`") {
        var tickEnd = str.indexOf("`", i + 1);
        var nlIdx = str.indexOf("\n", i + 1);
        if (tickEnd > i + 1 && (nlIdx < 0 || tickEnd < nlIdx)) {
          flushBuf();
          parent.appendChild(createEl("code", "inline-code", str.slice(i + 1, tickEnd)));
          i = tickEnd + 1;
          continue;
        }
      }
      if (ch === "*" && str.charAt(i + 1) === "*") {
        var boldEnd = findInlineClosing(str, i + 2, "**");
        if (boldEnd > i + 2) {
          flushBuf();
          var strong = document.createElement("strong");
          appendRich(strong, str.slice(i + 2, boldEnd), curDepth + 1, insideLink);
          parent.appendChild(strong);
          i = boldEnd + 2;
          continue;
        }
      }
      if (ch === "*" && str.charAt(i + 1) !== "*" && str.charAt(i + 1) && !/\s/.test(str.charAt(i + 1))) {
        var emEnd = findInlineClosing(str, i + 1, "*");
        if (emEnd > i + 1) {
          flushBuf();
          var em = document.createElement("em");
          appendRich(em, str.slice(i + 1, emEnd), curDepth + 1, insideLink);
          parent.appendChild(em);
          i = emEnd + 1;
          continue;
        }
      }
      if (ch === "[" && !insideLink) {
        var rb = findMatchingBracket(str, i);
        if (rb > i + 1 && str.charAt(rb + 1) === "(") {
          var rp = findMatchingParenUrl(str, rb + 1);
          if (rp > rb + 1) {
            var label = str.slice(i + 1, rb);
            var urlRaw = str.slice(rb + 2, rp);
            var safe = safeHref(urlRaw);
            if (safe) {
              flushBuf();
              var a = document.createElement("a");
              a.href = safe;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              appendRich(a, label, curDepth + 1, true);
              parent.appendChild(a);
              i = rp + 1;
              continue;
            }
          }
        }
      }
      if (ch === "h" && !insideLink) {
        var bare = scanBareUrl(str, i);
        if (bare) {
          var safeBare = safeHref(bare);
          if (safeBare) {
            flushBuf();
            parent.appendChild(createExternalLink(safeBare, bare));
            i += bare.length;
            continue;
          }
        }
      }
      buf += ch;
      i += 1;
    }
    flushBuf();
  }

  function splitTableRow(line) {
    var s = String(line || "").trim();
    if (s.indexOf("|") < 0) return null;
    if (s.charAt(0) === "|") s = s.slice(1);
    if (s.length > 0 && s.charAt(s.length - 1) === "|" && s.charAt(s.length - 2) !== "\\") {
      s = s.slice(0, -1);
    }
    var cells = [];
    var cur = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === "\\" && s.charAt(i + 1) === "|") {
        cur += "|";
        i++;
      } else if (ch === "|") {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells.length >= 2 ? cells : null;
  }

  function parseTableAlignments(sepLine, expectedCols) {
    var cells = splitTableRow(sepLine);
    if (!cells || cells.length !== expectedCols) return null;
    var aligns = [];
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i].replace(/\s+/g, "");
      if (!/^:?-{1,}:?$/.test(c)) return null;
      var leftColon = c.charAt(0) === ":";
      var rightColon = c.charAt(c.length - 1) === ":";
      if (leftColon && rightColon) aligns.push("center");
      else if (rightColon) aligns.push("right");
      else aligns.push("");
    }
    return aligns;
  }

  function buildTableElement(headerCells, aligns, bodyRows) {
    var wrap = createEl("div", "md-table-wrap");
    var table = createEl("table", "md-table");
    var thead = document.createElement("thead");
    var headTr = document.createElement("tr");
    headerCells.forEach(function (cellText, colIdx) {
      var th = document.createElement("th");
      if (aligns[colIdx]) th.style.textAlign = aligns[colIdx];
      appendRich(th, cellText);
      headTr.appendChild(th);
    });
    thead.appendChild(headTr);
    table.appendChild(thead);

    if (bodyRows.length) {
      var tbody = document.createElement("tbody");
      bodyRows.forEach(function (rowCells) {
        var tr = document.createElement("tr");
        for (var colIdx = 0; colIdx < headerCells.length; colIdx++) {
          var td = document.createElement("td");
          if (aligns[colIdx]) td.style.textAlign = aligns[colIdx];
          appendRich(td, colIdx < rowCells.length ? rowCells[colIdx] : "");
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
    }
    wrap.appendChild(table);
    return wrap;
  }

  function matchFenceStart(line) {
    var m = /^\s{0,3}(`{3,}|~{3,})([^\n]*)$/.exec(String(line || ""));
    if (!m) return null;
    var marker = m[1];
    var info = (m[2] || "").trim();
    if (marker.charAt(0) === "`" && info.indexOf("`") >= 0) return null;
    var lang = info ? info.split(/\s+/)[0] : "";
    return { ch: marker.charAt(0), len: marker.length, lang: lang };
  }

  function isFenceClose(line, fence) {
    var re = new RegExp("^\\s{0,3}" + (fence.ch === "`" ? "`" : "~") + "{" + fence.len + ",}\\s*$");
    return re.test(String(line || ""));
  }

  function buildCodeBlockElement(lang, codeLines) {
    var wrap = createEl("div", "md-code-wrap");
    if (lang) {
      var head = createEl("div", "md-code-head");
      head.appendChild(createEl("span", "md-code-lang", lang));
      wrap.appendChild(head);
    }
    var pre = createEl("pre", "md-code-pre");
    var code = createEl("code", "md-code-block", codeLines.join("\n"));
    pre.appendChild(code);
    wrap.appendChild(pre);
    return wrap;
  }

  function renderBlock(text, mbMode) {
    var cls = "text-block";
    if (mbMode === "tight") cls += " mb-tight";
    else if (mbMode === "none") cls += " mb-none";
    var wrap = createEl("div", cls);
    var lines = String(text || "").split("\n");
    var idx = 0;
    var lastInlineTarget = null;
    var firstListIndent = -1;
    var hasRenderedContent = false;

    while (idx < lines.length) {
      var line = lines[idx];

      // 1) Fenced code block
      var fence = matchFenceStart(line);
      if (fence) {
        var codeLines = [];
        idx++;
        while (idx < lines.length && !isFenceClose(lines[idx], fence)) {
          codeLines.push(lines[idx]);
          idx++;
        }
        if (idx < lines.length) idx++;
        wrap.appendChild(buildCodeBlockElement(fence.lang, codeLines));
        lastInlineTarget = null;
        hasRenderedContent = true;
        continue;
      }

      // 2) Blank line -> paragraph gap only between non-empty siblings
      if (!line.trim()) {
        var look = idx + 1;
        while (look < lines.length && !lines[look].trim()) look++;
        if (hasRenderedContent && look < lines.length) {
          wrap.appendChild(createEl("div", "para-gap"));
        }
        idx = look;
        continue;
      }

      // 3) Markdown table
      if (idx + 1 < lines.length) {
        var hdrCells = splitTableRow(line);
        if (hdrCells) {
          var aligns = parseTableAlignments(lines[idx + 1], hdrCells.length);
          if (aligns) {
            var bodyRows = [];
            idx += 2;
            while (idx < lines.length) {
              var trimmedRow = lines[idx].trim();
              if (!trimmedRow || /^[-*+] /.test(trimmedRow) || matchFenceStart(lines[idx])) break;
              var rowCells = splitTableRow(lines[idx]);
              if (!rowCells) break;
              bodyRows.push(rowCells);
              idx++;
            }
            wrap.appendChild(buildTableElement(hdrCells, aligns, bodyRows));
            lastInlineTarget = null;
            hasRenderedContent = true;
            continue;
          }
        }
      }

      // 4) Unordered or ordered list item with multi-level indentation
      var ulMatch = /^(\s*)[-*+] (.*)$/.exec(line);
      var olMatch = !ulMatch ? /^(\s*)(\d+)\.\s+(.*)$/.exec(line) : null;
      if (ulMatch || olMatch) {
        var leadWs = (ulMatch ? ulMatch[1] : olMatch[1]).replace(/\t/g, "  ");
        var lvl = Math.min(3, Math.floor(leadWs.length / 2));
        if (firstListIndent < 0) firstListIndent = lvl;
        var rowCls = "bullet-row lvl-" + lvl + (lvl > 0 ? " nested" : "") + (olMatch ? " ordered" : "");
        var row = createEl("div", rowCls);
        var marker = olMatch ? olMatch[2] + "." : (lvl === 0 ? "•" : (lvl === 1 ? "◦" : (lvl === 2 ? "–" : "·")));
        row.appendChild(createEl("span", "bullet-dot", marker));
        var body = createEl("span", "bullet-body");
        appendRich(body, ulMatch ? ulMatch[2] : olMatch[3]);
        row.appendChild(body);
        wrap.appendChild(row);
        lastInlineTarget = body;
        hasRenderedContent = true;
      } else {
        var div = document.createElement("div");
        appendRich(div, line);
        wrap.appendChild(div);
        lastInlineTarget = div;
        hasRenderedContent = true;
      }
      idx++;
    }

    wrap._lastInlineTarget = lastInlineTarget;
    wrap._firstListIndent = firstListIndent;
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

  function cleanAinewsTitle(raw) {
    var s = String(raw || "").trim();
    s = s.replace(/^📰\s*/, "");
    s = s.replace(/^AINews\s*(?:[·|｜—:-]\s*)?/i, "");
    s = s.replace(/^\[AINews\]\s*(?:[·|｜—:-]\s*)?/i, "");
    s = s.replace(/\s{2,}/g, " ").trim();
    return s || String(raw || "").trim();
  }

  function countCjkChars(str) {
    var m = String(str || "").match(/[\u4e00-\u9fff]/g);
    return m ? m.length : 0;
  }

  function countLatinWords(str) {
    var m = String(str || "").match(/[A-Za-z][A-Za-z0-9'-]*/g);
    return m ? m.length : 0;
  }

  function normalizeBilingualNumbering(zhText, enText) {
    var zh = zhText.trim();
    var en = enText.trim();
    var mZh = /^(\d+\.\s+)(.+)$/.exec(zh);
    var mEn = /^(\d+\.\s+)(.+)$/.exec(en);
    if (mZh && mEn && mZh[1].trim() === mEn[1].trim()) {
      en = mEn[2].trim();
    } else if (!mZh && mEn) {
      zh = mEn[1] + zh;
      en = mEn[2].trim();
    }
    return { main: zh, sub: en };
  }

  var BILINGUAL_SINGLE_WORD_SECTIONS =
    /^(?:context|industry|summary|highlights|overview|background|recap|benchmarks?|specs?|pricing|safety|evals?|reviews?|takeaways?|introduction|conclusion|appendix|links|resources)$/i;
  var BILINGUAL_TWO_WORD_SECTION_TERMS =
    /\b(?:recap|summary|evals?|reviews?|benchmarks?|specs?|claims|news|updates?|releases?|signals?|roundup|threads?|highlights?|pricing|safety|agents?|models?|debates?|fallout|reactions?|launches?|notes?|analysis|report|guide|tweets|criticism|pushback|skepticism|concerns|limitations|caveats|risks|issues|policy|politics|governance|adoption|tooling|hardware|research|papers|ecosystem|community)\b/i;

  function isBilingualEnglishSide(rawEn) {
    var s = String(rawEn || "").trim();
    if (!s || countCjkChars(s) > 0) return false;
    var clean = s.replace(/^\d+\.\s+/, "").trim();
    if (!clean) return false;
    // Allow explicit single-word generic section headings (e.g. "Context", "Overview")
    if (BILINGUAL_SINGLE_WORD_SECTIONS.test(clean)) return true;
    // Reject bare subreddit paths like "r/LocalLLaMA" or "/r/LocalLLaMA"
    if (/^\/?r\/[A-Za-z0-9_+-]+$/i.test(clean)) return false;
    var alphaWords = clean.match(/[A-Za-z]{2,}/g) || [];
    if (alphaWords.length >= 3) return true;
    if (alphaWords.length === 2 && BILINGUAL_TWO_WORD_SECTION_TERMS.test(clean)) return true;
    return false;
  }

  function parseBilingualHeading(raw) {
    var text = String(raw || "").trim();
    if (!text) return { main: "", sub: "" };

    // 1) Pipe delimiter: "EN｜ZH" or "EN | ZH" (or reversed)
    var pipeParts = text.indexOf("｜") >= 0 ? text.split("｜") : (text.indexOf(" | ") >= 0 ? text.split(" | ") : null);
    if (pipeParts && pipeParts.length === 2) {
      var p0 = pipeParts[0].trim();
      var p1 = pipeParts[1].trim();
      if (isBilingualEnglishSide(p0) && countCjkChars(p1) >= 2) {
        return normalizeBilingualNumbering(p1, p0);
      }
      if (isBilingualEnglishSide(p1) && countCjkChars(p0) >= 2) {
        return normalizeBilingualNumbering(p0, p1);
      }
    }

    // 2) Middle dot delimiter: "EN · ZH" (or reversed)
    if (text.indexOf(" · ") >= 0) {
      var dotIdx = -1;
      var pos = text.indexOf(" · ");
      while (pos >= 0) {
        var left = text.slice(0, pos).trim();
        var right = text.slice(pos + 3).trim();
        if (
          (isBilingualEnglishSide(left) && countCjkChars(right) >= 2) ||
          (isBilingualEnglishSide(right) && countCjkChars(left) >= 2)
        ) {
          dotIdx = pos;
          break;
        }
        pos = text.indexOf(" · ", pos + 3);
      }
      if (dotIdx >= 0) {
        var dLeft = text.slice(0, dotIdx).trim();
        var dRight = text.slice(dotIdx + 3).trim();
        if (isBilingualEnglishSide(dLeft)) {
          return normalizeBilingualNumbering(dRight, dLeft);
        }
        return normalizeBilingualNumbering(dLeft, dRight);
      }
    }

    // 3) Trailing parenthetical full English subtitle: "ZH (EN)" or "ZH（EN）"
    var parenMatch = /^(.+?)\s*[(（]([A-Za-z0-9][^()（）]{6,})[)）]\s*$/.exec(text);
    if (parenMatch) {
      var zhPart = parenMatch[1].trim();
      var enPart = parenMatch[2].trim();
      if (countCjkChars(zhPart) >= 3 && countCjkChars(enPart) === 0 && countLatinWords(enPart) >= 3) {
        return normalizeBilingualNumbering(zhPart, enPart);
      }
    }

    return { main: text, sub: "" };
  }

  function extractMarkdownLinks(str) {
    var s = String(str || "").trim();
    if (!s) return [];
    var out = [];
    var i = 0;
    while (i < s.length) {
      if (s.charAt(i) === "[") {
        var rb = findMatchingBracket(s, i);
        if (rb > i + 1 && s.charAt(rb + 1) === "(") {
          var rp = findMatchingParenUrl(s, rb + 1);
          if (rp > rb + 1) {
            var safe = safeHref(s.slice(rb + 2, rp));
            if (safe) {
              out.push({ label: s.slice(i + 1, rb).trim(), url: safe });
              i = rp + 1;
              continue;
            }
          }
        }
      }
      i++;
    }
    return out;
  }

  function isPureLinkText(str) {
    var s = String(str || "").trim();
    if (!s) return false;
    var stripped = s.replace(/\[[^\]]+\]\([^)]+\)/g, "").replace(/\s*·\s*/g, "").trim();
    return stripped === "" && extractMarkdownLinks(s).length > 0;
  }

  function isRedundantEnForSrc(en, src) {
    if (!en || !en.trim()) return true;
    if (!isPureLinkText(en)) return false;
    var enLinks = extractMarkdownLinks(en);
    var srcLinks = extractMarkdownLinks(src);
    if (!enLinks.length || !srcLinks.length) return false;
    var srcSet = {};
    srcLinks.forEach(function (lk) {
      srcSet[lk.url] = true;
    });
    return enLinks.every(function (lk) {
      return Boolean(srcSet[lk.url]);
    });
  }

  function formatSubtleEmbedLabel(rawLabel, url) {
    var clean = String(rawLabel || "").trim();
    var host = "";
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch (_e) {
      host = "";
    }
    var isX = host === "x.com" || host.endsWith(".x.com") || host === "twitter.com" || host.endsWith(".twitter.com");
    var isYt = host.indexOf("youtube.com") >= 0 || host === "youtu.be";
    if (isX && (!clean || /^(?:在\s*X\s*上查看(?:原帖|该帖|此帖)?|X\s*嵌入帖|View\s+post\s+on\s+X)\s*↗?$/i.test(clean))) {
      return "原帖 ↗";
    }
    if (isYt && (!clean || /^(?:观看视频|视频|YouTube\s*视频|Watch(?:\s+(?:video|on\s+YouTube))?)\s*↗?$/i.test(clean))) {
      return "视频 ↗";
    }
    if (!clean) return "查看 ↗";
    return clean.slice(-1) === "↗" ? clean : clean + " ↗";
  }

  function createEmbedLink(label, url, isInline) {
    var safe = safeHref(url);
    var shortText = formatSubtleEmbedLabel(label, safe || url || "");
    if (!safe) return createEl("span", "ainews-embed-link", shortText);
    var a = document.createElement("a");
    a.className = isInline ? "ainews-embed-link is-inline" : "ainews-embed-link";
    a.href = safe;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = String(label || shortText).trim();
    a.textContent = shortText;
    return a;
  }

  function createAinewsEnToggle(en, indentLevel) {
    var isOpen = Boolean(state.expandAllEn);
    var btn = createEl("button", "en-micro-btn", "EN");
    btn.type = "button";
    btn.setAttribute("aria-label", "展开或收起英文原文");

    var boxCls = "ainews-en-box";
    if (typeof indentLevel === "number" && indentLevel >= 0) {
      boxCls += " indent-" + Math.min(3, indentLevel + 1);
    }
    var box = createEl("div", boxCls);
    box.lang = "en";
    box.appendChild(renderBlock(en, "none"));

    function syncVisual() {
      btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      btn.title = isOpen ? "收起英文原文" : "查看英文原文";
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

    btn._setEnOpen = function (nextOpen) {
      isOpen = Boolean(nextOpen);
      syncVisual();
    };
    btn.dataset.enToggle = "1";
    syncVisual();
    return { btn: btn, box: box };
  }

  function isPureEmbedItem(it) {
    if (!it) return false;
    var imgs = it.img || [];
    return !it.zh && !imgs.length && Boolean(it.src) && isPureLinkText(it.src) && isRedundantEnForSrc(it.en, it.src);
  }

  function renderNewsItem(it) {
    var item = createEl("div", "news-item");
    var imgs = it.img || [];

    if (isPureEmbedItem(it)) {
      var links = extractMarkdownLinks(it.src);
      var group = createEl("div", "ainews-embed-group");
      links.forEach(function (lk) {
        group.appendChild(createEmbedLink(lk.label, lk.url, false));
      });
      item.appendChild(group);
      return item;
    }

    var blockEl = null;
    var indentLevel = -1;
    if (it.zh) {
      blockEl = renderBlock(it.zh, "none");
      indentLevel = typeof blockEl._firstListIndent === "number" ? blockEl._firstListIndent : -1;
      if (indentLevel > 0) {
        item.classList.add("is-nested");
      }
      item.appendChild(blockEl);
    }

    var toggle = it.en ? createAinewsEnToggle(it.en, indentLevel) : null;
    var enBoxPlaced = false;
    var placedEnBtn = null;
    if (toggle && blockEl && blockEl._lastInlineTarget) {
      placedEnBtn = toggle.btn;
      blockEl._lastInlineTarget.appendChild(toggle.btn);
      // Place EN box right under text block (before images) so expanded EN stays in view
      item.appendChild(toggle.box);
      enBoxPlaced = true;
    }

    imgs.forEach(function (im) {
      var safeSrc = safeHref(im && im.src);
      if (!safeSrc) return;
      var imgWrap = createEl("figure", "news-img-wrap");
      var img = document.createElement("img");
      img.className = "news-img";
      img.src = safeSrc;
      var altText = (im && im.alt ? String(im.alt).trim() : "") || "配图";
      img.alt = altText;
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      imgWrap.appendChild(img);
      if (altText && altText !== "图" && altText !== "配图") {
        imgWrap.appendChild(createEl("figcaption", "news-img-caption", altText));
      }
      item.appendChild(imgWrap);
    });

    var srcEl = null;
    var inlineTarget = blockEl && blockEl._lastInlineTarget && !imgs.length ? blockEl._lastInlineTarget : null;
    if (it.src) {
      if (isPureLinkText(it.src)) {
        var srcLinks = extractMarkdownLinks(it.src);
        if (inlineTarget) {
          srcLinks.forEach(function (lk) {
            var linkEl = createEmbedLink(lk.label, lk.url, true);
            if (placedEnBtn && placedEnBtn.parentNode === inlineTarget && typeof inlineTarget.insertBefore === "function") {
              inlineTarget.insertBefore(linkEl, placedEnBtn);
            } else {
              inlineTarget.appendChild(linkEl);
            }
          });
        } else {
          srcEl = createEl("div", "ainews-embed-group");
          srcLinks.forEach(function (lk) {
            srcEl.appendChild(createEmbedLink(lk.label, lk.url, false));
          });
          item.appendChild(srcEl);
        }
      } else {
        srcEl = createEl("div", "news-src-only");
        appendRich(srcEl, it.src);
        item.appendChild(srcEl);
      }
    }

    if (toggle && !enBoxPlaced) {
      placedEnBtn = toggle.btn;
      if (srcEl && srcEl.className === "news-src-only") {
        srcEl.appendChild(toggle.btn);
      } else {
        var tail = createEl("div", "ainews-en-tail");
        tail.appendChild(toggle.btn);
        item.appendChild(tail);
      }
      item.appendChild(toggle.box);
    }

    item._inlineTarget = inlineTarget;
    item._enBtn = placedEnBtn;
    return item;
  }

  function extractPseudoSubheading(it) {
    if (!it || it.src || (it.img && it.img.length) || !it.zh) return null;
    var s = String(it.zh).trim();
    if (!s || s.indexOf("\n") >= 0) return null;
    if (/^([-*+]|\d+\.|`{3}|~{3}|\|)/.test(s)) return null;
    if (s.slice(0, 2) !== "**" || s.slice(-2) !== "**" || s.length <= 4) return null;
    var inner = s.slice(2, -2).trim();
    if (!inner || inner.indexOf("**") >= 0) return null;
    if (inner.length < 2 || inner.length > 64) return null;
    if (/[。！？.!?]$/.test(inner)) return null;
    return inner;
  }

  function splitPseudoHeadings(items) {
    var list = items || [];
    var groups = [];
    var cur = null;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var pseudo = extractPseudoSubheading(it);
      // Only promote to card heading when followed by at least one real non-heading content item
      var hasFollowingContent = false;
      if (pseudo && i + 1 < list.length && !extractPseudoSubheading(list[i + 1])) {
        hasFollowingContent = true;
      }
      if (pseudo && hasFollowingContent) {
        cur = { heading: pseudo, headingEn: it.en || "", items: [] };
        groups.push(cur);
      } else {
        if (!cur) {
          cur = { heading: "", headingEn: "", items: [] };
          groups.push(cur);
        }
        cur.items.push(it);
      }
    }
    return groups.filter(function (g) {
      return g.heading || g.items.length;
    });
  }

  function appendItemsContainer(parent, items, isLead) {
    var listWrap = isLead ? parent : createEl("div", "ainews-items-list");
    var idx = 0;
    var arr = items || [];
    var lastRendered = null;
    while (idx < arr.length) {
      if (isPureEmbedItem(arr[idx])) {
        var batchLinks = [];
        while (idx < arr.length && isPureEmbedItem(arr[idx])) {
          extractMarkdownLinks(arr[idx].src).forEach(function (lk) {
            batchLinks.push(lk);
          });
          idx++;
        }
        // Merge subtle link inline into the preceding text paragraph when available
        if (lastRendered && lastRendered._inlineTarget && batchLinks.length === 1) {
          var inlineLink = createEmbedLink(batchLinks[0].label, batchLinks[0].url, true);
          var target = lastRendered._inlineTarget;
          if (lastRendered._enBtn && lastRendered._enBtn.parentNode === target && typeof target.insertBefore === "function") {
            target.insertBefore(inlineLink, lastRendered._enBtn);
          } else {
            target.appendChild(inlineLink);
          }
          lastRendered = null;
          continue;
        }
        var embedGroup = createEl("div", "ainews-embed-group");
        batchLinks.forEach(function (lk) {
          embedGroup.appendChild(createEmbedLink(lk.label, lk.url, false));
        });
        listWrap.appendChild(embedGroup);
        lastRendered = null;
        continue;
      }
      var itemEl = renderNewsItem(arr[idx]);
      listWrap.appendChild(itemEl);
      lastRendered = itemEl;
      idx++;
    }
    if (!isLead) parent.appendChild(listWrap);
  }

  function buildTopicCard(titleRaw, titleEn, items, isSubcard, isFirst) {
    var cls = isSubcard ? "ainews-subcard" : "ainews-card";
    if (isFirst) cls += " first";
    var card = createEl("div", cls);
    if (titleRaw) {
      var parsed = parseBilingualHeading(titleRaw);
      var head = createEl("div", "ainews-card-head");
      var hEl = createEl("h4", "ainews-card-title");
      appendRich(hEl, parsed.main);
      var enToggle = null;
      if (titleEn) {
        enToggle = createAinewsEnToggle(titleEn, -1);
        hEl.appendChild(enToggle.btn);
      }
      head.appendChild(hEl);
      if (parsed.sub) {
        var subEl = createEl("div", "ainews-card-sub", parsed.sub);
        subEl.title = parsed.sub;
        head.appendChild(subEl);
      }
      if (enToggle) {
        head.appendChild(enToggle.box);
      }
      card.appendChild(head);
    }
    if (items && items.length) {
      appendItemsContainer(card, items, false);
    }
    return card;
  }

  function renderTopicBlock(blk, isFirst) {
    var isH5 = blk.lvl === 5;
    if (blk.h) {
      return [buildTopicCard(blk.h, "", blk.items || [], isH5, isFirst)];
    }
    var splits = splitPseudoHeadings(blk.items || []);
    return splits.map(function (sp, idx) {
      return buildTopicCard(sp.heading, sp.headingEn, sp.items, false, isFirst && idx === 0);
    });
  }

  function renderIssueSection(heading, issue, opts) {
    var onToggleAllEn = opts && opts.onToggleAllEn;
    var wrap = createEl("article", "ainews-article");

    /* Editorial hero header */
    var hero = createEl("header", "ainews-hero");
    var cleanTitle = cleanAinewsTitle(issue.title || heading || "");
    hero.appendChild(createEl("h2", "ainews-title", cleanTitle));

    var metaRow = createEl("div", "ainews-hero-meta");
    var leftMeta = createEl("div", "ainews-hero-left");
    if (issue.meta) {
      var timeEl = createEl("span", "ainews-meta-time");
      appendRich(timeEl, issue.meta);
      leftMeta.appendChild(timeEl);
    }
    if (issue.url) {
      leftMeta.appendChild(createExternalLink(issue.url, "阅读原文 ↗", "ainews-origin-btn"));
    }
    if (leftMeta.childNodes.length) {
      metaRow.appendChild(leftMeta);
    }

    if (typeof onToggleAllEn === "function") {
      var issueEnBtn = createEl("button", state.expandAllEn ? "ainews-en-all-btn active" : "ainews-en-all-btn");
      issueEnBtn.type = "button";
      issueEnBtn.dataset.enAllSync = "1";
      issueEnBtn.textContent = state.expandAllEn ? "收起原文" : "展开全部原文";
      issueEnBtn.addEventListener("click", onToggleAllEn);
      metaRow.appendChild(issueEnBtn);
    }
    if (metaRow.childNodes.length) {
      hero.appendChild(metaRow);
    }
    wrap.appendChild(hero);

    /* Section quick-jump TOC when >= 2 named H3 groups exist */
    var rawSecs = issue.secs || [];
    var tocEntries = [];
    rawSecs.forEach(function (grp, idx) {
      if (grp && grp.h && String(grp.h).trim()) {
        var parsed = parseBilingualHeading(grp.h);
        tocEntries.push({
          idx: idx,
          anchorId: "ainews-sec-" + idx,
          label: parsed.main || grp.h,
          fullTitle: grp.h,
        });
      }
    });

    if (tocEntries.length >= 2) {
      var tocNav = createEl("nav", "ainews-toc");
      tocNav.setAttribute("aria-label", "篇内章节目录");
      tocNav.appendChild(createEl("span", "ainews-toc-label", "目录"));
      var tocList = createEl("div", "ainews-toc-list");
      tocEntries.forEach(function (entry) {
        var tocBtn = createEl("button", "ainews-toc-item", entry.label);
        tocBtn.type = "button";
        tocBtn.title = entry.fullTitle;
        tocBtn.addEventListener("click", function () {
          var target = document.getElementById(entry.anchorId);
          if (target && target.scrollIntoView) {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
        tocList.appendChild(tocBtn);
      });
      tocNav.appendChild(tocList);
      wrap.appendChild(tocNav);
    }

    /* Editorial lead */
    if (issue.lead && issue.lead.length) {
      var leadBox = createEl("div", "ainews-lead");
      appendItemsContainer(leadBox, issue.lead, true);
      wrap.appendChild(leadBox);
    }

    /* H3 groups & topic cards */
    rawSecs.forEach(function (grp, gIdx) {
      var gEl = createEl("section", "ainews-group");
      if (grp.h) {
        gEl.id = "ainews-sec-" + gIdx;
        var parsedGrp = parseBilingualHeading(grp.h);
        var gHead = createEl("div", "ainews-group-head");
        var gTitles = createEl("div", "ainews-group-titles");
        var h3 = createEl("h3", "ainews-group-title");
        appendRich(h3, parsedGrp.main);
        gTitles.appendChild(h3);
        if (parsedGrp.sub) {
          var gSub = createEl("div", "ainews-group-sub", parsedGrp.sub);
          gSub.title = parsedGrp.sub;
          gTitles.appendChild(gSub);
        }
        gHead.appendChild(gTitles);
        if (tocEntries.length >= 2) {
          var backBtn = createEl("button", "ainews-back-top", "↑ 顶部");
          backBtn.type = "button";
          backBtn.title = "返回篇头与目录";
          backBtn.addEventListener("click", function () {
            if (hero && hero.scrollIntoView) {
              hero.scrollIntoView({ behavior: "smooth", block: "start" });
            }
          });
          gHead.appendChild(backBtn);
        }
        gEl.appendChild(gHead);
      }

      var cardIdx = 0;
      (grp.blocks || []).forEach(function (b) {
        var cards = renderTopicBlock(b, cardIdx === 0);
        cards.forEach(function (c) {
          gEl.appendChild(c);
          cardIdx++;
        });
      });
      wrap.appendChild(gEl);
    });
    return wrap;
  }

  function renderSection(sec, opts) {
    if (sec.k === "r" && sec.R) return renderIssueSection(sec.h, sec.R, opts);
    if (sec.k === "n" && sec.N) return renderIssueSection(sec.h, sec.N, opts);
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
    state.activeAinewsIdx = 0;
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
        state.days.length + " 天 · " + oldest + " 至 " + newest + " · 默认中文，点「EN」或「英文原文」对照"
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

    function toggleAllEnInMain() {
      state.expandAllEn = !state.expandAllEn;
      enAllBtn.textContent = state.expandAllEn ? "收起本页英文" : "展开本页英文";
      if (state.expandAllEn) enAllBtn.classList.add("active");
      else enAllBtn.classList.remove("active");

      var syncBtns = main.querySelectorAll('[data-en-all-sync="1"]');
      for (var sb = 0; sb < syncBtns.length; sb++) {
        syncBtns[sb].textContent = state.expandAllEn ? "收起原文" : "展开全部原文";
        if (state.expandAllEn) syncBtns[sb].classList.add("active");
        else syncBtns[sb].classList.remove("active");
      }

      var toggles = main.querySelectorAll('[data-en-toggle="1"]');
      for (var t = 0; t < toggles.length; t++) {
        if (typeof toggles[t]._setEnOpen === "function") {
          toggles[t]._setEnOpen(state.expandAllEn);
        }
      }
    }

    enAllBtn.addEventListener("click", toggleAllEnInMain);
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
          if (state.activeTab === t.k) return;
          state.activeTab = t.k;
          state.activeAinewsIdx = 0;
          state.expandAllEn = false;
          renderApp(false);
        });
        tabBar.appendChild(tBtn);
      });
      main.appendChild(tabBar);
    }

    /* Active tab content */
    var isMultiAinews = Boolean(active && active.k === "n" && active.items.length >= 2);
    var curAinewsIdx = 0;
    if (isMultiAinews) {
      curAinewsIdx = state.activeAinewsIdx;
      if (curAinewsIdx < 0 || curAinewsIdx >= active.items.length) {
        curAinewsIdx = 0;
        state.activeAinewsIdx = 0;
      }

      var switcher = createEl("div", "ainews-switcher");
      switcher.setAttribute("role", "tablist");
      switcher.setAttribute("aria-label", "当日 AINews 篇目切换");
      switcher.appendChild(createEl("div", "ainews-switcher-meta", "当日共 " + active.items.length + " 篇 AINews，点按切换阅读"));

      var swList = createEl("div", "ainews-switcher-list");
      active.items.forEach(function (itemObj, aIdx) {
        var issueTitle = cleanAinewsTitle((itemObj.s.N && itemObj.s.N.title) || itemObj.s.h || ("第 " + (aIdx + 1) + " 篇"));
        var swBtn = createEl("button", aIdx === curAinewsIdx ? "ainews-switch-btn active" : "ainews-switch-btn");
        swBtn.type = "button";
        swBtn.setAttribute("role", "tab");
        swBtn.setAttribute("aria-selected", aIdx === curAinewsIdx ? "true" : "false");
        swBtn.title = issueTitle;
        swBtn.appendChild(createEl("span", "ainews-switch-badge", aIdx < 9 ? "0" + (aIdx + 1) : String(aIdx + 1)));
        swBtn.appendChild(createEl("span", "ainews-switch-title", issueTitle));
        if (itemObj.add) {
          swBtn.appendChild(createEl("span", "ainews-switch-tag", "增补"));
        }
        swBtn.addEventListener("click", function () {
          if (state.activeAinewsIdx === aIdx) return;
          state.activeAinewsIdx = aIdx;
          state.expandAllEn = false;
          renderApp(false);
          var swEl = document.querySelector(".ainews-switcher") || document.querySelector(".tab-bar");
          if (swEl && swEl.scrollIntoView) {
            swEl.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
        swList.appendChild(swBtn);
      });
      switcher.appendChild(swList);
      main.appendChild(switcher);

      var chosen = active.items[curAinewsIdx];
      var singleHolder = document.createElement("div");
      if (chosen.add) {
        singleHolder.appendChild(renderHeader(chosen.p, true));
      }
      singleHolder.appendChild(renderSection(chosen.s, { onToggleAllEn: toggleAllEnInMain }));
      main.appendChild(singleHolder);
    } else if (active) {
      active.items.forEach(function (x, idx) {
        var holder = createEl("div", active.k === "r" && idx > 0 ? "tracking-sep" : "");
        if (x.add && (idx === 0 || active.items[idx - 1].p !== x.p)) {
          holder.appendChild(renderHeader(x.p, true));
        }
        holder.appendChild(renderSection(x.s, { onToggleAllEn: toggleAllEnInMain }));
        main.appendChild(holder);
      });
    }

    /* Bottom next issue / next tab / next day CTA */
    var activeIdx = active ? tabs.indexOf(active) : -1;
    var nextTab = activeIdx >= 0 && activeIdx < tabs.length - 1 ? tabs[activeIdx + 1] : null;
    var hasNextAinews = isMultiAinews && curAinewsIdx < active.items.length - 1;
    var hasPrevAinews = isMultiAinews && curAinewsIdx > 0;

    if (hasNextAinews || hasPrevAinews || nextTab || nextDay) {
      var nb = createEl("div", "next-bar");
      if (hasPrevAinews) {
        var prevAIdx = curAinewsIdx - 1;
        var prevBtn = createEl("button", "next-btn next-btn-secondary", "← 上一篇 AINews（第 " + (prevAIdx + 1) + "/" + active.items.length + " 篇）");
        prevBtn.type = "button";
        prevBtn.addEventListener("click", function () {
          state.activeAinewsIdx = prevAIdx;
          state.expandAllEn = false;
          renderApp(false);
          var swEl = document.querySelector(".ainews-switcher") || document.querySelector(".tab-bar");
          if (swEl && swEl.scrollIntoView) swEl.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        nb.appendChild(prevBtn);
      }

      if (hasNextAinews) {
        var nextAIdx = curAinewsIdx + 1;
        var nextObj = active.items[nextAIdx];
        var nextIssueTitle = cleanAinewsTitle((nextObj.s.N && nextObj.s.N.title) || nextObj.s.h || "");
        var shortNext = nextIssueTitle.length > 36 ? nextIssueTitle.slice(0, 35) + "…" : nextIssueTitle;
        var nextAinewsLabel = "继续阅读：下一篇 AINews" + (shortNext ? " · " + shortNext : "") + " →";
        var naBtn = createEl("button", "next-btn", nextAinewsLabel);
        naBtn.type = "button";
        naBtn.addEventListener("click", function () {
          state.activeAinewsIdx = nextAIdx;
          state.expandAllEn = false;
          renderApp(false);
          var swEl = document.querySelector(".ainews-switcher") || document.querySelector(".tab-bar");
          if (swEl && swEl.scrollIntoView) swEl.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        nb.appendChild(naBtn);
      } else if (nextTab) {
        var nBtn = createEl("button", "next-btn", "继续阅读：" + nextTab.label + " →");
        nBtn.type = "button";
        nBtn.addEventListener("click", function () {
          state.activeTab = nextTab.k;
          state.activeAinewsIdx = 0;
          state.expandAllEn = false;
          renderApp(false);
          var tb = document.querySelector(".tab-bar");
          if (tb && tb.scrollIntoView) tb.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        nb.appendChild(nBtn);
      } else if (nextDay) {
        var segs = nextDay.d.split("-");
        var nextLabel = segs.length === 3 ? segs[1] + "/" + segs[2] : nextDay.d;
        var dBtn = createEl("button", "next-btn", "下一天：" + nextLabel + " →");
        dBtn.type = "button";
        dBtn.addEventListener("click", function () {
          selectDay(nextDay.d, { updateHash: true, scrollTop: true });
        });
        nb.appendChild(dBtn);
      }
      main.appendChild(nb);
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
      var syncBtnsEmpty = main.querySelectorAll('[data-en-all-sync="1"]');
      for (var se = 0; se < syncBtnsEmpty.length; se++) {
        syncBtnsEmpty[se].hidden = true;
      }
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
