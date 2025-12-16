/* ====== Q&A PROTOTYPE v2 (static HTML/JS) ======
   Goals:
   - Very easy: search first, open detail, copy link, feedback
   - Practical: category filters, view modes, "ask" form
   - Microsoft-friendly: Azure Static Web Apps built-in auth detection (/.auth/me)
   - No backend: store demo feedback + questions in localStorage
*/
const $ = (sel) => document.querySelector(sel);

const els = {
  q: $("#q"),
  cat: $("#cat"),
  sort: $("#sort"),
  results: $("#results"),
  empty: $("#emptyState"),
  meta: $("#resultMeta"),
  chips: $("#quickChips"),
  kpiFaq: $("#kpiFaq"),
  kpiUpdated: $("#kpiUpdated"),
  btnClear: $("#btnClear"),
  btnAskOpen: $("#btnAskOpen"),
  btnAskOpen2: $("#btnAskOpen2"),
  askSection: $("#askSection"),
  btnAskClose: $("#btnAskClose"),
  askForm: $("#askForm"),
  askTitle: $("#askTitle"),
  askCat: $("#askCat"),
  askBody: $("#askBody"),
  askMeta: $("#askMeta"),
  btnShowMyQuestions: $("#btnShowMyQuestions"),
  myQuestions: $("#myQuestions"),
  btnLogin: $("#btnLogin"),
  btnLogout: $("#btnLogout"),
  btnAdmin: $("#btnAdmin"),
  userBadge: $("#userBadge"),
  tplCard: $("#tplFaqCard"),
  // modal
  modal: $("#articleModal"),
  mTitle: $("#mTitle"),
  mMeta: $("#mMeta"),
  mBody: $("#mBody"),
  btnModalClose: $("#btnModalClose"),
  btnCopyLink: $("#btnCopyLink"),
  copyMeta: $("#copyMeta"),
  btnYes: $("#btnYes"),
  btnNo: $("#btnNo"),
  fbMeta: $("#fbMeta"),
};

let categories = [];
let faqs = [];
let currentView = "all";   // all | popular | latest
let currentModalFaq = null;

const STORE = {
  feedback: (id) => `faq_feedback_v2_${id}`,
  views: (id) => `faq_views_v2_${id}`,
  questions: "helpdesk_questions_v2",
};

const QUICK = ["パスワード", "VPN", "Teams", "Outlook", "OneDrive", "プリンタ", "フィッシング"];
const SYNONYMS = {
  "ログイン": ["サインイン", "認証", "signin"],
  "サインイン": ["ログイン", "認証", "signin"],
  "vpn": ["リモート接続", "社外", "在宅", "接続", "remote"],
  "teams": ["会議", "ミーティング", "通話", "チャット"],
  "outlook": ["メール", "署名", "送受信", "予定表"],
  "onedrive": ["共有", "同期", "クラウド", "ファイル"],
  "プリンタ": ["印刷", "プリンター", "ドライバー", "スキャナ"],
  "パスワード": ["pw", "password", "PIN", "変更", "忘れた"],
  "フィッシング": ["迷惑メール", "不審", "詐欺", "なりすまし"],
};

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[　\t\r\n]+/g, " ")
    .trim();
}

function expandQueryTokens(qNorm) {
  if (!qNorm) return [];
  const baseTokens = qNorm.split(" ").filter(Boolean);
  const out = new Set(baseTokens);

  for (const t of baseTokens) {
    for (const [k, syns] of Object.entries(SYNONYMS)) {
      if (t === k.toLowerCase() || t === k) {
        syns.forEach(x => out.add(normalize(x)));
      }
      // If user types a synonym, also include the key
      if (syns.map(normalize).includes(t)) out.add(normalize(k));
    }
  }

  return Array.from(out).filter(Boolean);
}

function answerPreview(answer) {
  const s = String(answer || "").replace(/\r/g, "");
  // first 160 chars without line breaks
  return s.replace(/\n+/g, " ").slice(0, 160) + (s.length > 160 ? "…" : "");
}

function formatAnswerToHtml(answer) {
  const lines = String(answer || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const isOrdered = lines.some(l => /^\d+\.\s+/.test(l));
  if (isOrdered) {
    const items = lines
      .map(l => l.replace(/^\d+\.\s+/, ""))
      .map(t => `<li>${escapeHtml(t)}</li>`)
      .join("");
    return `<ol>${items}</ol>`;
  }
  return lines.map(l => `<p>${escapeHtml(l)}</p>`).join("") || "<p class='subtle'>（回答が未設定です）</p>";
}

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || ""); } catch { return fallback; }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function readFeedback(id) {
  return readJson(STORE.feedback(id), { yes: 0, no: 0 });
}

function writeFeedback(id, fb) {
  writeJson(STORE.feedback(id), fb);
}

function incViews(id) {
  const k = STORE.views(id);
  const n = Number(localStorage.getItem(k) || "0");
  localStorage.setItem(k, String(n + 1));
}

function getViews(id) {
  return Number(localStorage.getItem(STORE.views(id)) || "0");
}

function calcKpis() {
  els.kpiFaq.textContent = String(faqs.length);
  const max = faqs
    .map(f => f.updatedAt || "")
    .filter(Boolean)
    .sort()
    .pop();
  els.kpiUpdated.textContent = max || "-";
}

function fillCategories() {
  for (const c of categories) {
    const o1 = document.createElement("option");
    o1.value = c.id;
    o1.textContent = `カテゴリ：${c.name}`;
    els.cat.appendChild(o1);

    const o2 = document.createElement("option");
    o2.value = c.id;
    o2.textContent = c.name;
    els.askCat.appendChild(o2);
  }
}

function renderChips() {
  for (const w of QUICK) {
    const b = document.createElement("button");
    b.className = "chip";
    b.type = "button";
    b.textContent = w;
    b.addEventListener("click", () => {
      els.q.value = w;
      render();
      els.q.focus();
    });
    els.chips.appendChild(b);
  }
}

function matchScore(faq, tokens) {
  if (!tokens.length) return 0;
  const hay = normalize([
    faq.question, faq.answer, (faq.tags || []).join(" "),
    faq.owner || "", faq.category || ""
  ].join(" "));
  let score = 0;

  for (const t of tokens) {
    if (!t) continue;
    if (hay.includes(t)) score += 2;
    // title hit = stronger
    if (normalize(faq.question).includes(t)) score += 3;
    // tag hit = strong
    if ((faq.tags || []).map(normalize).some(x => x.includes(t))) score += 2;
  }

  // boost: view mode
  if (currentView === "popular") score += Math.min(5, Math.floor(getViews(faq.id) / 3));
  if (currentView === "latest") {
    // later updatedAt => higher score
    const date = faq.updatedAt || "0000-00-00";
    score += (date >= "2025-01-01") ? 1 : 0;
  }

  return score;
}

function applyViewMode(list) {
  if (currentView === "popular") {
    return list.slice().sort((a,b) => getViews(b.id) - getViews(a.id));
  }
  if (currentView === "latest") {
    return list.slice().sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")));
  }
  return list;
}

function applySort(list, tokens) {
  const sort = els.sort.value;
  if (sort === "updatedAt") {
    return list.slice().sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")));
  }
  if (sort === "title") {
    return list.slice().sort((a,b) => String(a.question||"").localeCompare(String(b.question||"")));
  }
  // relevance (default)
  if (tokens.length) {
    return list.slice().sort((a,b) => matchScore(b, tokens) - matchScore(a, tokens));
  }
  return list;
}

function render() {
  const qNorm = normalize(els.q.value);
  const tokens = expandQueryTokens(qNorm);
  const cat = els.cat.value;

  let list = faqs.slice();
  if (cat) list = list.filter(f => f.category === cat);

  if (tokens.length) {
    list = list
      .map(f => ({ f, s: matchScore(f, tokens) }))
      .filter(x => x.s > 0)
      .sort((a,b) => b.s - a.s)
      .map(x => x.f);
  }

  list = applyViewMode(list);
  list = applySort(list, tokens);

  els.results.innerHTML = "";
  els.empty.hidden = list.length > 0;

  const frag = document.createDocumentFragment();

  for (const faq of list) {
    const node = els.tplCard.content.cloneNode(true);
    const qEl = node.querySelector(".faqCard__q");
    const badges = node.querySelector(".faqCard__badges");
    const aEl = node.querySelector(".faqCard__a");
    const openBtn = node.querySelector(".btnOpen");
    const scoreEl = node.querySelector(".score");

    const catName = categories.find(c => c.id === faq.category)?.name || faq.category;

    qEl.textContent = faq.question;
    aEl.textContent = answerPreview(faq.answer);

    const fb = readFeedback(faq.id);
    badges.innerHTML = `
      <span class="badge">カテゴリ：${escapeHtml(catName)}</span>
      <span class="badge">更新：${escapeHtml(faq.updatedAt || "-")}</span>
      <span class="badge">担当：${escapeHtml(faq.owner || "-")}</span>
      <span class="badge">解決 ${fb.yes} / 未解決 ${fb.no}</span>
    `;

    // score label for transparency when searching
    if (tokens.length) {
      scoreEl.textContent = `関連度：${matchScore(faq, tokens)}`;
    } else {
      scoreEl.textContent = "";
    }

    openBtn.addEventListener("click", () => openModal(faq));

    // also open on card click for convenience (except button)
    node.querySelector(".faqCard").addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      openModal(faq);
    });

    frag.appendChild(node);
  }

  els.results.appendChild(frag);

  const meta = [];
  meta.push(`表示：${list.length}件`);
  if (qNorm) meta.push(`検索：「${els.q.value.trim()}」`);
  if (cat) meta.push(`カテゴリ：「${categories.find(c => c.id === cat)?.name || cat}」`);
  if (currentView !== "all") meta.push(`ビュー：「${currentView}」`);
  els.meta.textContent = meta.join(" / ");
}

function openModal(faq) {
  currentModalFaq = faq;
  incViews(faq.id);

  els.mTitle.textContent = faq.question;

  const catName = categories.find(c => c.id === faq.category)?.name || faq.category;
  els.mMeta.innerHTML = `
    <span class="badge">カテゴリ：${escapeHtml(catName)}</span>
    <span class="badge">更新：${escapeHtml(faq.updatedAt || "-")}</span>
    <span class="badge">担当：${escapeHtml(faq.owner || "-")}</span>
    ${(faq.tags||[]).length ? `<span class="badge">タグ：${escapeHtml(faq.tags.join(", "))}</span>` : ""}
  `;
  els.mBody.innerHTML = formatAnswerToHtml(faq.answer);

  const fb = readFeedback(faq.id);
  els.fbMeta.textContent = `解決: ${fb.yes} / 未解決: ${fb.no}（デモ：端末ローカル）`;
  els.copyMeta.textContent = "";

  // update URL hash so people can share
  history.replaceState(null, "", `#${encodeURIComponent(faq.id)}`);

  if (typeof els.modal.showModal === "function") els.modal.showModal();
  else els.modal.setAttribute("open","open"); // fallback
  render(); // refresh popular/latest ordering + badges
}

function closeModal() {
  currentModalFaq = null;
  if (els.modal.open) els.modal.close();
  // keep hash for share; do not clear automatically
}

function copyArticleLink() {
  if (!currentModalFaq) return;
  const url = `${location.origin}${location.pathname}#${encodeURIComponent(currentModalFaq.id)}`;
  navigator.clipboard?.writeText(url).then(() => {
    els.copyMeta.textContent = "コピーしました";
    setTimeout(() => els.copyMeta.textContent = "", 1500);
  }).catch(() => {
    els.copyMeta.textContent = "コピーに失敗しました";
  });
}

function clickFeedback(kind) {
  if (!currentModalFaq) return;
  const fb = readFeedback(currentModalFaq.id);
  if (kind === "yes") fb.yes += 1;
  if (kind === "no") fb.no += 1;
  writeFeedback(currentModalFaq.id, fb);
  els.fbMeta.textContent = `解決: ${fb.yes} / 未解決: ${fb.no}（デモ：端末ローカル）`;
  render();
}

function toggleAsk(open) {
  els.askSection.hidden = !open;
  if (open) {
    els.askTitle.focus();
    els.askMeta.textContent = "";
  }
}

function saveQuestion(q) {
  const arr = readJson(STORE.questions, []);
  arr.unshift(q);
  writeJson(STORE.questions, arr);
}

function renderMyQuestions() {
  const arr = readJson(STORE.questions, []);
  if (!arr.length) {
    els.myQuestions.innerHTML = "<div class='subtle'>送信履歴はありません。</div>";
    return;
  }
  const rows = arr.slice(0, 30).map(x => {
    const catName = categories.find(c => c.id === x.category)?.name || x.category;
    return `
      <div class="faqCard">
        <div class="faqCard__q">${escapeHtml(x.title)}</div>
        <div class="faqCard__badges">
          <span class="badge">カテゴリ：${escapeHtml(catName)}</span>
          <span class="badge">日時：${escapeHtml(x.createdAt)}</span>
          <span class="badge">状態：${escapeHtml(x.status)}</span>
        </div>
        ${x.body ? `<div class="faqCard__a">${escapeHtml(x.body)}</div>` : ""}
      </div>
    `;
  }).join("");
  els.myQuestions.innerHTML = rows;
}

async function loadJson(path) {
  const r = await fetch(path, { cache: "no-store" });
  if (!r.ok) throw new Error(`${path} を読み込めませんでした`);
  return await r.json();
}

async function tryLoadUser() {
  // Azure Static Web Apps built-in auth: /.auth/me
  try {
    const r = await fetch("/.auth/me", { cache: "no-store" });
    if (!r.ok) return null;
    const data = await r.json();

    // docs often return { clientPrincipal: {...} } but shape can vary
    const principal = data?.clientPrincipal || data?.[0]?.clientPrincipal || null;
    return principal;
  } catch {
    return null;
  }
}

function setSignedInUI(principal) {
  const signedIn = !!principal;
  els.btnLogin.hidden = signedIn;
  els.btnLogout.hidden = !signedIn;

  if (signedIn) {
    const name = principal?.userDetails || principal?.userId || "サインイン済み";
    const roles = (principal?.userRoles || []).filter(Boolean);
    els.userBadge.innerHTML = `
      <span class="badge">ユーザー：${escapeHtml(name)}</span>
      ${roles.length ? `<span class="badge">ロール：${escapeHtml(roles.join(", "))}</span>` : ""}
    `;
    // Prototype: show admin for authenticated. For production, restrict by role (see config).
    els.btnAdmin.hidden = false;
  } else {
    els.userBadge.innerHTML = `<span class="badge">未サインイン</span><span class="badge">閲覧OK / 管理はサインイン推奨</span>`;
    els.btnAdmin.hidden = true;
  }
}

function initViewSwitch() {
  document.querySelectorAll(".seg__btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".seg__btn").forEach(b => b.classList.remove("seg__btn--active"));
      btn.classList.add("seg__btn--active");
      currentView = btn.dataset.view;
      render();
    });
  });
}

function initShortcuts() {
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== els.q) {
      e.preventDefault();
      els.q.focus();
    }
    if (e.key === "Escape") {
      if (els.modal.open) closeModal();
      if (!els.askSection.hidden) toggleAsk(false);
    }
  });
}

function openFromHash() {
  const id = decodeURIComponent((location.hash || "").replace(/^#/, "")).trim();
  if (!id) return;
  const hit = faqs.find(f => f.id === id);
  if (hit) openModal(hit);
}

async function init() {
  categories = await loadJson("./data/categories.json");
  faqs = await loadJson("./data/faqs.json");
  fillCategories();
  renderChips();
  calcKpis();
  initViewSwitch();
  initShortcuts();

  els.q.addEventListener("input", render);
  els.cat.addEventListener("change", render);
  els.sort.addEventListener("change", render);

  els.btnClear.addEventListener("click", () => {
    els.q.value = "";
    els.cat.value = "";
    els.sort.value = "relevance";
    currentView = "all";
    document.querySelectorAll(".seg__btn").forEach(b => b.classList.remove("seg__btn--active"));
    document.querySelector('.seg__btn[data-view="all"]')?.classList.add("seg__btn--active");
    render();
    els.q.focus();
  });

  // ask
  const openAsk = () => toggleAsk(true);
  els.btnAskOpen.addEventListener("click", openAsk);
  els.btnAskOpen2.addEventListener("click", openAsk);
  els.btnAskClose.addEventListener("click", () => toggleAsk(false));

  els.askForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = els.askTitle.value.trim();
    const category = els.askCat.value;
    const body = els.askBody.value.trim();

    const payload = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      title,
      category,
      body,
      status: "受付（デモ）",
      createdAt: new Date().toISOString(),
    };

    saveQuestion(payload);

    els.askTitle.value = "";
    els.askCat.value = "";
    els.askBody.value = "";
    els.askMeta.textContent = "送信しました（デモ）";
    setTimeout(() => els.askMeta.textContent = "", 2000);

    els.myQuestions.hidden = false;
    renderMyQuestions();
  });

  els.btnShowMyQuestions.addEventListener("click", () => {
    els.myQuestions.hidden = !els.myQuestions.hidden;
    if (!els.myQuestions.hidden) renderMyQuestions();
  });

  // modal
  els.btnModalClose.addEventListener("click", closeModal);
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) closeModal();
  });
  els.btnCopyLink.addEventListener("click", copyArticleLink);
  els.btnYes.addEventListener("click", () => clickFeedback("yes"));
  els.btnNo.addEventListener("click", () => clickFeedback("no"));

  // auth state
  const principal = await tryLoadUser();
  setSignedInUI(principal);

  render();
  openFromHash();
}

init().catch(err => {
  console.error(err);
  els.results.innerHTML = `<div class="empty"><div class="empty__title">初期化に失敗しました</div><div class="empty__body">${escapeHtml(err.message || String(err))}</div></div>`;
});
