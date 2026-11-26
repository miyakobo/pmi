"use strict";

/* ─── state ─────────────────────────────── */
const st = {
  today:    [],   // [{url,name,source,photos,tags,meta}]
  hearts:   {},   // { url: snapshot }
  colOrder: [],   // ordered urls for collection tab
  noteOpen: null, // url of card whose editor is open
};

/* ─── helpers ───────────────────────────── */
const $ = id => document.getElementById(id);
const esc = s => (s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");

let _toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("ja-JP", { month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit" });
}

/* ─── tabs ───────────────────────────────── */
function switchTab(name) {
  ["today","col","notes"].forEach(t => {
    document.querySelector(`#view-${t}`)?.classList.toggle("on", t === name);
    const tb = $(`tab-${t}`);
    if (tb) tb.classList.toggle("on", t === name);
    const hn = $(`hn-${t}`);
    if (hn) hn.classList.toggle("on", t === name);
  });
  if (name === "col")   renderCollections();
  if (name === "notes") renderNotes();
}

/* ─── init ───────────────────────────────── */
async function init() {
  // date header
  const now = new Date();
  const dStr = now.toLocaleDateString("ja-JP", { month:"numeric", day:"numeric", weekday:"short" });
  $("hd-date").textContent = dStr;

  try {
    await PMI.session();
    const [data, hearts] = await Promise.all([PMI.loadToday(), PMI.loadHearts()]);
    st.hearts = hearts;
    st.colOrder = Object.keys(hearts);
    updateBadges();

    if (!data || !data.properties?.length) {
      $("view-today").innerHTML =
        `<div class="empty"><div class="empty-icon">📐</div>
         <div class="empty-title">まだデータがありません</div>
         <div class="empty-sub">毎朝9時に自動収集されます</div></div>`;
      return;
    }

    st.today = data.properties;
    const freshDate = new Date(data.date);
    const isToday = freshDate.toDateString() === now.toDateString();
    $("hd-new").textContent = isToday ? `${data.properties.length} new` : "";

    renderToday();
  } catch(e) {
    $("view-today").innerHTML =
      `<div class="empty"><div class="empty-icon">⚠️</div>
       <div class="empty-title">読み込みエラー</div>
       <div class="empty-sub">${esc(e.message)}</div></div>`;
  }
}

/* ─── today ──────────────────────────────── */
function renderToday() {
  const wrap = $("view-today");
  wrap.innerHTML = st.today.map((p, i) => buildCard(p, i === 0)).join("");
  // restore existing notes
  st.today.forEach(p => {
    const note = PMI._noteCache?.[p.url];
    if (note) showNotePreview(p.url, note);
  });
}

function buildCard(p, isHero = false) {
  const slides = (p.photos || []).map(src =>
    `<div class="car-slide"><img src="${esc(src)}" alt="${esc(p.name)}" loading="lazy"></div>`
  ).join("") || `<div class="car-slide" style="display:flex;align-items:center;justify-content:center;color:var(--text3);font-size:28px">📷</div>`;

  const dots = (p.photos || []).length > 1
    ? `<div class="car-dots">${(p.photos).map((_,i) =>
        `<div class="car-dot${i===0?" on":""}"></div>`).join("")}</div>` : "";

  const count = (p.photos || []).length > 1
    ? `<div class="car-count">1 / ${p.photos.length}</div>` : "";

  const isHeart = !!st.hearts[p.url];
  const tags = (p.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join("");
  const tagsHtml = tags ? `<div class="card-tags">${tags}</div>` : "";
  const descHtml = p.meta
    ? `<div class="card-desc" id="desc-${CSS.escape(p.url)}">${esc(p.meta)}</div>` : "";

  return `
<div class="card" data-url="${esc(p.url)}">
  <div class="carousel">
    <div class="car-track" onscroll="onCarScroll(this, '${esc(p.url)}')">
      ${slides}
    </div>
    ${dots}${count}
    <button class="card-heart-btn${isHeart?" on":""}" onclick="onHeart('${esc(p.url)}')" aria-label="コレクション">
      ${isHeart?"❤️":"🤍"}
    </button>
    ${isHero ? "" : ""}
  </div>
  <div class="card-body">
    <div class="card-source">${esc(p.source)}</div>
    <div class="card-name">${esc(p.name)}</div>
    ${tagsHtml}
    ${descHtml}
  </div>
  <div class="note-area" id="note-area-${CSS.escape(p.url)}"></div>
  <div class="card-actions">
    <button class="btn btn-heart${isHeart?" on":""}" id="btn-heart-${CSS.escape(p.url)}" onclick="onHeart('${esc(p.url)}')">
      <span>${isHeart?"❤️":"🤍"}</span> <span>${isHeart?"コレクション済み":"コレクション"}</span>
    </button>
    <button class="btn btn-ghost" onclick="onNote('${esc(p.url)}')">✏ 感想</button>
    <a href="${esc(p.url)}" target="_blank" rel="noopener" class="btn-link">↗ サイト</a>
  </div>
</div>`;
}

/* ─── carousel scroll ────────────────────── */
function onCarScroll(track, url) {
  const idx = Math.round(track.scrollLeft / track.clientWidth);
  const card = track.closest(".card");
  card.querySelectorAll(".car-dot").forEach((d, i) => d.classList.toggle("on", i === idx));
  const count = card.querySelector(".car-count");
  if (count) count.textContent = `${idx+1} / ${track.children.length}`;
}

/* ─── heart ──────────────────────────────── */
async function onHeart(url) {
  const p = st.today.find(x => x.url === url) || (st.hearts[url] ? st.hearts[url] : null);
  if (!p) return;
  const wasHeart = !!st.hearts[url];
  try {
    await PMI.toggleHeart(url, wasHeart ? null : p);
    if (wasHeart) {
      delete st.hearts[url];
      st.colOrder = st.colOrder.filter(u => u !== url);
    } else {
      st.hearts[url] = p;
      st.colOrder.unshift(url);
    }
    updateBadges();
    // update all matching buttons / overlays
    document.querySelectorAll(`[data-url="${CSS.escape(url)}"]`).forEach(card => {
      const isNow = !!st.hearts[url];
      const overlay = card.querySelector(".card-heart-btn");
      if (overlay) { overlay.classList.toggle("on", isNow); overlay.textContent = isNow ? "❤️" : "🤍"; }
      const btn = card.querySelector(".btn-heart");
      if (btn) { btn.classList.toggle("on", isNow); btn.innerHTML = `<span>${isNow?"❤️":"🤍"}</span> <span>${isNow?"コレクション済み":"コレクション"}</span>`; }
    });
    toast(wasHeart ? "コレクションから削除しました" : "コレクションに追加しました ❤️");
  } catch(e) { toast("エラー: " + e.message); }
}

/* ─── note ───────────────────────────────── */
async function onNote(url) {
  if (st.noteOpen && st.noteOpen !== url) closeNote(st.noteOpen);
  st.noteOpen = url;

  const area = document.getElementById(`note-area-${CSS.escape(url)}`);
  if (!area) return;

  area.classList.add("open");
  area.innerHTML = `<div class="spinner-wrap"><div class="spinner"></div></div>`;

  try {
    const existing = await PMI.loadNotes(url);
    area.innerHTML = `
      <div class="note-editor">
        <textarea id="note-ta-${CSS.escape(url)}" placeholder="この事例へのメモ・気づきを残す…" rows="3">${esc(existing)}</textarea>
        <div class="note-editor-row">
          <button class="btn-cancel" onclick="closeNote('${esc(url)}')">キャンセル</button>
          <button class="btn-save" onclick="saveNote('${esc(url)}')">保存</button>
        </div>
      </div>`;
    const ta = document.getElementById(`note-ta-${CSS.escape(url)}`);
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  } catch(e) {
    area.innerHTML = `<div class="empty-sub" style="padding:12px;color:var(--red)">${esc(e.message)}</div>`;
  }
}

function closeNote(url) {
  const area = document.getElementById(`note-area-${CSS.escape(url)}`);
  if (area) { area.classList.remove("open"); area.innerHTML = ""; }
  if (st.noteOpen === url) st.noteOpen = null;
}

async function saveNote(url) {
  const ta = document.getElementById(`note-ta-${CSS.escape(url)}`);
  if (!ta) return;
  const body = ta.value.trim();
  try {
    await PMI.saveNote(url, body);
    if (!PMI._noteCache) PMI._noteCache = {};
    PMI._noteCache[url] = body;
    closeNote(url);
    if (body) showNotePreview(url, body);
    toast("保存しました ✓");
  } catch(e) { toast("エラー: " + e.message); }
}

function showNotePreview(url, text) {
  const area = document.getElementById(`note-area-${CSS.escape(url)}`);
  if (!area || !text) return;
  area.classList.add("open");
  area.innerHTML = `<div class="note-preview" onclick="onNote('${esc(url)}')">${esc(text)}</div>`;
}

/* ─── collections ────────────────────────── */
function renderCollections() {
  const wrap = $("view-col");
  if (!st.colOrder.length) {
    wrap.innerHTML = `<div class="empty" style="grid-column:1/-1">
      <div class="empty-icon">❤️</div>
      <div class="empty-title">コレクションがありません</div>
      <div class="empty-sub">気に入った事例の ❤️ を押すと保存されます</div>
    </div>`;
    return;
  }
  wrap.innerHTML = `<div class="col-grid">` +
    st.colOrder.filter(u => st.hearts[u]).map(url => {
      const p = st.hearts[url];
      const img = p.photos?.[0] ? `<img src="${esc(p.photos[0])}" alt="${esc(p.name)}" loading="lazy">` : "";
      return `<div class="col-item" onclick="colOpen('${esc(url)}')">
        ${img}
        <div class="col-item-info">
          <div class="col-item-source">${esc(p.source)}</div>
          <div class="col-item-name">${esc(p.name)}</div>
        </div>
      </div>`;
    }).join("") + `</div>`;
}

function colOpen(url) { window.open(url, "_blank", "noopener"); }

/* ─── notes history ──────────────────────── */
async function renderNotes() {
  const wrap = $("view-notes");
  wrap.innerHTML = `<div class="spinner-wrap"><div class="spinner"></div></div>`;

  try {
    const notes = await PMI.loadAllNotes();
    if (!notes.length) {
      wrap.innerHTML = `<div class="empty">
        <div class="empty-icon">📝</div>
        <div class="empty-title">日誌がありません</div>
        <div class="empty-sub">事例に感想を書くとここに記録されます</div>
      </div>`;
      return;
    }

    // build a lookup map: url → property info
    const lookup = {};
    st.today.forEach(p => { lookup[p.url] = p; });
    Object.entries(st.hearts).forEach(([u, p]) => { if (!lookup[u]) lookup[u] = p; });

    const html = notes.map(n => {
      const p = lookup[n.property_url] || null;
      const thumb = p?.photos?.[0]
        ? `<img src="${esc(p.photos[0])}" alt="" loading="lazy">`
        : `<div class="note-thumb-ph">🏢</div>`;
      const source = esc(p?.source || "");
      const name   = esc(p?.name   || n.property_url);
      const dateStr = fmtDate(n.updated_at);
      return `
<div class="note-entry" onclick="window.open('${esc(n.property_url)}','_blank','noopener')">
  <div class="note-thumb">${thumb}</div>
  <div class="note-entry-body">
    ${source ? `<div class="note-entry-source">${source}</div>` : ""}
    <div class="note-entry-name">${name}</div>
    <div class="note-entry-text">${esc(n.body)}</div>
    <div class="note-entry-date">${dateStr}</div>
  </div>
</div>`;
    }).join("");

    wrap.innerHTML = `<div class="notes-section-header">感想の記録 — ${notes.length}件</div>${html}`;
  } catch(e) {
    wrap.innerHTML = `<div class="empty">
      <div class="empty-icon">⚠️</div>
      <div class="empty-title">読み込みエラー</div>
      <div class="empty-sub">${esc(e.message)}</div>
    </div>`;
  }
}

/* ─── badges ─────────────────────────────── */
function updateBadges() {
  const n = st.colOrder.length;
  const badge = s => s ? String(s) : "";
  ["tab-badge-col","hn-badge-col"].forEach(id => {
    const el = $(id); if (el) el.textContent = badge(n);
  });
}

/* ─── boot ───────────────────────────────── */
document.addEventListener("DOMContentLoaded", () => {
  $("view-today").innerHTML = `<div class="spinner-wrap"><div class="spinner"></div></div>`;
  init();
});
