/* resolve.iq AI — Apple Liquid Glass Client, Expanded AI Chat & Website-Wide Morphing */
(function () {
  "use strict";

  const API_BASE =
    window.location.protocol === "file:" ? "http://localhost:8000/api" : "/api";

  const M = () => window.ResolveMotion || {};
  const openWindows = new Set();
  const ACTIVE_CONV_KEY = "resolveiq_active_conv_id";

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Safe Markdown-to-HTML formatter for AI responses (supports fenced code, inline code,
   * headings, lists, blockquotes, bold, italic, and clickable INC-* links).
   */
  function renderMarkdown(raw) {
    const src = String(raw || "");
    const codeBlocks = [];
    const withPlaceholders = src.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push(
        `<pre><code${lang ? ` data-lang="${esc(lang)}"` : ""}>${esc(code.trimEnd())}</code></pre>`
      );
      return `\u0000CODEBLOCK_${idx}\u0000`;
    });

    const lines = withPlaceholders.split(/\r?\n/);
    const htmlParts = [];
    let listType = null;

    const formatInline = (text) => {
      let s = esc(text);
      s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
      s = s.replace(
        /\b(INC-\d{4}-\d{3,})\b/g,
        '<a href="../investigation-workspace/AIInvestigationWorkspace.html?id=$1" class="text-[#75DFF2] hover:underline font-mono">$1</a>'
      );
      return s;
    };

    const closeList = () => {
      if (listType) {
        htmlParts.push(`</${listType}>`);
        listType = null;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const cbMatch = line.match(/^\u0000CODEBLOCK_(\d+)\u0000$/);
      if (cbMatch) {
        closeList();
        htmlParts.push(codeBlocks[Number(cbMatch[1])] || "");
        continue;
      }
      if (!line) {
        closeList();
        continue;
      }
      if (line.startsWith("### ")) {
        closeList();
        htmlParts.push(`<h4>${formatInline(line.slice(4))}</h4>`);
      } else if (line.startsWith("## ") || line.startsWith("# ")) {
        closeList();
        htmlParts.push(`<h3>${formatInline(line.replace(/^#{1,3}\s+/, ""))}</h3>`);
      } else if (/^[-*]\s+/.test(line)) {
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          htmlParts.push("<ul>");
        }
        htmlParts.push(`<li>${formatInline(line.replace(/^[-*]\s+/, ""))}</li>`);
      } else if (/^\d+\.\s+/.test(line)) {
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          htmlParts.push("<ol>");
        }
        htmlParts.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ""))}</li>`);
      } else if (line.startsWith("> ")) {
        closeList();
        htmlParts.push(`<blockquote>${formatInline(line.slice(2))}</blockquote>`);
      } else {
        closeList();
        htmlParts.push(`<p>${formatInline(line)}</p>`);
      }
    }
    closeList();

    return `<div class="md-prose">${htmlParts.join("")}</div>`;
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    }
  }

  async function apiRequest(path, options = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      const msg =
        (data && (data.detail || data.error || data.message)) || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }

  window.ResonanceAPI = {
    get: (p) => apiRequest(p, { method: "GET" }),
    post: (p, body) =>
      apiRequest(p, { method: "POST", body: JSON.stringify(body || {}) }),
    patch: (p, body) =>
      apiRequest(p, { method: "PATCH", body: JSON.stringify(body || {}) }),
    del: (p) => apiRequest(p, { method: "DELETE" }),
  };

  /* =========================================================
     UNIFIED MODAL, POPOVER SCRIM & WINDOW MORPH CONTROLLERS
  ========================================================= */
  let activePopover = null; // { triggerEl, menuEl, align, onClose }

  function ensurePopoverScrim() {
    let scrim = document.getElementById("riq-popover-scrim");
    if (scrim) return scrim;
    scrim = document.createElement("div");
    scrim.id = "riq-popover-scrim";
    scrim.hidden = true;
    scrim.className = "popover-scrim";
    scrim.addEventListener("click", () => closeActivePopover());
    document.body.appendChild(scrim);
    return scrim;
  }

  function closeActivePopover() {
    if (!activePopover) return;
    const { triggerEl, menuEl, align } = activePopover;
    const scrim = ensurePopoverScrim();
    openWindows.delete(menuEl);
    activePopover = null;
    if (M().morphPopover) {
      M().morphPopover(triggerEl, menuEl, scrim, false, align);
    } else {
      menuEl.hidden = true;
      scrim.hidden = true;
    }
  }

  function togglePopover(triggerEl, menuEl, show, align = "right") {
    if (!menuEl) return;
    const scrim = ensurePopoverScrim();
    if (!show) {
      if (activePopover?.menuEl === menuEl) closeActivePopover();
      else {
        openWindows.delete(menuEl);
        if (M().morphPopover) M().morphPopover(triggerEl, menuEl, scrim, false, align);
        else {
          menuEl.hidden = true;
          scrim.hidden = true;
        }
      }
      return;
    }

    if (activePopover && activePopover.menuEl !== menuEl) {
      const prev = activePopover;
      openWindows.delete(prev.menuEl);
      prev.menuEl.hidden = true;
    }

    activePopover = { triggerEl, menuEl, align };
    openWindows.add(menuEl);
    if (M().morphPopover) {
      M().morphPopover(triggerEl, menuEl, scrim, true, align);
    } else {
      scrim.hidden = false;
      menuEl.hidden = false;
      M().positionPopoverFromTrigger?.(triggerEl, menuEl, align);
    }
    refreshIcons();
  }

  window.addEventListener("resize", () => {
    if (activePopover && !activePopover.menuEl.hidden) {
      M().positionPopoverFromTrigger?.(
        activePopover.triggerEl,
        activePopover.menuEl,
        activePopover.align
      );
    }
  });

  function openModal(sourceEl, backdropEl) {
    if (!backdropEl) return;
    if (activePopover) closeActivePopover();
    const dialog = backdropEl.querySelector("[data-modal-dialog]") || backdropEl;
    openWindows.add(backdropEl);
    if (M().morphOpen) {
      M().morphOpen(sourceEl, dialog, dialog === backdropEl ? null : backdropEl);
    } else {
      backdropEl.hidden = false;
      dialog.hidden = false;
    }
    refreshIcons();
  }

  function closeModal(backdropEl) {
    if (!backdropEl || backdropEl.hidden) return;
    const dialog = backdropEl.querySelector("[data-modal-dialog]") || backdropEl;
    openWindows.delete(backdropEl);
    if (M().morphClose) {
      M().morphClose(dialog, dialog === backdropEl ? null : backdropEl);
    } else {
      backdropEl.hidden = true;
      dialog.hidden = true;
    }
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openWindows.size) {
      const list = Array.from(openWindows);
      const last = list[list.length - 1];
      if (!last) return;
      if (last.id === "riq-assistant-panel" && typeof window.__closeAskAI === "function") {
        window.__closeAskAI();
      } else if (last.hasAttribute("data-popover")) {
        closeActivePopover();
      } else {
        closeModal(last);
      }
    }
  });

  function showToast(msg, isError = false) {
    let el = document.getElementById("riq-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "riq-toast";
      el.hidden = true;
      document.body.appendChild(el);
    }
    el.style.zIndex = "100";
    el.className = `fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-24 sm:translate-x-0 glass-overlay rounded-xl px-4 py-3 flex items-center gap-2.5 type-support max-w-md ${
      isError ? "text-[#FF94A1]" : "text-[#F7F8FC]"
    }`;
    el.innerHTML = `<i data-lucide="${
      isError ? "alert-circle" : "check-circle-2"
    }" class="w-4 h-4 shrink-0 ${
      isError ? "text-[#FF6B7D]" : "text-[#8DE2C1]"
    }"></i><span>${esc(msg)}</span>`;
    el.hidden = false;
    refreshIcons();
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.hidden = true;
    }, 4200);
  }

  function statusPill(sev, status) {
    const st = (status || "").toLowerCase();
    if (st === "resolved") {
      return `<span class="status-pill status-resolved"><span class="w-1.5 h-1.5 rounded-full bg-[#8DE2C1]"></span>Resolved</span>`;
    }
    const s = (sev || "Medium").toLowerCase();
    if (s === "critical")
      return `<span class="status-pill status-critical"><span class="w-1.5 h-1.5 rounded-full bg-[#FF6B7D]"></span>Critical</span>`;
    if (s === "high")
      return `<span class="status-pill status-high"><span class="w-1.5 h-1.5 rounded-full bg-[#FFBA82]"></span>High</span>`;
    if (s === "medium")
      return `<span class="status-pill status-medium"><span class="w-1.5 h-1.5 rounded-full bg-[#F7C97E]"></span>Medium</span>`;
    return `<span class="status-pill status-low"><span class="w-1.5 h-1.5 rounded-full bg-[#82AFFF]"></span>${esc(sev || "Low")}</span>`;
  }

  function getSelectedEnv() {
    return sessionStorage.getItem("resolveiq_env") || "Production";
  }

  function applySavedTheme() {
    const saved = localStorage.getItem("resolveiq_theme") || "midnight";
    document.documentElement.setAttribute("data-theme", saved);
  }
  applySavedTheme();

  function getUserInfo() {
    try {
      const raw = JSON.parse(localStorage.getItem("resolveiq_user") || "null");
      if (raw && raw.name) return raw;
    } catch (_) {}
    return {
      name: "Arjun Mehta",
      initials: "AM",
      role: "Principal SRE",
      email: "arjun.mehta@resolveiq.ai",
    };
  }

  function autoResizeTextarea(el) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }

  /* =========================================================
     NAVIGATION MORPHING & SPOTLIGHT SEARCH
  ========================================================= */
  function initNavigationMorphing() {
    document.addEventListener("click", (e) => {
      const link = e.target.closest("a.nav-pill, header a[href], [data-morph-link]");
      if (!link) return;
      const href = link.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (link.target === "_blank") return;
      try {
        const dest = new URL(link.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        e.preventDefault();
        if (activePopover) closeActivePopover();
        M().morphNavigate ? M().morphNavigate(dest.href, link) : (window.location.href = dest.href);
      } catch (_) {}
    });
  }

  function initSpotlightSearch() {
    const trigger = document.getElementById("global-search-trigger");
    if (!trigger || document.getElementById("global-search-modal")) return;

    const backdrop = document.createElement("div");
    backdrop.id = "global-search-modal";
    backdrop.hidden = true;
    backdrop.className =
      "glass-backdrop fixed inset-0 flex items-start justify-center pt-[12vh] px-4";
    backdrop.innerHTML = `
      <div class="glass-overlay rounded-2xl max-w-2xl w-full overflow-hidden flex flex-col" data-modal-dialog>
        <div class="px-4 py-3.5 border-b border-white/[0.1] flex items-center gap-3" data-morph-child>
          <i data-lucide="search" class="w-5 h-5 text-[#82AFFF] shrink-0"></i>
          <input id="global-search-input" type="search" placeholder="Search incidents, root causes, services, or Hindsight memories..." class="apple-input flex-1 px-3 py-2 text-[15px]" autocomplete="off">
          <button type="button" id="close-spotlight-btn" class="btn-secondary w-8 h-8 inline-flex items-center justify-center shrink-0" aria-label="Close search">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <div id="global-search-results" class="max-h-[52vh] overflow-y-auto divide-y divide-white/[0.08] p-2" data-morph-child>
          <p class="px-3 py-4 type-support">Type to search incidents and persistent Hindsight memory...</p>
        </div>
        <footer class="px-4 py-2.5 border-t border-white/[0.08] flex items-center justify-between type-meta" data-morph-child>
          <span>Search across SQLite incidents &amp; Hindsight bank</span>
          <span class="font-mono">Esc to close</span>
        </footer>
      </div>`;
    document.body.appendChild(backdrop);

    const input = backdrop.querySelector("#global-search-input");
    const resultsBox = backdrop.querySelector("#global-search-results");

    const openSearch = () => {
      openModal(trigger, backdrop);
      setTimeout(() => input?.focus(), 60);
    };
    const closeSearch = () => closeModal(backdrop);

    trigger.addEventListener("click", openSearch);
    backdrop.querySelector("#close-spotlight-btn")?.addEventListener("click", closeSearch);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeSearch();
    });

    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (backdrop.hidden) openSearch();
        else closeSearch();
      }
    });

    let debounceTimer = null;
    input?.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      const q = input.value.trim();
      if (!q) {
        resultsBox.innerHTML = `<p class="px-3 py-4 type-support">Type to search incidents and persistent Hindsight memory...</p>`;
        return;
      }
      debounceTimer = setTimeout(async () => {
        resultsBox.innerHTML = `<p class="px-3 py-4 type-support">Searching...</p>`;
        try {
          const res = await window.ResonanceAPI.get(`/search?q=${encodeURIComponent(q)}`);
          const incs = res.incidents || [];
          const mems = res.memories || [];
          resultsBox.innerHTML =
            !incs.length && !mems.length
              ? `<p class="px-3 py-4 type-support">No matches for "${esc(q)}".</p>`
              : [
                  ...incs.map(
                    (i) =>
                      `<a href="../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(
                        i.id
                      )}" class="apple-row rounded-xl flex items-center justify-between px-3.5 py-2.5 gap-3">
                        <div class="min-w-0">
                          <span class="font-mono text-[13px] text-[#82AFFF] mr-2">${esc(i.id)}</span>
                          <span class="type-body text-[#F7F8FC]">${esc(i.title)}</span>
                        </div>
                        <span class="type-meta shrink-0">${esc(i.service)}</span>
                      </a>`
                  ),
                  ...mems.map(
                    (m) =>
                      `<a href="../memory-center/HindsightMemoryCenter.html?q=${encodeURIComponent(
                        m.incident_id || m.service || q
                      )}" class="apple-row rounded-xl flex items-center justify-between px-3.5 py-2.5 gap-3">
                        <div class="min-w-0">
                          <span class="font-mono text-[13px] text-[#75DFF2] mr-2">${esc(m.memory_code)}</span>
                          <span class="type-body text-[#F7F8FC]">${esc((m.root_cause || "").slice(0, 68))}</span>
                        </div>
                        <span class="status-pill status-memory shrink-0">Memory</span>
                      </a>`
                  ),
                ].join("");
        } catch (err) {
          resultsBox.innerHTML = `<p class="px-3 py-4 type-support text-[#FF94A1]">${esc(err.message)}</p>`;
        }
      }, 200);
    });
  }

  /* =========================================================
     SHARED SHELL + BODY-MOUNTED APPLE POPUPS
  ========================================================= */
  async function initShell() {
    initNavigationMorphing();
    initSpotlightSearch();

    const envSelect = document.querySelector('header select[aria-label="Environment"]');
    if (envSelect) {
      envSelect.value = getSelectedEnv();
      envSelect.addEventListener("change", () => {
        sessionStorage.setItem("resolveiq_env", envSelect.value);
        window.dispatchEvent(
          new CustomEvent("resolveiq:env-changed", { detail: envSelect.value })
        );
      });
    }

    // Mobile drawer (morphs from hamburger button)
    const mobToggle = document.getElementById("mobile-nav-toggle");
    if (mobToggle && !document.getElementById("riq-mobile-drawer")) {
      const drawer = document.createElement("div");
      drawer.id = "riq-mobile-drawer";
      drawer.hidden = true;
      drawer.className = "lg:hidden fixed inset-0 glass-backdrop p-4 flex flex-col";
      drawer.innerHTML = `
        <div class="glass-overlay rounded-2xl p-4 flex flex-col gap-1 max-w-xs w-full" data-modal-dialog>
          <div class="flex items-center justify-between border-b border-white/[0.1] pb-3 mb-1">
            <span class="font-semibold text-[16px] text-[#F7F8FC]">resolve.iq <span class="text-[#82AFFF]">AI</span></span>
            <button type="button" id="riq-mobile-close" class="btn-secondary w-8 h-8 inline-flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <a href="../dashboard/MainDashboard.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="layout-grid" class="w-4 h-4"></i> Dashboard</a>
          <a href="../incidents/IncidentManagement.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="alert-circle" class="w-4 h-4"></i> Incidents</a>
          <a href="../investigate-new/NewIncidentInvestigation.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="plus" class="w-4 h-4"></i> Create Incident</a>
          <a href="../investigation-workspace/AIInvestigationWorkspace.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="search-check" class="w-4 h-4"></i> Investigations</a>
          <a href="../memory-center/HindsightMemoryCenter.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="database" class="w-4 h-4"></i> Memory</a>
          <a href="../analytics/AnalyticsInsights.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="bar-chart-2" class="w-4 h-4"></i> Analytics</a>
          <a href="/ai-assistant" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="sparkles" class="w-4 h-4 text-[#75DFF2]"></i> AI Assistant</a>
          <a href="../runbooks/RunbooksLibrary.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="book-open" class="w-4 h-4"></i> Runbooks</a>
          <a href="../history/IncidentHistory.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="history" class="w-4 h-4"></i> History</a>
          <a href="../settings/Settings.html" class="nav-pill px-3 py-2 text-[14.5px] flex items-center gap-2.5"><i data-lucide="sliders-horizontal" class="w-4 h-4"></i> Settings</a>
        </div>`;
      document.body.appendChild(drawer);
      mobToggle.addEventListener("click", () => openModal(mobToggle, drawer));
      drawer.querySelector("#riq-mobile-close")?.addEventListener("click", () => closeModal(drawer));
      drawer.addEventListener("click", (e) => {
        if (e.target === drawer) closeModal(drawer);
      });
    }

    // Apple Account Profile Popover (Mounted on document.body + blurred scrim so zero text bleeds!)
    const profBtn = document.getElementById("profile-menu-btn");
    if (profBtn && !document.getElementById("riq-profile-menu")) {
      const user = getUserInfo();
      const isObsidian = (localStorage.getItem("resolveiq_theme") || "midnight") === "obsidian";
      const menu = document.createElement("div");
      menu.id = "riq-profile-menu";
      menu.hidden = true;
      menu.setAttribute("role", "dialog");
      menu.setAttribute("aria-label", "Account and preferences");
      menu.setAttribute("data-popover", "true");
      menu.className = "glass-dropdown w-80 rounded-2xl p-2 flex flex-col gap-1";
      menu.innerHTML = `
        <div class="p-3 rounded-xl bg-white/[0.045] border border-white/[0.09] flex items-center gap-3 mb-1" data-morph-child>
          <div class="w-11 h-11 rounded-full bg-gradient-to-br from-[#82AFFF] to-[#A78BFA] text-[#0B101B] font-semibold text-[15px] flex items-center justify-center shrink-0">
            ${esc(user.initials || "AM")}
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-[15px] font-semibold text-[#F7F8FC] truncate">${esc(user.name)}</p>
            <p class="type-meta truncate">${esc(user.email || "arjun.mehta@resolveiq.ai")}</p>
            <span class="status-pill status-low mt-1 text-[11px] py-0 px-2">${esc(user.role || "Principal SRE")} • ${esc(getSelectedEnv())}</span>
          </div>
        </div>
        <div class="flex flex-col gap-0.5" data-morph-child>
          <a href="../investigate-new/NewIncidentInvestigation.html" class="nav-pill px-3 py-2 text-[14px] flex items-center gap-2.5"><i data-lucide="plus-circle" class="w-4 h-4 text-[#82AFFF]"></i><span>Create incident</span></a>
          <a href="/ai-assistant" class="nav-pill px-3 py-2 text-[14px] flex items-center gap-2.5"><i data-lucide="sparkles" class="w-4 h-4 text-[#75DFF2]"></i><span>resolve.iq AI Assistant</span></a>
          <a href="../runbooks/RunbooksLibrary.html" class="nav-pill px-3 py-2 text-[14px] flex items-center gap-2.5"><i data-lucide="book-open" class="w-4 h-4 text-[#BBC5D6]"></i><span>Runbook library</span></a>
          <a href="../history/IncidentHistory.html" class="nav-pill px-3 py-2 text-[14px] flex items-center gap-2.5"><i data-lucide="history" class="w-4 h-4 text-[#BBC5D6]"></i><span>Incident history</span></a>
          <a href="../settings/Settings.html" class="nav-pill px-3 py-2 text-[14px] flex items-center gap-2.5"><i data-lucide="sliders-horizontal" class="w-4 h-4 text-[#BBC5D6]"></i><span>Account &amp; Settings</span></a>
        </div>
        <div class="border-t border-white/[0.1] my-1"></div>
        <div class="px-3 py-2 flex items-center justify-between gap-2" data-morph-child>
          <div class="flex items-center gap-2.5">
            <i data-lucide="moon" class="w-4 h-4 text-[#B6A2FF]"></i>
            <span class="text-[14px] text-[#F7F8FC]">Obsidian contrast</span>
          </div>
          <button type="button" id="pop-theme-switch" class="ios-switch" role="switch" aria-checked="${isObsidian}" data-checked="${isObsidian}" aria-label="Toggle Obsidian contrast"></button>
        </div>
        <div class="border-t border-white/[0.1] my-1"></div>
        <a href="../login/LoginDemoAccess.html" class="nav-pill px-3 py-2 text-[14px] text-[#FF94A1] flex items-center gap-2.5" data-morph-child><i data-lucide="log-out" class="w-4 h-4"></i><span>Sign out</span></a>`;
      document.body.appendChild(menu);

      menu.querySelector("#pop-theme-switch")?.addEventListener("click", (e) => {
        e.stopPropagation();
        const sw = e.currentTarget;
        const next = sw.dataset.checked !== "true";
        sw.dataset.checked = String(next);
        sw.setAttribute("aria-checked", String(next));
        const mode = next ? "obsidian" : "midnight";
        document.documentElement.setAttribute("data-theme", mode);
        localStorage.setItem("resolveiq_theme", mode);
        const setSw = document.getElementById("set-theme-switch");
        if (setSw) {
          setSw.dataset.checked = String(next);
          setSw.setAttribute("aria-checked", String(next));
        }
        showToast(next ? "Obsidian dark enabled" : "Midnight Glass enabled");
      });

      profBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        togglePopover(profBtn, menu, menu.hidden, "right");
      });
    }

    // Notifications Popover (Mounted on document.body + blurred scrim so zero text bleeds!)
    const notifBtn = document.getElementById("notif-btn");
    if (notifBtn && !document.getElementById("notif-popover")) {
      const pop = document.createElement("div");
      pop.id = "notif-popover";
      pop.hidden = true;
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Recent notifications");
      pop.setAttribute("data-popover", "true");
      pop.className = "glass-dropdown w-80 sm:w-96 rounded-2xl p-3.5 flex flex-col gap-2";
      document.body.appendChild(pop);

      const loadNotifs = async () => {
        try {
          const data = await window.ResonanceAPI.get("/dashboard/activity?limit=5");
          const items = data.activity || [];
          const badge = document.getElementById("notif-count");
          if (badge) badge.textContent = String(items.length);
          pop.innerHTML =
            `<div class="flex items-center justify-between border-b border-white/[0.1] pb-2.5" data-morph-child>
              <span class="type-label text-[#F7F8FC]">Activity &amp; Alerts</span>
              <span class="font-mono text-[12px] text-[#82AFFF]">${items.length} recent</span>
            </div>` +
            (items.length
              ? items
                  .map(
                    (a) =>
                      `<a href="${
                        a.incident_id
                          ? `../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(a.incident_id)}`
                          : "../incidents/IncidentManagement.html"
                      }" class="block p-3 rounded-xl bg-white/[0.045] border border-white/[0.07] hover:bg-white/[0.09] transition-colors" data-morph-child>
                        <p class="text-[13.5px] font-medium text-[#F7F8FC]">${esc(a.title)}</p>
                        <p class="type-meta mt-0.5">${esc((a.detail || "").slice(0, 92))}</p>
                        <span class="font-mono text-[11px] text-[#75DFF2] mt-1 inline-block">${esc(a.created_relative)}</span>
                      </a>`
                  )
                  .join("")
              : `<p class="type-support py-3" data-morph-child>No recent activity.</p>`);
        } catch (_) {}
      };
      loadNotifs();
      notifBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const show = pop.hidden;
        togglePopover(notifBtn, pop, show, "right");
        if (show) loadNotifs();
      });
    }

    initExpandedFloatingAssistant();
  }

  /* =========================================================
     EXPANDED FLOATING AI ASSISTANT (650–850px × 75–85vh)
     + SHARED SQLITE CONVERSATION PERSISTENCE
  ========================================================= */
  function initExpandedFloatingAssistant() {
    // Dedicated full-page already provides the primary chat canvas
    if (window.location.pathname.includes("ai-assistant") || window.location.pathname.includes("AIAssistant")) {
      return;
    }
    if (document.getElementById("riq-assistant-fab")) return;

    const fab = document.createElement("button");
    fab.id = "riq-assistant-fab";
    fab.type = "button";
    fab.setAttribute("aria-label", "Open resolve.iq AI Assistant");
    fab.style.zIndex = "40";
    fab.className =
      "fixed bottom-5 right-5 glass-nav rounded-full px-4 py-2.5 flex items-center gap-2 text-[14.5px] font-medium text-[#F7F8FC] hover:border-white/25 transition-colors shadow-xl";
    fab.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4 text-[#75DFF2]"></i><span>Ask AI</span>`;
    document.body.appendChild(fab);

    const scrim = document.createElement("div");
    scrim.id = "riq-chat-scrim";
    scrim.hidden = true;
    scrim.className = "glass-chat-scrim";
    document.body.appendChild(scrim);

    const panel = document.createElement("aside");
    panel.id = "riq-assistant-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "resolve.iq AI Chat");
    panel.className = "riq-chat-window glass-overlay";
    panel.innerHTML = `
      <header class="px-5 py-3.5 border-b border-white/[0.1] flex items-center justify-between gap-3 shrink-0" data-morph-child>
        <div class="flex items-center gap-3 min-w-0">
          <span class="w-2.5 h-2.5 rounded-full bg-[#75DFF2] shrink-0"></span>
          <div class="min-w-0">
            <h3 class="text-[16px] font-semibold text-[#F7F8FC] truncate">resolve.iq AI</h3>
            <p id="riq-chat-sub" class="type-meta truncate">Groq LLM • Hindsight persistent memory</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" id="riq-chat-history-btn" class="btn-secondary h-8 px-2.5 inline-flex items-center gap-1.5 text-[13px]" title="Conversation history">
            <i data-lucide="history" class="w-3.5 h-3.5"></i><span class="hidden sm:inline">History</span>
          </button>
          <button type="button" id="riq-chat-new" class="btn-secondary h-8 px-2.5 inline-flex items-center gap-1.5 text-[13px]" title="New conversation">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i><span class="hidden sm:inline">New</span>
          </button>
          <a href="/ai-assistant" id="riq-chat-fullpage" class="btn-secondary h-8 px-2.5 inline-flex items-center gap-1.5 text-[13px] text-[#82AFFF]" title="Open Full Page">
            <i data-lucide="maximize-2" class="w-3.5 h-3.5"></i><span class="hidden sm:inline">Full Page</span>
          </a>
          <button type="button" id="riq-chat-close" class="btn-secondary w-8 h-8 inline-flex items-center justify-center" title="Minimize" aria-label="Close">
            <i data-lucide="minus" class="w-4 h-4"></i>
          </button>
        </div>
      </header>
      <div class="flex-1 flex min-h-0 overflow-hidden relative">
        <div id="riq-chat-history-drawer" hidden class="w-64 shrink-0 border-r border-white/[0.1] bg-[#0D1322]/90 overflow-y-auto p-2.5 flex flex-col gap-1"></div>
        <div class="flex-1 flex flex-col min-w-0 min-h-0">
          <div id="riq-chat-messages" class="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4" data-morph-child></div>
          <div class="px-5 pb-2.5 flex flex-wrap gap-1.5 shrink-0" data-morph-child>
            <button type="button" class="riq-chip btn-secondary px-3 py-1 text-[12.5px]">Summarize active incidents</button>
            <button type="button" class="riq-chip btn-secondary px-3 py-1 text-[12.5px]">PostgreSQL pool fixes?</button>
            <button type="button" class="riq-chip btn-secondary px-3 py-1 text-[12.5px]">Failed fixes in memory?</button>
          </div>
          <form id="riq-chat-form" class="p-4 border-t border-white/[0.1] flex items-end gap-2.5 shrink-0" data-morph-child>
            <textarea id="riq-chat-input" rows="1" placeholder="Ask about active outages, root causes, or historical resolutions... (Shift+Enter for new line)" class="apple-input flex-1 px-4 py-2.5 text-[14.5px] resize-none max-h-36" required></textarea>
            <button type="submit" class="btn-primary h-10 px-4 inline-flex items-center justify-center gap-1.5 shrink-0" aria-label="Send">
              <i data-lucide="arrow-up" class="w-4 h-4"></i>
              <span class="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>`;
    document.body.appendChild(panel);

    let currentConvId = localStorage.getItem(ACTIVE_CONV_KEY) || null;
    let messages = [];
    const msgBox = panel.querySelector("#riq-chat-messages");
    const histDrawer = panel.querySelector("#riq-chat-history-drawer");
    const inputEl = panel.querySelector("#riq-chat-input");

    function renderMessages(isTyping = false) {
      if (!messages.length && !isTyping) {
        msgBox.innerHTML = `<div class="my-auto text-center py-10 flex flex-col items-center gap-2">
          <p class="text-[17px] font-semibold text-[#F7F8FC]">How can I help you resolve incidents today?</p>
          <p class="type-support max-w-md">Connected to live SQLite incidents, Groq inference, and Hindsight memory.</p>
        </div>`;
        return;
      }
      msgBox.innerHTML =
        messages
          .map((m) => {
            const isUser = m.role === "user";
            const refs = (m.referenced_incidents || []).length
              ? `<div class="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-white/[0.08]">${m.referenced_incidents
                  .map(
                    (id) =>
                      `<a href="../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(
                        id
                      )}" class="status-pill status-memory font-mono hover:underline">${esc(id)}</a>`
                  )
                  .join("")}</div>`
              : "";
            return `<div class="flex ${isUser ? "justify-end" : "justify-start"}">
              <div class="${
                isUser
                  ? "w-fit max-w-[76%] rounded-2xl rounded-br-md px-4 py-2.5 bg-[#82AFFF]/[0.16] backdrop-blur-md border border-[#82AFFF]/35 text-[#F7F8FC] text-[14.5px] leading-relaxed shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_24px_rgba(0,0,0,0.28)]"
                  : "w-fit max-w-[88%] rounded-2xl rounded-bl-md px-4 py-3.5 bg-white/[0.06] backdrop-blur-md border border-white/[0.12] text-[#F7F8FC] text-[14.5px] leading-relaxed shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.24)]"
              }">${
              isUser
                ? `<div class="whitespace-pre-wrap break-words">${esc(m.content)}</div>`
                : `<div>${renderMarkdown(m.content)}</div>`
            }${refs}</div>
            </div>`;
          })
          .join("") +
        (isTyping
          ? `<div class="flex justify-start"><div class="bg-white/[0.055] border border-white/[0.11] rounded-2xl px-4 py-3 flex items-center gap-1.5"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div></div>`
          : "");
      msgBox.scrollTop = msgBox.scrollHeight;
    }

    async function loadActiveConversation() {
      if (!currentConvId) {
        try {
          const list = await window.ResonanceAPI.get("/assistant/conversations");
          if (list.conversations?.length) {
            currentConvId = list.conversations[0].id;
            localStorage.setItem(ACTIVE_CONV_KEY, currentConvId);
          }
        } catch (_) {}
      }
      if (currentConvId) {
        try {
          const conv = await window.ResonanceAPI.get(`/assistant/conversations/${encodeURIComponent(currentConvId)}`);
          messages = conv.messages || [];
          renderMessages(false);
          return;
        } catch (_) {
          currentConvId = null;
          localStorage.removeItem(ACTIVE_CONV_KEY);
        }
      }
      messages = [];
      renderMessages(false);
    }

    async function loadHistoryDrawer() {
      try {
        const res = await window.ResonanceAPI.get("/assistant/conversations");
        const convs = res.conversations || [];
        histDrawer.innerHTML = convs.length
          ? convs
              .map(
                (c) => `<button type="button" data-conv-id="${esc(c.id)}" class="text-left px-3 py-2 rounded-xl transition-colors ${
                  c.id === currentConvId ? "bg-white/[0.12] text-[#F7F8FC]" : "hover:bg-white/[0.06] text-[#BBC5D6]"
                }">
                  <p class="text-[13px] font-medium truncate">${esc(c.title)}</p>
                  <p class="type-meta font-mono mt-0.5">${esc(c.updated_relative)} • ${c.message_count} msgs</p>
                </button>`
              )
              .join("")
          : `<p class="p-3 type-meta">No past conversations yet.</p>`;
        histDrawer.querySelectorAll("[data-conv-id]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            currentConvId = btn.dataset.convId;
            localStorage.setItem(ACTIVE_CONV_KEY, currentConvId);
            await loadActiveConversation();
            loadHistoryDrawer();
          });
        });
      } catch (_) {}
    }

    async function sendChat(text) {
      const msg = text.trim();
      if (!msg) return;
      messages.push({ role: "user", content: msg });
      renderMessages(true);
      const incId = new URLSearchParams(window.location.search).get("id");
      try {
        const res = await window.ResonanceAPI.post("/assistant/chat", {
          message: msg,
          incident_id: incId || null,
          conversation_id: currentConvId,
          history: messages.slice(-6).map((h) => ({ role: h.role, content: h.content })),
        });
        if (res.conversation_id) {
          currentConvId = res.conversation_id;
          localStorage.setItem(ACTIVE_CONV_KEY, currentConvId);
        }
        messages.push({
          role: "assistant",
          content: res.reply,
          referenced_incidents: res.referenced_incidents || [],
        });
      } catch (err) {
        messages.push({ role: "assistant", content: `Unable to reach assistant: ${err.message}` });
      }
      renderMessages(false);
    }

    function openChat() {
      if (!panel.hidden) return;
      openWindows.add(panel);
      if (M().morphOpen) {
        M().morphOpen(fab, panel, scrim, M().SPRING_CONFIGS?.chat);
      } else {
        scrim.hidden = false;
        panel.hidden = false;
      }
      loadActiveConversation();
      refreshIcons();
      setTimeout(() => inputEl?.focus(), 90);
    }

    function closeChat() {
      if (panel.hidden) return;
      openWindows.delete(panel);
      if (M().morphClose) {
        M().morphClose(panel, scrim);
      } else {
        panel.hidden = true;
        scrim.hidden = true;
      }
    }
    window.__closeAskAI = closeChat;

    fab.addEventListener("click", (e) => {
      e.stopPropagation();
      if (panel.hidden) openChat();
      else closeChat();
    });
    scrim.addEventListener("click", closeChat);
    panel.querySelector("#riq-chat-close")?.addEventListener("click", closeChat);
    panel.querySelector("#riq-chat-history-btn")?.addEventListener("click", () => {
      histDrawer.hidden = !histDrawer.hidden;
      if (!histDrawer.hidden) loadHistoryDrawer();
    });
    panel.querySelector("#riq-chat-new")?.addEventListener("click", async () => {
      currentConvId = null;
      localStorage.removeItem(ACTIVE_CONV_KEY);
      messages = [];
      renderMessages(false);
      inputEl?.focus();
    });
    panel.querySelectorAll(".riq-chip").forEach((c) =>
      c.addEventListener("click", () => sendChat(c.textContent))
    );
    inputEl?.addEventListener("input", () => autoResizeTextarea(inputEl));
    inputEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const v = inputEl.value;
        if (!v.trim()) return;
        inputEl.value = "";
        autoResizeTextarea(inputEl);
        sendChat(v);
      }
    });
    panel.querySelector("#riq-chat-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = inputEl.value;
      if (!v.trim()) return;
      inputEl.value = "";
      autoResizeTextarea(inputEl);
      sendChat(v);
    });
    refreshIcons();
  }

  /* =========================================================
     DEDICATED FULL-PAGE AI ASSISTANT (/ai-assistant)
  ========================================================= */
  async function initAIAssistantPage() {
    const convListEl = document.getElementById("ai-page-conv-list");
    const welcomeEl = document.getElementById("ai-page-welcome");
    const msgsEl = document.getElementById("ai-page-messages");
    const scrollEl = document.getElementById("ai-page-scroll");
    const titleEl = document.getElementById("ai-page-title");
    const form = document.getElementById("ai-page-form");
    const input = document.getElementById("ai-page-input");
    const sidebar = document.getElementById("ai-page-sidebar");

    const params = new URLSearchParams(window.location.search);
    let currentConvId = params.get("conv") || localStorage.getItem(ACTIVE_CONV_KEY) || null;
    let messages = [];

    function renderThread(isTyping = false) {
      const hasMsgs = messages.length > 0 || isTyping;
      if (welcomeEl) welcomeEl.hidden = hasMsgs;
      if (msgsEl) msgsEl.hidden = !hasMsgs;
      if (!hasMsgs) return;

      msgsEl.innerHTML =
        messages
          .map((m) => {
            const isUser = m.role === "user";
            const refs = (m.referenced_incidents || []).length
              ? `<div class="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-white/[0.08]">${m.referenced_incidents
                  .map(
                    (id) =>
                      `<a href="../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(
                        id
                      )}" class="status-pill status-memory font-mono hover:underline">${esc(id)}</a>`
                  )
                  .join("")}</div>`
              : "";
            return `<div class="flex ${isUser ? "justify-end" : "justify-start"}">
              <div class="${
                isUser
                  ? "w-fit max-w-[76%] rounded-2xl rounded-br-md px-4 py-2.5 bg-[#82AFFF]/[0.16] backdrop-blur-md border border-[#82AFFF]/35 text-[#F7F8FC] text-[15px] leading-relaxed shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_24px_rgba(0,0,0,0.28)]"
                  : "w-fit max-w-[90%] rounded-2xl rounded-bl-md px-5 py-3.5 bg-white/[0.06] backdrop-blur-md border border-white/[0.12] text-[#F7F8FC] text-[15px] leading-relaxed shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.24)]"
              }">${
              isUser
                ? `<div class="whitespace-pre-wrap break-words">${esc(m.content)}</div>`
                : `<div>${renderMarkdown(m.content)}</div>`
            }${refs}</div>
            </div>`;
          })
          .join("") +
        (isTyping
          ? `<div class="flex justify-start"><div class="bg-white/[0.05] border border-white/[0.1] rounded-2xl px-4 py-3 flex items-center gap-1.5"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div></div>`
          : "");
      scrollEl.scrollTop = scrollEl.scrollHeight;
    }

    async function refreshSidebar() {
      try {
        const res = await window.ResonanceAPI.get("/assistant/conversations");
        const convs = res.conversations || [];
        convListEl.innerHTML = convs.length
          ? convs
              .map(
                (c) => `<button type="button" data-conv-id="${esc(c.id)}" class="w-full text-left px-3 py-2.5 rounded-xl transition-colors ${
                  c.id === currentConvId
                    ? "bg-white/[0.12] text-[#F7F8FC] border border-white/[0.12]"
                    : "hover:bg-white/[0.06] text-[#BBC5D6]"
                }">
                  <p class="text-[13.5px] font-medium truncate">${esc(c.title)}</p>
                  <p class="type-meta font-mono mt-0.5">${esc(c.updated_relative)} • ${c.message_count} msgs</p>
                </button>`
              )
              .join("")
          : `<p class="p-3 type-support">Start a new conversation to save history.</p>`;

        convListEl.querySelectorAll("[data-conv-id]").forEach((btn) => {
          btn.addEventListener("click", () => selectConversation(btn.dataset.convId));
        });
      } catch (_) {}
    }

    async function selectConversation(convId) {
      if (!convId) {
        currentConvId = null;
        localStorage.removeItem(ACTIVE_CONV_KEY);
        messages = [];
        if (titleEl) titleEl.textContent = "New Conversation";
        renderThread(false);
        refreshSidebar();
        return;
      }
      try {
        const conv = await window.ResonanceAPI.get(`/assistant/conversations/${encodeURIComponent(convId)}`);
        currentConvId = conv.id;
        localStorage.setItem(ACTIVE_CONV_KEY, conv.id);
        if (titleEl) titleEl.textContent = conv.title || "Conversation";
        messages = conv.messages || [];
        renderThread(false);
        refreshSidebar();
      } catch (_) {
        currentConvId = null;
        localStorage.removeItem(ACTIVE_CONV_KEY);
        messages = [];
        renderThread(false);
      }
    }

    async function send(text) {
      const msg = text.trim();
      if (!msg) return;
      messages.push({ role: "user", content: msg });
      if (titleEl && titleEl.textContent === "New Conversation") {
        titleEl.textContent = msg.slice(0, 56);
      }
      renderThread(true);
      try {
        const res = await window.ResonanceAPI.post("/assistant/chat", {
          message: msg,
          conversation_id: currentConvId,
          history: messages.slice(-6).map((h) => ({ role: h.role, content: h.content })),
        });
        if (res.conversation_id) {
          currentConvId = res.conversation_id;
          localStorage.setItem(ACTIVE_CONV_KEY, currentConvId);
        }
        messages.push({
          role: "assistant",
          content: res.reply,
          referenced_incidents: res.referenced_incidents || [],
        });
        refreshSidebar();
      } catch (err) {
        messages.push({ role: "assistant", content: `Unable to reach assistant: ${err.message}` });
      }
      renderThread(false);
    }

    document.querySelectorAll(".ai-welcome-prompt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const label = btn.querySelector("span")?.textContent || btn.textContent;
        send(label);
      });
    });

    const startNew = () => {
      selectConversation(null);
      input?.focus();
    };
    document.getElementById("ai-page-new-btn")?.addEventListener("click", startNew);
    document.getElementById("ai-page-mobile-new")?.addEventListener("click", startNew);
    document.getElementById("ai-page-sidebar-toggle")?.addEventListener("click", () => {
      if (!sidebar) return;
      sidebar.classList.toggle("hidden");
      sidebar.classList.toggle("fixed");
      sidebar.classList.toggle("inset-y-20");
      sidebar.classList.toggle("left-3");
      sidebar.classList.toggle("z-50");
    });

    document.getElementById("ai-page-delete-btn")?.addEventListener("click", async () => {
      if (!currentConvId) return;
      try {
        await window.ResonanceAPI.del(`/assistant/conversations/${encodeURIComponent(currentConvId)}`);
        showToast("Conversation deleted");
        selectConversation(null);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    input?.addEventListener("input", () => autoResizeTextarea(input));
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const v = input.value;
        if (!v.trim()) return;
        input.value = "";
        autoResizeTextarea(input);
        send(v);
      }
    });
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = input.value;
      if (!v.trim()) return;
      input.value = "";
      autoResizeTextarea(input);
      send(v);
    });

    await refreshSidebar();
    if (currentConvId) await selectConversation(currentConvId);
    else renderThread(false);
  }

  /* =========================================================
     MEMORY COMPARISON MODAL (MORPH FROM TRIGGER)
  ========================================================= */
  function ensureComparisonModal() {
    let modal = document.getElementById("riq-comparison-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "riq-comparison-modal";
    modal.hidden = true;
    modal.className = "glass-backdrop fixed inset-0 flex items-center justify-center p-4 overflow-y-auto";
    modal.innerHTML = `
      <div class="glass-overlay rounded-2xl max-w-4xl w-full p-6 flex flex-col gap-5 max-h-[90vh] overflow-y-auto" data-modal-dialog>
        <header class="flex items-center justify-between border-b border-white/[0.1] pb-3.5" data-morph-child>
          <div>
            <h2 class="type-section-title">Without Hindsight vs With Hindsight</h2>
            <p class="type-support mt-0.5">Side-by-side comparison of stateless AI vs memory-informed diagnosis</p>
          </div>
          <button type="button" id="close-comp-modal" class="btn-secondary w-9 h-9 inline-flex items-center justify-center" aria-label="Close"><i data-lucide="x" class="w-4 h-4"></i></button>
        </header>
        <div id="comp-modal-body" class="flex flex-col gap-4 type-body" data-morph-child></div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector("#close-comp-modal")?.addEventListener("click", () => closeModal(modal));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
    return modal;
  }

  async function openMemoryComparison(payload, triggerEl = null) {
    const modal = ensureComparisonModal();
    const body = modal.querySelector("#comp-modal-body");
    openModal(triggerEl, modal);

    body.innerHTML = `<div class="p-8 flex flex-col items-center gap-3">
      <div class="w-48 h-1.5 rounded-full ai-progress-bar"></div>
      <p class="type-support">Running stateless Groq diagnosis and Hindsight-assisted diagnosis...</p>
    </div>`;

    try {
      const res = await window.ResonanceAPI.post("/demo/memory-comparison", payload || {});
      const wo = res.without_hindsight || {};
      const wh = res.with_hindsight || {};
      const recalled = res.recalled_memories || [];

      body.innerHTML = `
        <div class="surface-panel p-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span class="font-mono text-[13px] text-[#82AFFF]">${esc(res.incident.id)}</span>
            <span class="text-[#F7F8FC] font-medium ml-2">${esc(res.incident.title)}</span>
          </div>
          <span class="status-pill ${res.is_fallback_demonstration ? "status-medium" : "status-memory"} font-mono">${esc(res.memory_utilization_status)}</span>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="surface-panel p-5 flex flex-col gap-3">
            <div class="flex items-center justify-between border-b border-white/[0.1] pb-2.5">
              <h3 class="type-card-title text-[#BBC5D6]">Without Hindsight</h3>
              <span class="font-mono text-[12px] text-[#929FB4]">${esc(wo.confidence || "Low")}</span>
            </div>
            <p class="text-[#F7F8FC]">${esc(wo.suspected_root_cause || wo.diagnosis_summary)}</p>
            <ul class="list-disc pl-5 text-[#BBC5D6] space-y-1.5">
              ${(wo.recommendations || []).map((r) => `<li>${esc(r)}</li>`).join("")}
            </ul>
          </div>

          <div class="surface-panel p-5 flex flex-col gap-3 border-[#75DFF2]/35">
            <div class="flex items-center justify-between border-b border-white/[0.1] pb-2.5">
              <h3 class="type-card-title text-[#75DFF2]">With Hindsight</h3>
              <span class="font-mono text-[12px] text-[#75DFF2]">${recalled.length} recalled</span>
            </div>
            <p class="text-[#F7F8FC] font-medium">${esc(wh.primary_root_cause)}</p>
            <p class="type-support">${esc(wh.supporting_evidence)}</p>
            <ul class="list-disc pl-5 text-[#F7F8FC] space-y-1.5">
              ${(wh.recommended_steps || []).map((s) => `<li><strong>${esc(s.title)}:</strong> ${esc(s.description)}</li>`).join("")}
            </ul>
          </div>
        </div>`;
    } catch (err) {
      body.innerHTML = `<div class="p-4 rounded-xl status-critical">Comparison failed: ${esc(err.message)}</div>`;
    }
  }

  /* =========================================================
     PAGE CONTROLLERS
  ========================================================= */
  async function initLandingPage() {
    refreshIcons();
    try {
      const [stats, mem] = await Promise.all([
        window.ResonanceAPI.get("/dashboard/stats"),
        window.ResonanceAPI.get("/memory/stats"),
      ]);
      const memCount = mem.hindsight_total_memories ?? mem.retained_memories_count ?? 0;
      M().animateNumber?.(document.getElementById("landing-memories"), memCount);
      const mttrEl = document.getElementById("landing-mttr");
      if (mttrEl) mttrEl.textContent = stats.avg_mttr_formatted || "N/A";
      M().animateNumber?.(document.getElementById("landing-recall"), stats.recall_hit_rate_pct ?? 0, "%");
    } catch (_) {}
  }

  function initLoginPage() {
    refreshIcons();
    const form = document.getElementById("login-form");
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const email = form.querySelector('input[type="email"]')?.value || "arjun.mehta@resolveiq.ai";
        try {
          const res = await window.ResonanceAPI.post("/auth/login", { email, mode: "login" });
          localStorage.setItem("resolveiq_user", JSON.stringify(res.user));
          window.location.href = "../dashboard/MainDashboard.html";
        } catch (err) {
          showToast(err.message, true);
        }
      };
    }
    const demoBtn = document.getElementById("demo-access-btn");
    if (demoBtn) {
      demoBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
          const res = await window.ResonanceAPI.post("/auth/demo", { mode: "demo" });
          localStorage.setItem("resolveiq_user", JSON.stringify(res.user));
        } catch (_) {}
        window.location.href = "../dashboard/MainDashboard.html";
      });
    }
  }

  async function initDashboardPage() {
    const cmpBtn = document.getElementById("dash-compare-btn");
    const metricModal = document.getElementById("metric-drilldown-modal");
    let latestIncId = null;
    let dashSnapshot = { stats: null, incidents: [], memStats: null, rootCauses: [] };

    if (cmpBtn) {
      cmpBtn.addEventListener("click", () =>
        openMemoryComparison(latestIncId ? { incident_id: latestIncId } : {}, cmpBtn)
      );
    }

    if (metricModal) {
      const closeMetric = () => closeModal(metricModal);
      document.getElementById("close-metric-modal-btn")?.addEventListener("click", closeMetric);
      document.getElementById("done-metric-modal-btn")?.addEventListener("click", closeMetric);
      metricModal.addEventListener("click", (e) => {
        if (e.target === metricModal) closeMetric();
      });
    }

    function openMetricDrilldown(metricKey, cardEl) {
      if (!metricModal || !dashSnapshot.stats) return;
      const { stats, incidents, memStats } = dashSnapshot;
      const total = (stats.active_incidents || 0) + (stats.resolved_incidents || 0);
      const defs = {
        total: {
          kicker: "SQLite Incident Ledger",
          title: `Total Incidents (${total})`,
          items: incidents.slice(0, 6),
          note: `${stats.active_incidents} active and ${stats.resolved_incidents} resolved in ${getSelectedEnv()}.`,
        },
        active: {
          kicker: "Live Triage Queue",
          title: `Active Incidents (${stats.active_incidents})`,
          items: incidents.filter((i) => i.status !== "Resolved").slice(0, 6),
          note: `${stats.critical_active} critical and ${stats.high_active} high priority currently open.`,
        },
        critical: {
          kicker: "Priority P1 Escalations",
          title: `Critical Incidents (${stats.critical_active})`,
          items: incidents.filter((i) => i.severity === "Critical").slice(0, 6),
          note: "High-impact production incidents requiring human approval on destructive steps.",
        },
        resolved: {
          kicker: "Verified Remediations",
          title: `Resolved Incidents (${stats.resolved_incidents})`,
          items: incidents.filter((i) => i.status === "Resolved").slice(0, 6),
          note: `${stats.ai_assisted_pct}% assisted by resolve.iq AI & retained for future recall.`,
        },
        mttr: {
          kicker: "Resolution Speed",
          title: `Average MTTR (${stats.avg_mttr_formatted || "N/A"})`,
          items: incidents.filter((i) => i.mttr_minutes).slice(0, 6),
          note: "Measured across resolved incidents with verified post-remediation telemetry.",
        },
        recall: {
          kicker: "Hindsight Persistent Bank",
          title: `AI Match Rate (${stats.recall_hit_rate_pct ?? 0}%)`,
          items: incidents.filter((i) => i.has_investigation).slice(0, 6),
          note: `${memStats?.hindsight_total_memories ?? memStats?.retained_memories_count ?? 0} total memories stored in Hindsight bank.`,
        },
      };
      const cfg = defs[metricKey] || defs.total;
      document.getElementById("metric-modal-kicker").textContent = cfg.kicker;
      document.getElementById("metric-modal-title").textContent = cfg.title;
      document.getElementById("metric-modal-body").innerHTML = `
        <p class="type-body">${esc(cfg.note)}</p>
        <div class="surface-panel divide-y divide-white/[0.08]">
          ${
            cfg.items.length
              ? cfg.items
                  .map(
                    (inc) => `<a href="../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(
                      inc.id
                    )}" class="apple-row px-4 py-3 flex items-center justify-between gap-3">
                      <div class="min-w-0">
                        <p class="text-[14.5px] font-medium text-[#F7F8FC] truncate">${esc(inc.title)}</p>
                        <p class="type-meta font-mono mt-0.5">${esc(inc.id)} • ${esc(inc.service)} ${
                      inc.mttr_minutes ? `• ${inc.mttr_minutes}m MTTR` : ""
                    }</p>
                      </div>
                      ${statusPill(inc.severity, inc.status)}
                    </a>`
                  )
                  .join("")
              : `<p class="p-4 type-support">No matching incidents in this slice.</p>`
          }
        </div>`;
      openModal(cardEl, metricModal);
    }

    document.querySelectorAll("#dash-kpi-grid [data-kpi-metric]").forEach((card) => {
      card.addEventListener("click", () => openMetricDrilldown(card.dataset.kpiMetric, card));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openMetricDrilldown(card.dataset.kpiMetric, card);
        }
      });
    });

    async function load() {
      const env = getSelectedEnv();
      try {
        const [stats, servicesRes, incidentsRes, memStats, overTime, sevDist, memAct] =
          await Promise.all([
            window.ResonanceAPI.get(`/dashboard/stats?environment=${encodeURIComponent(env)}`),
            window.ResonanceAPI.get(`/dashboard/services?environment=${encodeURIComponent(env)}`),
            window.ResonanceAPI.get(`/incidents?environment=${encodeURIComponent(env)}&limit=12`),
            window.ResonanceAPI.get("/memory/stats"),
            window.ResonanceAPI.get("/analytics/incidents-over-time"),
            window.ResonanceAPI.get("/analytics/severity-distribution"),
            window.ResonanceAPI.get("/memory/activity?limit=5"),
          ]);

        dashSnapshot = { stats, incidents: incidentsRes.incidents || [], memStats };

        const groqOk = stats.health?.groq;
        const hsOk = stats.health?.hindsight;

        const aiPill = document.getElementById("dash-ai-pill");
        if (aiPill) {
          aiPill.textContent = groqOk ? "Groq AI ready" : "Groq unavailable";
          aiPill.className = groqOk ? "text-[#8DE2C1]" : "text-[#FF94A1]";
        }
        const hsPill = document.getElementById("dash-hs-pill");
        if (hsPill) {
          hsPill.textContent = hsOk
            ? `Hindsight online (${memStats.hindsight_total_memories ?? memStats.retained_memories_count ?? 0})`
            : "Hindsight offline";
        }

        const list = incidentsRes.incidents || [];
        const totalCount = stats.active_incidents + stats.resolved_incidents;
        M().animateNumber?.(document.getElementById("kpi-total"), totalCount);
        M().animateNumber?.(document.getElementById("kpi-active"), stats.active_incidents);
        M().animateNumber?.(document.getElementById("kpi-critical"), stats.critical_active);
        M().animateNumber?.(document.getElementById("kpi-resolved"), stats.resolved_incidents);
        M().animateNumber?.(document.getElementById("kpi-success-rate"), stats.recall_hit_rate_pct ?? 0, "%");
        const activeSub = document.getElementById("kpi-active-sub");
        if (activeSub) activeSub.textContent = `${stats.critical_active} critical • ${stats.high_active} high`;
        const resolvedSub = document.getElementById("kpi-resolved-sub");
        if (resolvedSub) resolvedSub.textContent = `${stats.ai_assisted_pct}% AI-assisted`;
        const mttrEl = document.getElementById("kpi-mttr");
        if (mttrEl) mttrEl.textContent = stats.avg_mttr_formatted || "N/A";
        const memSub = document.getElementById("kpi-memories-sub");
        if (memSub) memSub.textContent = `${memStats.retained_memories_count ?? 0} stored`;

        M().animateStagger?.("#dash-kpi-grid [data-motion-stagger]");

        const series = overTime.series || [];
        const lineEl = document.getElementById("dash-trend-line");
        const areaEl = document.getElementById("dash-trend-area");
        if (lineEl && areaEl && series.length > 1) {
          const maxM = Math.max(...series.map((s) => s.mttr_minutes || 10), 20);
          const coords = series.map((s, i) => {
            const x = Math.round(16 + (i / (series.length - 1)) * 568);
            const y = Math.round(148 - ((s.mttr_minutes || 0) / maxM) * 112);
            return [x, y];
          });
          lineEl.setAttribute("points", coords.map((p) => p.join(",")).join(" "));
          areaEl.setAttribute(
            "d",
            `M ${coords[0][0]},156 ` + coords.map((p) => `L ${p[0]},${p[1]}`).join(" ") + ` L ${coords[coords.length - 1][0]},156 Z`
          );
          M().animateChartLine?.(lineEl);
        }

        const sevBox = document.getElementById("dash-severity-bars");
        const dist = sevDist.distribution || [];
        const maxSev = Math.max(...dist.map((d) => d.count), 1);
        const sevColors = { Critical: "bg-[#FF6B7D]", High: "bg-[#FFBA82]", Medium: "bg-[#F7C97E]", Low: "bg-[#82AFFF]" };
        if (sevBox) {
          sevBox.innerHTML = dist
            .map((d) => {
              const w = Math.round((d.count / maxSev) * 100);
              return `<div>
                <div class="flex justify-between text-[13.5px] mb-1.5">
                  <span class="text-[#F7F8FC]">${esc(d.severity)}</span>
                  <span class="font-mono text-[#BBC5D6] tabular-nums">${d.count}</span>
                </div>
                <div class="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div class="h-full ${sevColors[d.severity] || "bg-[#82AFFF]"} rounded-full transition-all duration-500" style="width:${w}%"></div>
                </div>
              </div>`;
            })
            .join("");
        }

        const svcBox = document.getElementById("dash-services-list");
        if (svcBox) {
          svcBox.innerHTML = (servicesRes.services || [])
            .slice(0, 5)
            .map((s) => {
              const dot = s.health === "Critical" ? "bg-[#FF6B7D]" : s.health === "Degraded" ? "bg-[#FFBA82]" : "bg-[#8DE2C1]";
              return `<div class="py-2.5 flex items-center justify-between text-[14px]">
                <span class="text-[#F7F8FC] truncate">${esc(s.service)}</span>
                <span class="inline-flex items-center gap-1.5 text-[12.5px] text-[#BBC5D6]"><span class="w-2 h-2 rounded-full ${dot}"></span>${esc(s.health)}</span>
              </div>`;
            })
            .join("");
        }

        const recIncBox = document.getElementById("dash-recent-incidents");
        if (recIncBox) {
          recIncBox.innerHTML = list.length
            ? list
                .slice(0, 4)
                .map(
                  (inc) => `<a href="../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(
                    inc.id
                  )}" class="apple-row px-5 py-3.5 flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <p class="text-[14.5px] font-medium text-[#F7F8FC] truncate">${esc(inc.title)}</p>
                      <p class="type-meta font-mono mt-0.5">${esc(inc.id)} • ${esc(inc.service)}</p>
                    </div>
                    <div class="shrink-0">${statusPill(inc.severity, inc.status)}</div>
                  </a>`
                )
                .join("")
            : `<p class="p-5 type-support">No incidents in ${esc(env)}.</p>`;
        }

        const invBox = document.getElementById("dash-recent-investigations");
        if (invBox) {
          const investigated = list.filter((i) => i.has_investigation).slice(0, 4);
          if (investigated.length) latestIncId = investigated[0].id;
          else if (list.length) latestIncId = list[0].id;
          invBox.innerHTML = investigated.length
            ? investigated
                .map(
                  (inc) => `<a href="../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(
                    inc.id
                  )}" class="apple-row px-5 py-3.5 flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <p class="text-[14.5px] font-medium text-[#F7F8FC] truncate">${esc(inc.title)}</p>
                      <p class="type-meta truncate mt-0.5">${esc(inc.category || inc.service)}</p>
                    </div>
                    <span class="font-mono text-[12px] text-[#82AFFF] shrink-0">${esc(inc.created_relative)}</span>
                  </a>`
                )
                .join("")
            : `<p class="p-5 type-support">No AI investigations yet.</p>`;
        }

        const memBox = document.getElementById("dash-memory-timeline");
        if (memBox) {
          const ops = (memAct.operations || []).slice(0, 4);
          memBox.innerHTML = ops.length
            ? ops
                .map(
                  (op) => `<div class="px-5 py-3.5 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <p class="text-[14px] font-medium text-[#F7F8FC] truncate">${esc(op.incident_id || op.memory_code)}</p>
                      <p class="type-meta">${esc(op.operation_type)} • ${esc(op.outcome || "OK")}</p>
                    </div>
                    <span class="font-mono text-[12px] text-[#929FB4] shrink-0">${esc(op.created_relative)}</span>
                  </div>`
                )
                .join("")
            : `<p class="p-5 type-support">No memory operations yet.</p>`;
        }
        refreshIcons();
      } catch (err) {
        showToast(err.message, true);
      }
    }

    load();
    window.addEventListener("resolveiq:env-changed", load);
  }

  async function initIncidentsPage() {
    const grid = document.getElementById("incident-cards-grid");
    const detailModal = document.getElementById("detail-modal");
    const createModal = document.getElementById("create-incident-modal");
    let currentModalId = null;

    async function loadIncidents() {
      if (!grid) return;
      const q = document.getElementById("inc-search")?.value.trim() || "";
      const sev = document.getElementById("inc-severity")?.value || "all";
      const svc = document.getElementById("inc-service")?.value || "all";
      const st = document.getElementById("inc-status")?.value || "all";
      const sort = document.getElementById("inc-sort")?.value || "newest";

      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (sev !== "all") params.set("severity", sev);
      if (svc !== "all") params.set("service", svc);
      if (st !== "all") params.set("status", st);

      try {
        const res = await window.ResonanceAPI.get(`/incidents?${params.toString()}`);
        let list = res.incidents || [];
        const sevW = { Critical: 4, High: 3, Medium: 2, Low: 1 };
        if (sort === "severity") list.sort((a, b) => (sevW[b.severity] || 0) - (sevW[a.severity] || 0));
        else if (sort === "service") list.sort((a, b) => (a.service || "").localeCompare(b.service || ""));

        if (!list.length) {
          grid.innerHTML = `<div class="p-10 text-center type-support">No incidents match your filters.</div>`;
          return;
        }

        grid.innerHTML = list
          .map(
            (inc) => `<div data-inc-card="${esc(inc.id)}" class="apple-row cursor-pointer px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-motion-stagger>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2.5">
                  <span class="font-mono text-[13px] text-[#82AFFF]">${esc(inc.id)}</span>
                  <span class="text-[16px] font-medium text-[#F7F8FC] truncate">${esc(inc.title)}</span>
                  ${inc.is_synthetic ? '<span class="type-meta font-mono">Demo</span>' : ""}
                </div>
                <div class="flex flex-wrap items-center gap-2 mt-1 type-support">
                  <span>${esc(inc.service)}</span>
                  <span class="text-white/20">•</span>
                  <span>${esc(inc.environment)}</span>
                  <span class="text-white/20">•</span>
                  <span>${esc(inc.assigned_to)}</span>
                  <span class="text-white/20">•</span>
                  <span class="font-mono text-[12.5px]">${esc(inc.created_relative)}</span>
                </div>
              </div>
              <div class="flex items-center gap-2.5 shrink-0">
                ${statusPill(inc.severity, inc.status)}
                <button type="button" data-detail-id="${esc(inc.id)}" class="btn-secondary px-3.5 py-1.5 text-[13.5px]">Details</button>
                <a href="../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(
                  inc.id
                )}" class="btn-primary px-3.5 py-1.5 text-[13.5px]">${inc.status === "Resolved" ? "Review" : "Investigate"}</a>
              </div>
            </div>`
          )
          .join("");

        grid.querySelectorAll("[data-inc-card]").forEach((card) => {
          card.addEventListener("click", (e) => {
            if (e.target.closest("a")) return;
            openDetail(card.dataset.incCard, card);
          });
        });
        M().animateStagger?.("#incident-cards-grid [data-motion-stagger]", { step: 0.025 });
      } catch (err) {
        grid.innerHTML = `<div class="p-6 text-[#FF94A1]">${esc(err.message)}</div>`;
      }
    }

    async function openDetail(id, sourceCard) {
      currentModalId = id;
      try {
        const inc = await window.ResonanceAPI.get(`/incidents/${encodeURIComponent(id)}`);
        document.getElementById("modal-inc-id").textContent = inc.id;
        const sevPill = document.getElementById("modal-inc-sev-pill");
        if (sevPill) sevPill.innerHTML = statusPill(inc.severity, inc.status);
        document.getElementById("modal-inc-title").textContent = inc.title;
        document.getElementById("modal-inc-meta").textContent = `${inc.service} • ${inc.environment} • ${inc.assigned_to} • ${inc.created_relative || ""}`;
        const descEl = document.getElementById("modal-inc-desc");
        if (descEl) descEl.textContent = inc.description || "No additional description provided.";

        const rcaWrap = document.getElementById("modal-inc-rca-wrap");
        const rcaText = document.getElementById("modal-inc-rca");
        if (rcaWrap && rcaText) {
          const rca = inc.latest_investigation?.primary_root_cause;
          rcaWrap.hidden = !rca;
          if (rca) rcaText.textContent = rca;
        }
        const logsWrap = document.getElementById("modal-inc-logs-wrap");
        const logsEl = document.getElementById("modal-inc-logs");
        if (logsWrap && logsEl) {
          logsWrap.hidden = !inc.error_logs;
          if (inc.error_logs) logsEl.textContent = inc.error_logs;
        }

        const wsLink = document.getElementById("modal-open-ws");
        if (wsLink) wsLink.href = `../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(inc.id)}`;
        const sel = detailModal?.querySelector("select");
        if (sel) sel.value = inc.status;
        const ta = detailModal?.querySelector("textarea");
        if (ta) ta.value = inc.latest_resolution?.actual_resolution || inc.latest_investigation?.immediate_mitigation || "";
        openModal(sourceCard, detailModal);
      } catch (err) {
        showToast(err.message, true);
      }
    }

    window.filterIncidents = loadIncidents;

    if (detailModal) {
      const closeDetail = () => closeModal(detailModal);
      document.getElementById("close-detail-modal-btn")?.addEventListener("click", closeDetail);
      document.getElementById("cancel-detail-modal-btn")?.addEventListener("click", closeDetail);
      detailModal.addEventListener("click", (e) => {
        if (e.target === detailModal) closeDetail();
      });

      const sel = detailModal.querySelector("select");
      sel?.addEventListener("change", async () => {
        if (!currentModalId) return;
        try {
          await window.ResonanceAPI.patch(`/incidents/${encodeURIComponent(currentModalId)}`, { status: sel.value });
          showToast(`${currentModalId} updated to ${sel.value}`);
          loadIncidents();
        } catch (err) {
          showToast(err.message, true);
        }
      });

      const resolveBtn = Array.from(detailModal.querySelectorAll("button")).find((b) =>
        b.textContent.includes("Mark resolved")
      );
      resolveBtn?.addEventListener("click", async () => {
        if (!currentModalId) return;
        const notes = detailModal.querySelector("textarea")?.value.trim() || "";
        resolveBtn.disabled = true;
        try {
          const res = await window.ResonanceAPI.post(`/incidents/${encodeURIComponent(currentModalId)}/resolve`, {
            actual_resolution: notes || "Resolved via Incident Management.",
            engineer_feedback: notes,
            success: true,
            store_in_memory: true,
          });
          closeDetail();
          showToast(res.hindsight_retained ? `${currentModalId} resolved & retained` : `${currentModalId} resolved`);
          loadIncidents();
        } catch (err) {
          showToast(err.message, true);
        } finally {
          resolveBtn.disabled = false;
        }
      });
    }

    const openCreate = document.getElementById("open-create-modal-btn");
    const closeCreate = () => closeModal(createModal);
    if (openCreate && createModal) {
      openCreate.addEventListener("click", () => openModal(openCreate, createModal));
      document.getElementById("close-create-modal-btn")?.addEventListener("click", closeCreate);
      document.getElementById("mc-cancel-btn")?.addEventListener("click", closeCreate);
      createModal.addEventListener("click", (e) => {
        if (e.target === createModal) closeCreate();
      });
    }

    const createForm = document.getElementById("modal-create-form");
    if (createForm) {
      let mode = "analyze";
      createForm.querySelectorAll('button[type="submit"]').forEach((b) =>
        b.addEventListener("click", () => (mode = b.dataset.mode || "analyze"))
      );
      createForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btns = createForm.querySelectorAll('button[type="submit"]');
        btns.forEach((b) => (b.disabled = true));
        try {
          const created = await window.ResonanceAPI.post("/incidents", {
            title: document.getElementById("mc-title").value.trim(),
            service: document.getElementById("mc-service").value.trim(),
            environment: document.getElementById("mc-env").value,
            severity: document.getElementById("mc-sev").value,
            description: document.getElementById("mc-desc").value.trim(),
            error_logs: document.getElementById("mc-logs").value,
            use_hindsight: true,
          });
          if (mode === "analyze") {
            window.location.href = `../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(created.id)}`;
            return;
          }
          closeCreate();
          createForm.reset();
          showToast(`Created ${created.id}`);
          loadIncidents();
        } catch (err) {
          showToast(err.message, true);
        } finally {
          btns.forEach((b) => (b.disabled = false));
        }
      });
    }

    loadIncidents();
  }

  function initNewInvestigationPage() {
    const form = document.getElementById("new-incident-form");
    if (!form) return;

    const dropZone = form.querySelector(".border-dashed");
    const logsBox = document.getElementById("f-logs");
    if (dropZone && logsBox) {
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = ".log,.json,.txt,.out";
      fileInput.hidden = true;
      dropZone.appendChild(fileInput);
      const handleFile = (file) => {
        if (!file) return;
        const r = new FileReader();
        r.onload = () => {
          logsBox.value = String(r.result || "").slice(0, 15000);
          showToast(`Attached ${file.name}`);
        };
        r.readAsText(file);
      };
      dropZone.addEventListener("click", () => fileInput.click());
      fileInput.addEventListener("change", () => handleFile(fileInput.files[0]));
      dropZone.addEventListener("dragover", (e) => e.preventDefault());
      dropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        if (e.dataTransfer?.files?.length) handleFile(e.dataTransfer.files[0]);
      });
    }

    let submitMode = "analyze";
    const submitBtns = form.querySelectorAll('button[type="submit"]');
    submitBtns.forEach((btn) =>
      btn.addEventListener("click", () => (submitMode = btn.dataset.mode || "analyze"))
    );

    form.onsubmit = async (e) => {
      e.preventDefault();
      submitBtns.forEach((b) => (b.disabled = true));
      let bar = document.getElementById("intake-loading-bar");
      if (!bar) {
        bar = document.createElement("div");
        bar.id = "intake-loading-bar";
        bar.className = "flex flex-col gap-2 pt-2";
        form.appendChild(bar);
      }
      bar.hidden = false;
      bar.innerHTML = `<span class="type-support text-[#75DFF2]">${
        submitMode === "analyze" ? "Analyzing with Groq & recalling Hindsight memory..." : "Saving incident..."
      }</span><div class="h-1.5 w-full rounded-full ai-progress-bar"></div>`;

      const useHindsight = document.getElementById("f-use-hindsight")?.checked ?? true;
      try {
        const created = await window.ResonanceAPI.post("/incidents", {
          title: document.getElementById("f-title").value.trim(),
          service: document.getElementById("f-service").value.trim(),
          environment: document.getElementById("f-env").value,
          severity: document.getElementById("f-sev").value,
          description: document.getElementById("f-desc").value.trim(),
          error_logs: document.getElementById("f-logs").value,
          use_hindsight: useHindsight,
        });
        if (submitMode === "submit") {
          window.location.href = "../incidents/IncidentManagement.html";
          return;
        }
        await window.ResonanceAPI.post(`/incidents/${encodeURIComponent(created.id)}/analyze`, { use_hindsight: useHindsight });
        window.location.href = `../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(created.id)}`;
      } catch (err) {
        bar.hidden = true;
        submitBtns.forEach((b) => (b.disabled = false));
        showToast(err.message, true);
      }
    };
  }

  async function initWorkspacePage() {
    const params = new URLSearchParams(window.location.search);
    let incidentId = params.get("id");
    if (!incidentId) {
      try {
        const listRes = await window.ResonanceAPI.get("/incidents?limit=1");
        if (listRes.incidents?.length) incidentId = listRes.incidents[0].id;
      } catch (_) {}
    }
    if (!incidentId) incidentId = "INC-2026-001";

    const cmpBtn = document.getElementById("ws-compare-btn");
    cmpBtn?.addEventListener("click", () =>
      openMemoryComparison({ incident_id: incidentId }, cmpBtn)
    );

    let currentIncident = null;

    function renderWorkspace(inc, animateReveal = false) {
      currentIncident = inc;
      const inv = inc.latest_investigation;
      const res = inc.latest_resolution;

      document.getElementById("ws-inc-id").textContent = inc.id;
      const sevEl = document.getElementById("ws-inc-sev");
      if (sevEl) sevEl.innerHTML = statusPill(inc.severity, null);
      document.getElementById("ws-inc-env").textContent = inc.environment;
      document.getElementById("ws-inc-status").textContent = inc.status;
      document.getElementById("ws-inc-title-heading").textContent = inc.title;

      document.getElementById("ws-info-title").textContent = inc.title;
      document.getElementById("ws-info-service").textContent = inc.service;
      document.getElementById("ws-info-sev").textContent = inc.severity;
      document.getElementById("ws-info-env").textContent = inc.environment;
      document.getElementById("ws-info-logs").textContent = inc.error_logs || inc.description || "No error logs.";

      if (!inv) {
        document.getElementById("pipeline-status").textContent = "Ready";
        return;
      }

      const stages = inv.stages || [];
      const pipeSt = document.getElementById("pipeline-status");
      pipeSt.textContent = `${stages.length}/${stages.length} complete`;
      pipeSt.className = "font-mono text-[13px] text-[#8DE2C1]";

      document.getElementById("stages-list").innerHTML = stages
        .map((st, idx) => {
          const isMem = idx === 2;
          const dot = isMem ? "bg-[#75DFF2]" : st.status === "warning" ? "bg-[#F7C97E]" : "bg-[#8DE2C1]";
          return `<li class="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.09] flex items-start gap-2.5" data-ws-reveal>
            <span class="w-2 h-2 rounded-full ${dot} mt-2 shrink-0"></span>
            <div class="min-w-0">
              <p class="text-[14px] font-medium text-[#F7F8FC]">${esc(st.label)}</p>
              <p class="type-meta truncate">${esc(st.detail || "")}</p>
            </div>
          </li>`;
        })
        .join("");

      document.getElementById("ws-confidence-badge").textContent = `Confidence: ${inv.confidence || "Medium"}`;
      document.getElementById("ws-rca-primary").textContent = inv.primary_root_cause || "Pending";
      document.getElementById("ws-rca-evidence").textContent = inv.supporting_evidence || inv.incident_summary || "—";
      document.getElementById("ws-rca-alts").textContent = (inv.alternative_causes || []).join(" • ") || "None";
      document.getElementById("ws-rca-verify").textContent = inv.verification_instructions || "—";
      document.getElementById("ws-rca-prevent").textContent = inv.prevention_recommendations || "—";

      const steps = inv.recommended_steps || [];
      document.getElementById("ws-steps-count").textContent = `${steps.length} steps`;
      const stepsEl = document.getElementById("ws-steps-list");
      stepsEl.innerHTML = steps
        .map((st, idx) => {
          const cmd = st.command
            ? `<div class="mt-2.5 flex items-center justify-between gap-2 bg-[#0B0F1A] border border-white/[0.09] rounded-lg px-3.5 py-2">
                <code class="font-mono text-[12.5px] text-[#75DFF2] break-all">${esc(st.command)}</code>
                ${st.destructive ? `<span class="status-pill status-critical shrink-0">Approval required</span>` : ""}
              </div>`
            : "";
          return `<label class="p-3.5 rounded-xl bg-white/[0.035] border border-white/[0.09] flex items-start gap-3 cursor-pointer hover:bg-white/[0.06] transition-colors" data-ws-reveal>
            <input type="checkbox" data-step-idx="${idx}" ${st.completed ? "checked" : ""} class="mt-1 w-4 h-4 rounded">
            <div class="flex-1 min-w-0">
              <span class="text-[13.5px] font-medium text-[#82AFFF]">${esc(st.step_number || idx + 1)}. ${esc(st.category || "")} — ${esc(st.title || "")}</span>
              <p class="type-body text-[#F7F8FC] mt-0.5">${esc(st.description || "")}</p>
              ${cmd}
            </div>
          </label>`;
        })
        .join("");

      stepsEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.addEventListener("change", async () => {
          try {
            await window.ResonanceAPI.patch(`/incidents/${encodeURIComponent(inc.id)}`, {
              step_index: Number(cb.dataset.stepIdx),
              step_completed: cb.checked,
            });
          } catch (_) {}
        });
      });

      const memBadge = document.getElementById("ws-memory-badge");
      const memList = document.getElementById("ws-memory-list");
      const matches = inv.historical_matches || [];
      let html = "";
      if (res && res.hindsight_retained) {
        html += `<div class="p-3.5 rounded-xl bg-[#8DE2C1]/[0.1] border border-[#8DE2C1]/30">
          <span class="text-[12.5px] font-medium text-[#8DE2C1]">New knowledge stored</span>
          <p class="type-support text-[#F7F8FC] mt-1">${esc(res.actual_resolution)}</p>
        </div>`;
      }
      if (!matches.length) {
        memBadge.textContent = "No prior match";
        html += `<p class="type-support">No matching historical incidents in Hindsight yet.</p>`;
      } else {
        memBadge.textContent = `${matches.length} recalled`;
        html += matches
          .map((m) => {
            const failed = (m.outcome || "").toLowerCase() === "failed";
            return `<div class="p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] flex flex-col gap-1.5" data-ws-reveal>
              <div class="flex items-center justify-between gap-1">
                <span class="font-mono text-[12.5px] text-[#75DFF2]">${esc(m.incident_id)}</span>
                <span class="status-pill ${failed ? "status-critical" : "status-resolved"}">${failed ? "Failed" : "Verified"}</span>
              </div>
              <p class="text-[14px] font-medium text-[#F7F8FC]">${esc(m.root_cause)}</p>
              <p class="type-support">${esc(m.resolution)}</p>
            </div>`;
          })
          .join("");
      }
      memList.innerHTML = html;

      if (animateReveal) {
        M().animateStagger?.("[data-ws-reveal]", { step: 0.04 });
        M().animateHighlight?.(document.getElementById("ws-memory-panel"));
      }
      refreshIcons();
    }

    async function runAnalysis(additionalContext = null) {
      const loadBar = document.getElementById("ws-loading-bar");
      const pipeSt = document.getElementById("pipeline-status");
      if (loadBar) loadBar.hidden = false;
      pipeSt.textContent = "Analyzing...";
      try {
        await window.ResonanceAPI.post(`/incidents/${encodeURIComponent(incidentId)}/analyze`, {
          use_hindsight: true,
          additional_context: additionalContext,
        });
        const updated = await window.ResonanceAPI.get(`/incidents/${encodeURIComponent(incidentId)}`);
        if (loadBar) loadBar.hidden = true;
        renderWorkspace(updated, true);
        showToast("Investigation updated with Groq & Hindsight");
      } catch (err) {
        if (loadBar) loadBar.hidden = true;
        pipeSt.textContent = "Error";
        showToast(err.message, true);
      }
    }
    window.replayAnalysis = () => runAnalysis();

    function openFeedbackModal(isSuccess, triggerEl) {
      let fm = document.getElementById("riq-feedback-modal");
      if (!fm) {
        fm = document.createElement("div");
        fm.id = "riq-feedback-modal";
        fm.hidden = true;
        fm.className = "glass-backdrop fixed inset-0 flex items-center justify-center p-4";
        fm.innerHTML = `
          <div class="glass-overlay rounded-2xl max-w-lg w-full p-6 flex flex-col gap-4" data-modal-dialog>
            <header class="flex items-center justify-between border-b border-white/[0.1] pb-3.5" data-morph-child>
              <h3 id="fm-title" class="type-card-title"></h3>
              <button type="button" id="fm-close" class="btn-secondary w-9 h-9 inline-flex items-center justify-center" aria-label="Close"><i data-lucide="x" class="w-4 h-4"></i></button>
            </header>
            <label class="flex flex-col gap-1.5" data-morph-child>
              <span class="type-label text-[#BBC5D6]">Actual root cause</span>
              <input id="fm-root-cause" type="text" class="apple-input px-3.5 py-2">
            </label>
            <label class="flex flex-col gap-1.5" data-morph-child>
              <span class="type-label text-[#BBC5D6]">Resolution applied</span>
              <textarea id="fm-resolution" rows="3" class="apple-input p-3.5"></textarea>
            </label>
            <label class="flex flex-col gap-1.5" data-morph-child>
              <span class="type-label text-[#BBC5D6]">Lessons learned (retained in Hindsight)</span>
              <textarea id="fm-lessons" rows="2" class="apple-input p-3.5"></textarea>
            </label>
            <footer class="flex justify-end gap-2.5 pt-3 border-t border-white/[0.1]" data-morph-child>
              <button type="button" id="fm-cancel" class="btn-secondary px-4 py-2">Cancel</button>
              <button type="button" id="fm-submit" class="btn-primary px-4 py-2"></button>
            </footer>
          </div>`;
        document.body.appendChild(fm);
        fm.querySelector("#fm-close").onclick = () => closeModal(fm);
        fm.querySelector("#fm-cancel").onclick = () => closeModal(fm);
        fm.addEventListener("click", (e) => {
          if (e.target === fm) closeModal(fm);
        });
      }

      const inv = currentIncident?.latest_investigation;
      fm.querySelector("#fm-title").textContent = isSuccess ? `Confirm resolution (${incidentId})` : `Record failed attempt (${incidentId})`;
      fm.querySelector("#fm-root-cause").value = inv?.primary_root_cause || "";
      fm.querySelector("#fm-resolution").value = inv?.immediate_mitigation || (inv?.recommended_steps || []).map((s) => s.description).slice(0, 2).join(" ") || "";
      fm.querySelector("#fm-lessons").value = "";

      const sub = fm.querySelector("#fm-submit");
      sub.textContent = isSuccess ? "Save & retain" : "Record failure";
      sub.onclick = async () => {
        sub.disabled = true;
        sub.textContent = "Retaining...";
        try {
          const res = await window.ResonanceAPI.post(`/incidents/${encodeURIComponent(incidentId)}/resolve`, {
            actual_root_cause: fm.querySelector("#fm-root-cause").value.trim(),
            actual_resolution: fm.querySelector("#fm-resolution").value.trim(),
            engineer_feedback: fm.querySelector("#fm-lessons").value.trim(),
            lessons_learned: fm.querySelector("#fm-lessons").value.trim(),
            success: isSuccess,
            store_in_memory: true,
          });
          closeModal(fm);
          const hr = res.hindsight_result || {};
          showToast(hr.retained ? `Stored in Hindsight (${hr.memory_code})` : `Saved locally (${hr.error || "offline"})`, !hr.retained);
          const updated = await window.ResonanceAPI.get(`/incidents/${encodeURIComponent(incidentId)}`);
          renderWorkspace(updated, true);
        } catch (err) {
          showToast(err.message, true);
        } finally {
          sub.disabled = false;
        }
      };
      openModal(triggerEl, fm);
    }

    const btnSuccess = document.getElementById("ws-btn-success");
    const btnFailed = document.getElementById("ws-btn-failed");
    btnSuccess?.addEventListener("click", () => openFeedbackModal(true, btnSuccess));
    btnFailed?.addEventListener("click", () => openFeedbackModal(false, btnFailed));
    document.getElementById("ws-btn-more")?.addEventListener("click", () => {
      const extra = window.prompt("Follow-up context for resolve.iq AI:", "") || "";
      runAnalysis(extra || null);
    });

    try {
      const inc = await window.ResonanceAPI.get(`/incidents/${encodeURIComponent(incidentId)}`);
      renderWorkspace(inc, true);
      if (!inc.latest_investigation) await runAnalysis();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function initMemoryCenterPage() {
    const tbody = document.getElementById("memory-rows");
    const searchInput = document.getElementById("mem-search");
    const memModal = document.getElementById("memory-detail-modal");
    let loadedItems = [];

    if (memModal) {
      document.getElementById("close-memory-modal-btn")?.addEventListener("click", () => closeModal(memModal));
      memModal.addEventListener("click", (e) => {
        if (e.target === memModal) closeModal(memModal);
      });
    }

    async function loadStats() {
      try {
        const [stats, act] = await Promise.all([
          window.ResonanceAPI.get("/memory/stats"),
          window.ResonanceAPI.get("/memory/activity?limit=6"),
        ]);
        M().animateNumber?.(document.getElementById("mem-kpi-total"), stats.hindsight_total_memories ?? stats.retained_memories_count ?? 0);
        M().animateNumber?.(document.getElementById("mem-kpi-incidents"), stats.incidents_remembered ?? 0);
        M().animateNumber?.(document.getElementById("mem-kpi-success"), stats.successful_resolutions ?? 0);
        M().animateNumber?.(document.getElementById("mem-kpi-recalls"), stats.recall_operations_count ?? 0);
        const failEl = document.getElementById("mem-kpi-failed");
        if (failEl) failEl.textContent = `${stats.failed_resolutions ?? 0} failed recorded`;
        M().animateStagger?.("#mem-kpis [data-motion-stagger]");

        const stBadge = document.getElementById("mem-bank-status");
        if (stBadge) {
          stBadge.textContent = stats.connected ? `${stats.bank_id} • connected` : `${stats.bank_id} • offline`;
        }

        const tl = document.getElementById("mem-activity-timeline");
        if (tl) {
          tl.innerHTML = (act.operations || [])
            .slice(0, 6)
            .map(
              (o) => `<div class="p-4 rounded-xl bg-white/[0.04] border border-white/[0.09] flex flex-col gap-1.5">
                <div class="flex items-center justify-between">
                  <span class="status-pill ${o.operation_type === "retain" ? "status-resolved" : "status-memory"} font-mono">${esc(o.operation_type)}</span>
                  <span class="type-meta font-mono">${esc(o.created_relative)}</span>
                </div>
                <p class="text-[14.5px] font-medium text-[#F7F8FC]">${esc(o.incident_id || o.memory_code)} • ${esc(o.outcome || "OK")}</p>
                <p class="type-support truncate">${esc(o.query_or_summary)}</p>
              </div>`
            )
            .join("");
        }
      } catch (err) {
        showToast(err.message, true);
      }
    }

    async function runSearch(query = "") {
      if (!tbody) return;
      tbody.innerHTML = `<tr><td colspan="6" class="p-6 text-center type-support">Searching Hindsight...</td></tr>`;
      try {
        const res = await window.ResonanceAPI.get(`/memory/search?q=${encodeURIComponent(query)}`);
        const items = res.results || [];
        loadedItems = items;
        if (!items.length) {
          tbody.innerHTML = `<tr><td colspan="6" class="p-6 text-center type-support">No memories matched "${esc(query)}".</td></tr>`;
          return;
        }
        tbody.innerHTML = items
          .map((m, idx) => {
            const failed = (m.outcome || "").toLowerCase() === "failed";
            return `<tr class="apple-row cursor-pointer" data-mem-idx="${idx}">
              <td class="px-5 py-3.5 font-mono text-[13px] text-[#75DFF2]">${esc(m.memory_code || `HS-${idx + 1}`)}</td>
              <td class="px-5 py-3.5 font-mono text-[13px] text-[#82AFFF]">${esc(m.incident_id || "—")}</td>
              <td class="px-5 py-3.5 text-[14.5px] text-[#F7F8FC]">${esc(m.root_cause || m.text || "")}</td>
              <td class="px-5 py-3.5 type-support">${esc((m.resolution || m.context || "").slice(0, 120))}</td>
              <td class="px-5 py-3.5"><span class="status-pill ${failed ? "status-critical" : "status-resolved"}">${esc(m.outcome || "Succeeded")}</span></td>
              <td class="px-5 py-3.5 font-mono text-[12.5px] text-[#929FB4]">${esc(m.stored_relative || (m.score ? `Score ${m.score}` : "Hindsight"))}</td>
            </tr>`;
          })
          .join("");

        tbody.querySelectorAll("tr[data-mem-idx]").forEach((row) => {
          row.addEventListener("click", () => {
            if (!memModal) return;
            const m = loadedItems[Number(row.dataset.memIdx)];
            if (!m) return;
            document.getElementById("md-inc-id").textContent = `${m.memory_code || "HS"} • ${m.incident_id || "Memory"}`;
            document.getElementById("md-title").textContent = m.service ? `${m.service} Incident Memory` : "Historical Memory";
            document.getElementById("md-root").textContent = m.root_cause || m.text || "—";
            document.getElementById("md-res").textContent = m.resolution || m.context || "—";
            const failed = (m.outcome || "").toLowerCase() === "failed";
            const outEl = document.getElementById("md-outcome");
            outEl.textContent = m.outcome || "Succeeded";
            outEl.className = `status-pill ${failed ? "status-critical" : "status-resolved"}`;
            document.getElementById("md-meta").textContent = m.stored_relative || "Hindsight persistent bank";
            const openInc = document.getElementById("md-open-inc");
            if (openInc) {
              openInc.href = m.incident_id
                ? `../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(m.incident_id)}`
                : "../incidents/IncidentManagement.html";
            }
            openModal(row, memModal);
          });
        });
      } catch (err) {
        tbody.innerHTML = `<tr><td colspan="6" class="p-6 text-center text-[#FF94A1]">${esc(err.message)}</td></tr>`;
      }
    }

    let timer = null;
    window.searchMemories = () => {
      clearTimeout(timer);
      timer = setTimeout(() => runSearch(searchInput?.value || ""), 260);
    };
    window.quickSearch = (term) => {
      if (searchInput) searchInput.value = term;
      runSearch(term);
    };

    const initialQ = new URLSearchParams(window.location.search).get("q") || "";
    if (initialQ && searchInput) searchInput.value = initialQ;
    loadStats();
    runSearch(initialQ);
  }

  async function initAnalyticsPage() {
    try {
      const [ov, ot, sev, rc, perf] = await Promise.all([
        window.ResonanceAPI.get("/analytics/overview"),
        window.ResonanceAPI.get("/analytics/incidents-over-time"),
        window.ResonanceAPI.get("/analytics/severity-distribution"),
        window.ResonanceAPI.get("/analytics/root-causes"),
        window.ResonanceAPI.get("/analytics/resolution-performance"),
      ]);
      M().animateNumber?.(document.getElementById("an-learned"), ov.incidents_learned ?? 0);
      M().animateNumber?.(document.getElementById("an-success"), ov.successful_fixes_remembered ?? 0);
      M().animateNumber?.(document.getElementById("an-recalls"), ov.historical_recalls ?? 0);
      M().animateNumber?.(document.getElementById("an-effect"), ov.resolution_effectiveness_pct ?? 0, "%");
      const mttrBadge = document.getElementById("an-avg-mttr");
      if (mttrBadge) mttrBadge.textContent = `Avg: ${ov.avg_mttr_minutes ?? 0}m`;
      M().animateStagger?.("#analytics-kpis [data-motion-stagger]");

      const series = ot.series || [];
      const line = document.getElementById("an-mttr-line");
      const area = document.getElementById("an-mttr-area");
      if (line && area && series.length > 1) {
        const maxM = Math.max(...series.map((s) => s.mttr_minutes || 10), 20);
        const pts = series.map((s, i) => [
          Math.round(16 + (i / (series.length - 1)) * 488),
          Math.round(142 - ((s.mttr_minutes || 0) / maxM) * 108),
        ]);
        line.setAttribute("points", pts.map((p) => p.join(",")).join(" "));
        area.setAttribute("d", `M ${pts[0][0]},152 ` + pts.map((p) => `L ${p[0]},${p[1]}`).join(" ") + ` L ${pts[pts.length - 1][0]},152 Z`);
        M().animateChartLine?.(line);
      }

      const dist = sev.distribution || [];
      const maxS = Math.max(...dist.map((d) => d.count), 1);
      const sevColors = { Critical: "bg-[#FF6B7D]", High: "bg-[#FFBA82]", Medium: "bg-[#F7C97E]", Low: "bg-[#82AFFF]" };
      document.getElementById("an-severity-bars").innerHTML = dist
        .map(
          (d) => `<div>
            <div class="flex justify-between text-[13.5px] mb-1.5"><span class="text-[#F7F8FC]">${esc(d.severity)}</span><span class="font-mono text-[#BBC5D6]">${d.count}</span></div>
            <div class="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden"><div class="h-full ${sevColors[d.severity] || "bg-[#82AFFF]"} rounded-full" style="width:${Math.round((d.count / maxS) * 100)}%"></div></div>
          </div>`
        )
        .join("");

      const rcColors = ["bg-[#FF6B7D]", "bg-[#FFBA82]", "bg-[#75DFF2]", "bg-[#B6A2FF]"];
      document.getElementById("an-root-causes").innerHTML = (rc.root_causes || [])
        .map(
          (r, i) => `<div>
            <div class="flex justify-between text-[13.5px] mb-1.5"><span class="text-[#F7F8FC]">${esc(r.service)} (${esc(r.category)})</span><span class="font-mono text-[#BBC5D6]">${r.percentage}%</span></div>
            <div class="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden"><div class="h-full ${rcColors[i % rcColors.length]} rounded-full" style="width:${r.percentage}%"></div></div>
          </div>`
        )
        .join("");

      document.getElementById("an-perf-grid").innerHTML = `
        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/[0.09]"><p class="type-meta">Total resolutions</p><p class="text-2xl font-semibold text-[#F7F8FC] mt-1">${perf.total_resolutions}</p></div>
        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/[0.09]"><p class="type-meta">Retained in Hindsight</p><p class="text-2xl font-semibold text-[#75DFF2] mt-1">${perf.hindsight_retained_count}</p></div>
        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/[0.09]"><p class="type-meta">Memory-assisted runs</p><p class="text-2xl font-semibold text-[#8DE2C1] mt-1">${perf.investigations_with_hindsight}</p></div>
        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/[0.09]"><p class="type-meta">Failed attempts stored</p><p class="text-2xl font-semibold text-[#FF94A1] mt-1">${perf.failed_resolutions}</p></div>`;
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function initRunbooksPage() {
    const grid = document.getElementById("runbooks-grid");
    async function load() {
      const q = document.getElementById("rb-search")?.value.trim() || "";
      const svc = document.getElementById("rb-service")?.value || "all";
      const src = document.getElementById("rb-source")?.value || "all";
      const p = new URLSearchParams();
      if (q) p.set("q", q);
      if (svc !== "all") p.set("service", svc);
      if (src !== "all") p.set("source", src);
      try {
        const res = await window.ResonanceAPI.get(`/runbooks?${p.toString()}`);
        const list = res.runbooks || [];
        grid.innerHTML = list.length
          ? list
              .map(
                (rb) => `<article class="surface-panel p-5 sm:p-6 flex flex-col gap-3">
                  <header class="flex items-start justify-between gap-2">
                    <div>
                      <h2 class="type-card-title">${esc(rb.title)}</h2>
                      <p class="type-meta mt-0.5">${esc(rb.service)} • Used ${rb.usage_count}x</p>
                    </div>
                    <span class="status-pill ${rb.source === "AI" ? "status-memory" : "status-resolved"} shrink-0">${rb.source === "AI" ? "AI" : "Verified"} • ${rb.success_rate}%</span>
                  </header>
                  <p class="type-support leading-relaxed">${esc(rb.problem)} ${esc(rb.root_cause)}</p>
                  <pre class="bg-[#0B0F1A] border border-white/[0.09] rounded-xl p-3.5 font-mono text-[12.5px] text-[#75DFF2] overflow-x-auto">${esc(rb.command)}</pre>
                </article>`
              )
              .join("")
          : `<div class="lg:col-span-2 surface-panel p-8 text-center type-support">No runbooks matched.</div>`;
      } catch (err) {
        grid.innerHTML = `<div class="lg:col-span-2 surface-panel p-6 text-[#FF94A1]">${esc(err.message)}</div>`;
      }
    }
    window.filterRunbooks = load;
    load();
  }

  async function initHistoryPage() {
    const listEl = document.getElementById("history-list");
    function showDet(item) {
      document.getElementById("det-id").textContent = item.id;
      document.getElementById("det-title").textContent = item.title;
      document.getElementById("det-cat").textContent = item.category || item.service;
      const r = item.latest_resolution;
      document.getElementById("det-notes").textContent = r
        ? `${r.actual_resolution}${r.engineer_feedback ? ` — ${r.engineer_feedback}` : ""}`
        : item.description;
      document.getElementById("det-rel").textContent = (item.related_incidents || []).join(", ") || "None";
      const link = document.querySelector('aside a[href*="AIInvestigationWorkspace"]');
      if (link) link.href = `../investigation-workspace/AIInvestigationWorkspace.html?id=${encodeURIComponent(item.id)}`;
    }
    async function load() {
      const q = document.getElementById("hist-search")?.value.trim() || "";
      try {
        const res = await window.ResonanceAPI.get(`/history?q=${encodeURIComponent(q)}`);
        const items = res.history || [];
        listEl.innerHTML = items.length
          ? items
              .map(
                (item, idx) => `<div data-idx="${idx}" class="apple-row cursor-pointer px-5 py-4 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-[15.5px] font-medium text-[#F7F8FC] truncate">${esc(item.title)}</p>
                    <p class="type-meta mt-0.5 font-mono">${esc(item.id)} • ${esc(item.category || item.service)}</p>
                  </div>
                  <span class="status-pill ${
                    item.latest_resolution && !item.latest_resolution.success ? "status-critical" : "status-resolved"
                  } shrink-0">${item.latest_resolution && !item.latest_resolution.success ? "Failed" : "Resolved"}</span>
                </div>`
              )
              .join("")
          : `<div class="p-8 text-center type-support">No resolved incidents found.</div>`;
        if (items.length) showDet(items[0]);
        listEl.querySelectorAll("[data-idx]").forEach((el) =>
          el.addEventListener("click", () => showDet(items[Number(el.dataset.idx)]))
        );
      } catch (err) {
        listEl.innerHTML = `<div class="p-6 text-[#FF94A1]">${esc(err.message)}</div>`;
      }
    }
    window.filterHistory = load;
    load();
  }

  async function initSettingsPage() {
    const themeSwitch = document.getElementById("set-theme-switch");
    if (themeSwitch) {
      const isObsidian = (localStorage.getItem("resolveiq_theme") || "midnight") === "obsidian";
      themeSwitch.dataset.checked = String(isObsidian);
      themeSwitch.setAttribute("aria-checked", String(isObsidian));
      themeSwitch.addEventListener("click", () => {
        const next = themeSwitch.dataset.checked !== "true";
        themeSwitch.dataset.checked = String(next);
        themeSwitch.setAttribute("aria-checked", String(next));
        const mode = next ? "obsidian" : "midnight";
        document.documentElement.setAttribute("data-theme", mode);
        localStorage.setItem("resolveiq_theme", mode);
        showToast(next ? "Obsidian dark enabled" : "Midnight Glass enabled");
      });
    }

    const retainSwitch = document.getElementById("set-auto-retain-switch");
    if (retainSwitch) {
      const enabled = localStorage.getItem("resolveiq_auto_retain") !== "false";
      retainSwitch.dataset.checked = String(enabled);
      retainSwitch.setAttribute("aria-checked", String(enabled));
      retainSwitch.addEventListener("click", () => {
        const next = retainSwitch.dataset.checked !== "true";
        retainSwitch.dataset.checked = String(next);
        retainSwitch.setAttribute("aria-checked", String(next));
        localStorage.setItem("resolveiq_auto_retain", String(next));
        showToast(next ? "Auto-retention enabled" : "Auto-retention paused");
      });
    }

    const defaultEnvSel = document.getElementById("set-default-env");
    if (defaultEnvSel) {
      defaultEnvSel.value = getSelectedEnv();
      defaultEnvSel.addEventListener("change", () => {
        sessionStorage.setItem("resolveiq_env", defaultEnvSel.value);
        const hdrEnv = document.querySelector('header select[aria-label="Environment"]');
        if (hdrEnv) hdrEnv.value = defaultEnvSel.value;
        showToast(`Active environment set to ${defaultEnvSel.value}`);
      });
    }

    const motionBadge = document.getElementById("set-motion-status");
    if (motionBadge) {
      const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      motionBadge.textContent = reduced ? "Reduced" : "Standard";
    }

    async function loadHealth(force = false) {
      try {
        const h = await window.ResonanceAPI.get(`/health${force ? "?force=true" : ""}`);
        const cfg = h.config || {};
        const bankInp = document.getElementById("set-bank-id");
        if (bankInp) bankInp.value = cfg.hindsight_bank_id || "resonance-incidents";
        const hsUrlInp = document.getElementById("set-hs-url");
        if (hsUrlInp) hsUrlInp.value = cfg.hindsight_base_url || "https://api.hindsight.vectorize.io";
        const groqModelInp = document.getElementById("set-groq-model");
        if (groqModelInp) groqModelInp.value = cfg.groq_model || "openai/gpt-oss-120b";
        const apiUrlInp = document.getElementById("set-api-url");
        if (apiUrlInp) apiUrlInp.value = cfg.api_base_url || "http://localhost:8000/api";

        const hsBadge = document.getElementById("set-hs-badge");
        if (hsBadge) {
          hsBadge.textContent = h.hindsight?.connected ? "Connected" : "Disconnected";
          hsBadge.className = `status-pill ${h.hindsight?.connected ? "status-resolved" : "status-critical"}`;
        }

        const groqBadge = document.getElementById("set-groq-badge");
        const groqDetail = document.getElementById("set-groq-detail");
        if (groqBadge) {
          groqBadge.textContent = h.groq?.connected ? "Connected" : "Blocked / Error";
          groqBadge.className = `status-pill ${h.groq?.connected ? "status-resolved" : "status-critical"}`;
        }
        if (groqDetail && h.groq?.error) {
          groqDetail.textContent = h.groq.error;
        } else if (groqDetail && h.groq?.connected) {
          groqDetail.textContent = "Structured JSON triage and root-cause synthesis active";
        }

        const grid = document.getElementById("settings-health-grid");
        if (grid) {
          grid.innerHTML = `
            <div class="apple-row px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <p class="type-label text-[#F7F8FC]">SQLite persistence</p>
                <p class="type-support mt-0.5">Local incident, investigation, and memory telemetry store</p>
              </div>
              <span class="status-pill ${h.sqlite?.connected ? "status-resolved" : "status-critical"} font-mono shrink-0">${h.sqlite?.connected ? "Connected" : "Error"}</span>
            </div>
            <div class="apple-row px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="type-label text-[#F7F8FC]">Groq AI (${esc(cfg.groq_model || "openai/gpt-oss-120b")})</p>
                <p class="type-support mt-0.5">${esc(h.groq?.connected ? "Verified API authentication and model inference" : h.groq?.error || "Unavailable")}</p>
              </div>
              <span class="status-pill ${h.groq?.connected ? "status-resolved" : "status-critical"} font-mono shrink-0">${h.groq?.connected ? "Connected" : "HTTP 403 / Offline"}</span>
            </div>
            <div class="apple-row px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <p class="type-label text-[#F7F8FC]">Hindsight persistent memory</p>
                <p class="type-support mt-0.5">Bank: ${esc(cfg.hindsight_bank_id || "resonance-incidents")}</p>
              </div>
              <span class="status-pill ${h.hindsight?.connected ? "status-memory" : "status-critical"} font-mono shrink-0">${h.hindsight?.connected ? `Connected (${h.hindsight.total_memories ?? 0} units)` : "Offline"}</span>
            </div>`;
        }
      } catch (err) {
        showToast(err.message, true);
      }
    }

    const retestBtn = document.getElementById("set-retest-btn");
    if (retestBtn) {
      retestBtn.addEventListener("click", async () => {
        retestBtn.disabled = true;
        retestBtn.innerHTML = `<i data-lucide="refresh-cw" class="w-4 h-4"></i> Testing...`;
        refreshIcons();
        await loadHealth(true);
        retestBtn.disabled = false;
        retestBtn.innerHTML = `<i data-lucide="refresh-cw" class="w-4 h-4"></i> Retest Connections`;
        refreshIcons();
        showToast("Live connection status refreshed");
      });
    }

    await loadHealth(false);
  }

  /* =========================================================
     ROUTER
  ========================================================= */
  document.addEventListener("DOMContentLoaded", () => {
    M().animatePageEnter?.(document.querySelector("[data-motion-page]"));
    const path = window.location.pathname;
    if (path.includes("LandingPage") || path === "/") {
      initLandingPage();
      return;
    }
    if (path.includes("LoginDemoAccess")) {
      initLoginPage();
      return;
    }
    initShell();
    if (path.includes("ai-assistant") || path.includes("AIAssistant")) initAIAssistantPage();
    else if (path.includes("MainDashboard")) initDashboardPage();
    else if (path.includes("IncidentManagement")) initIncidentsPage();
    else if (path.includes("NewIncidentInvestigation")) initNewInvestigationPage();
    else if (path.includes("AIInvestigationWorkspace")) initWorkspacePage();
    else if (path.includes("HindsightMemoryCenter")) initMemoryCenterPage();
    else if (path.includes("AnalyticsInsights")) initAnalyticsPage();
    else if (path.includes("RunbooksLibrary")) initRunbooksPage();
    else if (path.includes("IncidentHistory")) initHistoryPage();
    else if (path.includes("Settings")) initSettingsPage();
    refreshIcons();
  });
})();
