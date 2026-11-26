/* PMI — データレイヤー（Supabase / デモ）
   画面側（app.js）は window.PMI だけを使う。 */
(() => {
"use strict";
const C = window.PMI_CONFIG || {};
const DEMO = !C.SUPABASE_URL || !C.SUPABASE_ANON_KEY;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function fail(msg, code) { const e = new Error(msg); if(code) e.code = code; return e; }

/* ─── Supabase 版 ────────────────────────── */
function supabaseBackend() {
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const mapErr = e => {
    const m = (e && e.message) || "";
    if (/failed to fetch|network/i.test(m)) return fail("通信できませんでした。", "network");
    if (/row-level security|permission/i.test(m)) return fail("この操作の権限がありません。", "denied");
    return fail(m || "エラーが発生しました。");
  };
  const ok = r => { if(r.error) throw mapErr(r.error); return r.data; };

  let _userId = null;

  return {
    demo: false,
    _noteCache: {},

    async session() {
      let { data } = await sb.auth.getSession();
      let s = data && data.session;
      if (!s) {
        const r = await sb.auth.signInAnonymously();
        if (r.error) throw mapErr(r.error);
        s = r.data && r.data.session;
      }
      if (!s) throw fail("接続できませんでした。");
      _userId = s.user.id;
      return { id: _userId };
    },

    // 今日のバッチを {date, properties:[...]} で返す。なければ null
    async loadToday() {
      const d = today();
      const r = await sb.from("pmi_batches").select("date,properties").eq("date", d).maybeSingle();
      if (r.error) throw mapErr(r.error);
      if (!r.data || !Array.isArray(r.data.properties)) return null;
      return { date: r.data.date, properties: r.data.properties };
    },

    async saveBatch(properties) {
      const d = today();
      const r = await sb.from("pmi_batches")
        .upsert({ date: d, properties }, { onConflict: "date" });
      if (r.error) throw mapErr(r.error);
    },

    // { url: snapshot } マップ
    async loadHearts() {
      if (!_userId) return {};
      const r = await sb.from("pmi_hearts").select("property_url,snapshot").eq("user_id", _userId);
      if (r.error) throw mapErr(r.error);
      const map = {};
      (r.data || []).forEach(row => { map[row.property_url] = row.snapshot; });
      return map;
    },

    async toggleHeart(url, snapshot) {
      if (!_userId) throw fail("セッションがありません。");
      const r = await sb.from("pmi_hearts").select("id").eq("user_id", _userId).eq("property_url", url).maybeSingle();
      if (r.error) throw mapErr(r.error);
      if (r.data) {
        ok(await sb.from("pmi_hearts").delete().eq("user_id", _userId).eq("property_url", url));
        return false;
      } else {
        ok(await sb.from("pmi_hearts").insert({ user_id: _userId, property_url: url, snapshot: snapshot || {} }));
        return true;
      }
    },

    // 特定URLのメモ本文を返す（文字列、なければ ""）
    async loadNotes(url) {
      if (!_userId) return "";
      if (this._noteCache[url] !== undefined) return this._noteCache[url];
      const r = await sb.from("pmi_notes").select("body").eq("user_id", _userId).eq("property_url", url).maybeSingle();
      if (r.error) throw mapErr(r.error);
      const body = r.data?.body || "";
      this._noteCache[url] = body;
      return body;
    },

    async saveNote(url, body) {
      if (!_userId) throw fail("セッションがありません。");
      if (!body || !body.trim()) {
        ok(await sb.from("pmi_notes").delete().eq("user_id", _userId).eq("property_url", url));
        delete this._noteCache[url];
      } else {
        ok(await sb.from("pmi_notes").upsert(
          { user_id: _userId, property_url: url, body: body.trim() },
          { onConflict: "user_id,property_url" }
        ));
        this._noteCache[url] = body.trim();
      }
    },

    // 全メモを更新日時降順で返す [{property_url, body, updated_at}]
    async loadAllNotes() {
      if (!_userId) return [];
      const r = await sb.from("pmi_notes")
        .select("property_url,body,updated_at")
        .eq("user_id", _userId)
        .order("updated_at", { ascending: false });
      if (r.error) throw mapErr(r.error);
      return r.data || [];
    },
  };
}

/* ─── デモ版（Supabase 未設定時）────────── */
function demoBackend() {
  const LS_H = "pmi-demo-hearts", LS_N = "pmi-demo-notes";
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)||'{}'); } catch(e){ return {}; } };
  const lsSet = (k,v) => { try { localStorage.setItem(k,JSON.stringify(v)); } catch(e){} };
  return {
    demo: true,
    _noteCache: {},
    async session() { return { id: "demo" }; },
    async loadToday() { return null; },
    async saveBatch() {},
    async loadHearts() { return lsGet(LS_H); },
    async toggleHeart(url, snapshot) {
      const h = lsGet(LS_H);
      if (h[url]) { delete h[url]; lsSet(LS_H, h); return false; }
      h[url] = snapshot || {}; lsSet(LS_H, h); return true;
    },
    async loadNotes(url) {
      const n = lsGet(LS_N);
      return n[url] || "";
    },
    async saveNote(url, body) {
      const n = lsGet(LS_N);
      if (!body || !body.trim()) { delete n[url]; } else { n[url] = body.trim(); }
      lsSet(LS_N, n);
    },
    async loadAllNotes() {
      const n = lsGet(LS_N);
      return Object.entries(n).map(([property_url, body]) => ({
        property_url, body, updated_at: new Date().toISOString()
      }));
    },
  };
}

window.PMI = DEMO ? demoBackend() : supabaseBackend();
})();
