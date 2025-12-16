/* ====== Admin editor (static, in-browser) ======
   - Load categories + faqs JSON
   - Filter list
   - Form-based edit with preview
   - Export updated faqs.json
   This is a prototype: production should be API/DB with audit + approval.
*/
const $ = (sel) => document.querySelector(sel);

const els = {
  find: $("#find"),
  cat: $("#cat"),
  owner: $("#owner"),
  btnNew: $("#btnNew"),
  btnExport: $("#btnExport"),
  btnReload: $("#btnReload"),
  status: $("#status"),
  list: $("#list"),

  editorCard: $("#editorCard"),
  eId: $("#eId"),
  eCat: $("#eCat"),
  eQ: $("#eQ"),
  eA: $("#eA"),
  eTags: $("#eTags"),
  eOwner: $("#eOwner"),
  eUpdated: $("#eUpdated"),
  btnSave: $("#btnSave"),
  btnCancel: $("#btnCancel"),
  btnDelete: $("#btnDelete"),
  eMeta: $("#eMeta"),
  preview: $("#preview"),
};

let categories = [];
let faqs = [];
let editingIndex = null; // index in array

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
function normalize(s){ return String(s||"").toLowerCase().replace(/\s+/g," ").trim(); }

function answerPreview(answer) {
  const s = String(answer || "").replace(/\r/g, "");
  return s.replace(/\n+/g, " ").slice(0, 200) + (s.length > 200 ? "…" : "");
}

function fmtBadges(item) {
  const catName = categories.find(c => c.id === item.category)?.name || item.category;
  const tags = (item.tags||[]).slice(0,7).join(", ");
  return `
    <div class="faqCard__badges">
      <span class="badge">カテゴリ：${escapeHtml(catName)}</span>
      <span class="badge">更新：${escapeHtml(item.updatedAt||"-")}</span>
      <span class="badge">担当：${escapeHtml(item.owner||"-")}</span>
      ${tags ? `<span class="badge">タグ：${escapeHtml(tags)}</span>` : ""}
    </div>
  `;
}

function renderPreview(item) {
  els.preview.innerHTML = `
    <div class="faqCard__q">${escapeHtml(item.question||"（未入力）")}</div>
    ${fmtBadges(item)}
    <div class="faqCard__a">${escapeHtml(answerPreview(item.answer||""))}</div>
  `;
}

function setStatus(msg){ els.status.textContent = msg; }

async function loadJson(path) {
  const r = await fetch(path, { cache: "no-store" });
  if (!r.ok) throw new Error(`${path} を読み込めませんでした`);
  return await r.json();
}

function fillCategories() {
  for (const c of categories) {
    const o1 = document.createElement("option");
    o1.value = c.id;
    o1.textContent = c.name;
    els.cat.appendChild(o1);

    const o2 = document.createElement("option");
    o2.value = c.id;
    o2.textContent = c.name;
    els.eCat.appendChild(o2);
  }
}

function renderList() {
  const q = normalize(els.find.value);
  const cat = els.cat.value;
  const owner = normalize(els.owner.value);

  let list = faqs.map((item, idx) => ({ item, idx }));

  if (cat) list = list.filter(x => x.item.category === cat);
  if (owner) list = list.filter(x => normalize(x.item.owner).includes(owner));

  if (q) {
    list = list.filter(x => {
      const hay = normalize([x.item.id, x.item.question, x.item.answer, (x.item.tags||[]).join(" "), x.item.owner].join(" "));
      return hay.includes(q);
    });
  }

  els.list.innerHTML = "";
  for (const x of list) {
    const row = document.createElement("div");
    row.className = "adminRow";
    row.innerHTML = `
      <div class="adminRow__main">
        <div class="adminRow__title">${escapeHtml(x.item.question)}</div>
        <div class="adminRow__meta">
          id: <code>${escapeHtml(x.item.id)}</code> /
          カテゴリ: ${escapeHtml(categories.find(c=>c.id===x.item.category)?.name || x.item.category)} /
          更新: ${escapeHtml(x.item.updatedAt||"-")} /
          担当: ${escapeHtml(x.item.owner||"-")}
        </div>
      </div>
      <div class="adminRow__actions">
        <button class="btn btn--sm btn--ghost" data-edit="${x.idx}">編集</button>
      </div>
    `;
    row.querySelector("[data-edit]")?.addEventListener("click", () => openEditor(x.idx));
    els.list.appendChild(row);
  }

  setStatus(`表示：${list.length}件 / 全体：${faqs.length}件`);
}

function openEditor(idx) {
  editingIndex = idx;
  const item = faqs[idx];
  els.editorCard.hidden = false;

  els.eId.value = item.id || "";
  els.eCat.value = item.category || "";
  els.eQ.value = item.question || "";
  els.eA.value = item.answer || "";
  els.eTags.value = (item.tags || []).join(",");
  els.eOwner.value = item.owner || "";
  els.eUpdated.value = item.updatedAt || "";

  els.eMeta.textContent = `編集中：${item.id}`;
  renderPreview(item);
  window.scrollTo({ top: els.editorCard.getBoundingClientRect().top + window.scrollY - 80, behavior:"smooth" });
}

function openNew() {
  const today = new Date().toISOString().slice(0,10);
  const item = {
    id: "",
    question: "",
    answer: "",
    category: categories[0]?.id || "",
    tags: [],
    updatedAt: today,
    owner: "ヘルプデスク",
  };
  faqs.unshift(item);
  openEditor(0);
  renderList();
}

function readEditor() {
  const id = els.eId.value.trim();
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error("id は英数字とハイフンのみ（例：teams-mic）");
  // uniqueness check
  const dupe = faqs.some((x, i) => i !== editingIndex && x.id === id);
  if (dupe) throw new Error("id が重複しています");

  const category = els.eCat.value;
  const question = els.eQ.value.trim();
  if (!question) throw new Error("質問（タイトル）は必須です");

  const answer = els.eA.value.trim();
  const tags = els.eTags.value.split(",").map(s => s.trim()).filter(Boolean);
  const owner = els.eOwner.value.trim() || "ヘルプデスク";

  const updatedAt = els.eUpdated.value.trim();
  if (updatedAt && !/^\d{4}-\d{2}-\d{2}$/.test(updatedAt)) throw new Error("更新日は YYYY-MM-DD");

  return {
    id, question, answer, category, tags, owner,
    updatedAt: updatedAt || new Date().toISOString().slice(0,10)
  };
}

function save() {
  if (editingIndex === null) return;
  const item = readEditor();
  faqs[editingIndex] = item;
  renderList();
  renderPreview(item);
  els.eMeta.textContent = "保存しました（※エクスポートで反映）";
}

function del() {
  if (editingIndex === null) return;
  const item = faqs[editingIndex];
  if (!confirm(`削除しますか？\n\n${item.question}`)) return;
  faqs.splice(editingIndex, 1);
  editingIndex = null;
  els.editorCard.hidden = true;
  renderList();
}

function exportJson() {
  // minimal validation
  for (const [i, item] of faqs.entries()) {
    const req = ["id","question","answer","category","tags","updatedAt","owner"];
    for (const k of req) if (!(k in item)) throw new Error(`項目不足: [${i}].${k}`);
    if (!Array.isArray(item.tags)) throw new Error(`tags は配列: [${i}]`);
  }

  const blob = new Blob([JSON.stringify(faqs, null, 2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "faqs.json";
  a.click();
  URL.revokeObjectURL(a.href);
  setStatus("エクスポートしました（faqs.json）");
}

async function reload() {
  setStatus("読み込み中...");
  categories = await loadJson("./data/categories.json");
  faqs = await loadJson("./data/faqs.json");
  els.cat.innerHTML = '<option value="">すべて</option>';
  els.eCat.innerHTML = "";
  fillCategories();
  renderList();
  els.editorCard.hidden = true;
  editingIndex = null;
  setStatus("読み込み完了");
}

function wire() {
  els.find.addEventListener("input", renderList);
  els.cat.addEventListener("change", renderList);
  els.owner.addEventListener("input", renderList);
  els.btnNew.addEventListener("click", openNew);
  els.btnExport.addEventListener("click", () => { try { exportJson(); } catch (e) { alert(e.message || String(e)); } });
  els.btnReload.addEventListener("click", () => reload().catch(e => alert(e.message || String(e))));

  const updatePreview = () => {
    try {
      const item = {
        id: els.eId.value.trim(),
        category: els.eCat.value,
        question: els.eQ.value.trim(),
        answer: els.eA.value.trim(),
        tags: els.eTags.value.split(",").map(s=>s.trim()).filter(Boolean),
        owner: els.eOwner.value.trim(),
        updatedAt: els.eUpdated.value.trim(),
      };
      renderPreview(item);
    } catch {}
  };

  ["input","change"].forEach(evt => {
    [els.eId, els.eCat, els.eQ, els.eA, els.eTags, els.eOwner, els.eUpdated].forEach(el => el.addEventListener(evt, updatePreview));
  });

  els.btnSave.addEventListener("click", () => { try { save(); } catch (e) { alert(e.message || String(e)); } });
  els.btnCancel.addEventListener("click", () => { els.editorCard.hidden = true; editingIndex = null; });
  els.btnDelete.addEventListener("click", del);
}

reload().then(wire).catch(e => alert(e.message || String(e)));
