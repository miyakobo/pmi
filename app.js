/* PMI — アプリロジック */
(() => {
"use strict";

/* =====================================================================
   状態
   ===================================================================== */
let st = {
  today:      [],  // 今日の10件
  hearts:     {},  // { url: snapshot }
  notes:      {},  // { url: body }
  tab:        "today",
  loading:    true,
  error:      null,
};

/* =====================================================================
   ユーティリティ
   ===================================================================== */
function $(id){ return document.getElementById(id); }

let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

function dateLabel(iso) {
  const d = new Date(iso);
  const days = ["日","月","火","水","木","金","土"];
  return `${d.getMonth()+1}.${d.getDate()} ${days[d.getDay()]}`;
}

/* =====================================================================
   初期化
   ===================================================================== */
async function init() {
  try {
    await PMI.session();
    const [today, hearts, notes] = await Promise.all([
      PMI.loadToday(),
      PMI.loadHearts(),
      PMI.loadNotes(),
    ]);
    st.today  = today;
    st.hearts = hearts;
    st.notes  = notes;
    st.loading = false;
  } catch(e) {
    st.loading = false;
    st.error = e.message || "読み込みに失敗しました";
  }

  // ヘッダー日付（今日）
  const d = new Date();
  $("hd-date").textContent = dateLabel(d.toISOString());

  // NEW バッジ（今日の中で is_new なもの）
  const nc = st.today.filter(p => p.is_new).length;
  if (nc > 0) { $("hd-new").textContent = `NEW ${nc}`; $("hd-new").style.display = "block"; }

  renderToday();
  renderColBadge();
}

/* =====================================================================
   今日のカード一覧
   ===================================================================== */
function renderToday() {
  const wrap = $("view-today");

  if (st.loading) {
    wrap.innerHTML = `<div class="spinner-wrap"><div class="spinner"></div></div>`;
    return;
  }
  if (st.error) {
    wrap.innerHTML = `<div class="empty">
      <div class="empty-ico">⚠️</div>
      <div class="empty-title">読み込みに失敗</div>
      <div class="empty-sub">${st.error}</div>
    </div>`;
    return;
  }
  if (!st.today.length) {
    wrap.innerHTML = `<div class="empty">
      <div class="empty-ico">🏢</div>
      <div class="empty-title">今日のデータはまだありません</div>
      <div class="empty-sub">ルーチンが毎朝9:00に<br>18サイトから10件を収集します</div>
    </div>`;
    return;
  }

  wrap.innerHTML = "";
  st.today.forEach(p => wrap.appendChild(buildCard(p)));
}

function buildCard(p) {
  const url   = p.url || "";
  const isH   = !!st.hearts[url];
  const note  = st.notes[url] || "";
  const hasN  = note.length > 0;
  const photos = Array.isArray(p.photos) ? p.photos : [];

  /* ---- carousel ---- */
  let carHtml = "";
  if (photos.length > 0) {
    const slides = photos.map((u, i) => `
      <div class="car-slide">
        <img src="${esc(u)}"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
          loading="lazy" alt="">
        <div class="car-fb" style="display:none">🏢</div>
      </div>`).join("");

    const counter = photos.length > 1
      ? `<div class="car-counter" id="cnt-${esc(url)}">1/${photos.length}</div>` : "";
    const dots = photos.length > 1
      ? `<div class="car-dots">${photos.map((_,i) =>
          `<div class="dot${i===0?" on":""}" id="dot-${esc(url)}-${i}"></div>`).join("")}</div>`
      : "";

    carHtml = `
      <div class="carousel">
        <div class="car-track" id="car-${esc(url)}"
          onscroll="onCarScroll(this,'${esc(url)}',${photos.length})">${slides}</div>
        ${counter}${dots}
        ${p.is_new ? '<div class="new-badge">NEW</div>' : ""}
      </div>`;
  } else {
    carHtml = `
      <div class="no-photo">🏢</div>`;
  }

  /* ---- tags ---- */
  const tagsHtml = (Array.isArray(p.tags) && p.tags.length)
    ? p.tags.map(t => `<span class="tag">${esc(t)}</span>`).join("") : "";

  /* ---- meta ---- */
  const metaHtml = p.meta ? `<div class="card-meta">${esc(p.meta)}</div>` : "";

  const el = document.createElement("div");
  el.className = "card";
  el.id = `card-${esc(url)}`;
  el.innerHTML = `
    ${carHtml}
    <div class="card-body">
      <div class="card-src">${esc(p.source || "")}</div>
      <div class="card-name">${esc(p.name || "(名称不明)")}</div>
      ${tagsHtml ? `<div class="card-tags">${tagsHtml}</div>` : ""}
      ${metaHtml}
      <div class="note-wrap">
        <div class="note-show${hasN?" on":""}" id="ns-${esc(url)}">${esc(note)}</div>
        <div class="note-editor" id="ne-${esc(url)}">
          <textarea class="note-ta" id="nta-${esc(url)}"
            placeholder="感想を書く..."
            oninput="onNoteInput('${esc(url)}')"
          >${esc(note)}</textarea>
          <div class="note-bar">
            <button class="note-done" onclick="closeNote('${esc(url)}')">完了</button>
          </div>
        </div>
      </div>
      <div class="card-acts">
        <button class="act act-default${isH?" heart-on":""}" id="hb-${esc(url)}"
          onclick="onHeart('${esc(url)}')">
          ${isH?"♥":"♡"} コレクション
        </button>
        <button class="act act-default${hasN?" note-on":""}" id="nb-${esc(url)}"
          onclick="onNote('${esc(url)}')">
          ✏ 感想
        </button>
        <a href="${esc(url)}" target="_blank" rel="noopener" class="act act-default">
          ↗ サイト
        </a>
      </div>
    </div>`;
  return el;
}

/* =====================================================================
   カルーセル
   ===================================================================== */
function onCarScroll(track, url, total) {
  const idx = Math.round(track.scrollLeft / track.clientWidth);
  const cnt = $(`cnt-${url}`);
  if (cnt) cnt.textContent = `${idx+1}/${total}`;
  for (let i = 0; i < total; i++) {
    const d = $(`dot-${url}-${i}`);
    if (d) d.className = "dot" + (i === idx ? " on" : "");
  }
}
window.onCarScroll = onCarScroll;

/* =====================================================================
   コレクション（ハート）
   ===================================================================== */
async function onHeart(url) {
  const p = st.today.find(x => x.url === url);
  const snapshot = p ? { source: p.source, name: p.name, url: p.url, photos: p.photos } : {};
  try {
    const added = await PMI.toggleHeart(url, snapshot);
    if (added) { st.hearts[url] = snapshot; toast("コレクションに追加しました"); }
    else        { delete st.hearts[url];     toast("コレクションから削除しました"); }
    updateHeartBtn(url);
    renderColBadge();
  } catch(e) { toast(e.message || "エラーが発生しました"); }
}
window.onHeart = onHeart;

function updateHeartBtn(url) {
  const isH = !!st.hearts[url];
  const btn = $(`hb-${url}`);
  if (!btn) return;
  btn.className = `act act-default${isH?" heart-on":""}`;
  btn.textContent = (isH ? "♥" : "♡") + " コレクション";
}

/* =====================================================================
   感想メモ
   ===================================================================== */
function onNote(url) {
  const e = $(`ne-${url}`);
  if (!e) return;
  if (e.classList.contains("on")) { closeNote(url); return; }
  e.classList.add("on");
  const ta = $(`nta-${url}`);
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}
window.onNote = onNote;

async function closeNote(url) {
  const e = $(`ne-${url}`);
  if (e) e.classList.remove("on");
  const ta = $(`nta-${url}`);
  if (!ta) return;
  const body = ta.value;
  try {
    await PMI.saveNote(url, body);
    if (body.trim()) st.notes[url] = body.trim();
    else delete st.notes[url];
    const show = $(`ns-${url}`);
    const nbtn = $(`nb-${url}`);
    if (show) {
      show.textContent = body.trim();
      show.className = `note-show${body.trim() ? " on" : ""}`;
    }
    if (nbtn) {
      nbtn.className = `act act-default${body.trim() ? " note-on" : ""}`;
    }
  } catch(e2) { toast(e2.message || "保存に失敗しました"); }
}
window.closeNote = closeNote;

let noteTmr = {};
function onNoteInput(url) {
  clearTimeout(noteTmr[url]);
  noteTmr[url] = setTimeout(() => {
    const ta = $(`nta-${url}`);
    if (!ta) return;
    PMI.saveNote(url, ta.value).catch(() => {});
    if (ta.value.trim()) st.notes[url] = ta.value.trim();
    else delete st.notes[url];
  }, 800);
}
window.onNoteInput = onNoteInput;

/* =====================================================================
   コレクションタブ
   ===================================================================== */
function renderCollections() {
  const wrap = $("view-col");
  const urls = Object.keys(st.hearts);

  if (!urls.length) {
    wrap.innerHTML = `<div class="empty">
      <div class="empty-ico">❤️</div>
      <div class="empty-title">まだコレクションなし</div>
      <div class="empty-sub">カードの「♡ コレクション」を<br>タップすると保存されます</div>
    </div>`;
    return;
  }

  wrap.innerHTML = `<div class="section-label">${urls.length}件のコレクション</div>
    <div class="col-grid">
      ${urls.map(url => {
        const snap = st.hearts[url] || {};
        const thumb = Array.isArray(snap.photos) && snap.photos[0] ? snap.photos[0] : "";
        const src   = snap.source || "";
        const name  = snap.name   || url;
        return `<div class="col-card" onclick="goToCard('${esc(url)}')">
          <div class="col-thumb">${thumb
            ? `<img src="${esc(thumb)}" loading="lazy" alt=""
                onerror="this.parentNode.innerHTML='<div class=col-fb>🏢</div>'">`
            : `<div class="col-fb">🏢</div>`}
          </div>
          <div class="col-info">
            <div class="col-src">${esc(src)}</div>
            <div class="col-name">${esc(name)}</div>
          </div>
        </div>`;
      }).join("")}
    </div>`;
}

function goToCard(url) {
  switchTab("today");
  setTimeout(() => {
    const el = $(`card-${url}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 60);
}
window.goToCard = goToCard;

function renderColBadge() {
  const cnt = Object.keys(st.hearts).length;
  const b = $("tab-badge-col");
  if (b) { b.className = cnt > 0 ? "tab-badge on" : "tab-badge"; b.textContent = cnt || ""; }
}

/* =====================================================================
   タブ切替
   ===================================================================== */
function switchTab(tab) {
  st.tab = tab;
  ["today","col"].forEach(t => {
    $(`view-${t}`).classList.toggle("on", t === tab);
    $(`tab-${t}`).classList.toggle("on",  t === tab);
  });
  if (tab === "col") renderCollections();
}
window.switchTab = switchTab;

/* =====================================================================
   XSS 対策
   ===================================================================== */
function esc(s) {
  return String(s)
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;")
    .replace(/'/g,"&#39;");
}

/* =====================================================================
   起動
   ===================================================================== */
document.addEventListener("DOMContentLoaded", init);
})();
