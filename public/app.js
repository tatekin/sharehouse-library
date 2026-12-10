const $ = (sel) => document.querySelector(sel);
const nicknameInput = $("#nickname");
const listEl = $("#books");
const messageEl = $("#message");

// ニックネームはこの端末に覚えておく
nicknameInput.value = localStorage.getItem("nickname") ?? "";
nicknameInput.addEventListener("change", () => {
  localStorage.setItem("nickname", nicknameInput.value.trim());
});

function showMessage(text, kind = "error") {
  messageEl.textContent = text;
  messageEl.className = `message ${kind === "info" ? "info" : ""}`;
  messageEl.hidden = false;
  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => (messageEl.hidden = true), 4000);
}

// 本番（sharehouse-library.〜.workers.dev）以外の workers.dev、つまりPRのプレビューでは注意を出す
const { hostname } = location;
if (hostname.endsWith(".workers.dev") && !hostname.startsWith("sharehouse-library.")) {
  $("#preview-banner").hidden = false;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "エラーが発生しました");
  return data;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const child of children) if (child != null) node.append(child);
  return node;
}

function formatDate(sqlDate) {
  if (!sqlDate) return "";
  const d = new Date(sqlDate.replace(" ", "T") + "Z");
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function renderBook(book) {
  const cover = book.coverUrl
    ? el("img", { src: book.coverUrl, alt: "", loading: "lazy" })
    : el("div", { class: "noimg", "aria-hidden": "true" }, "📖");

  const status = book.loan
    ? el("span", { class: "badge busy" }, `貸出中：${book.loan.borrower}（${formatDate(book.loan.borrowedAt)}〜）`)
    : el("span", { class: "badge ok" }, "貸出できます");

  const info = el(
    "div",
    {},
    status,
    el("div", { class: "title" }, book.title),
    el("div", { class: "meta" }, [book.author, `持ち主：${book.owner}`].filter(Boolean).join(" ・ "))
  );

  const button = book.loan
    ? el("button", { onclick: () => act(book, "return") }, "返す")
    : el("button", { class: "primary", onclick: () => act(book, "borrow") }, "借りる");
  const edit = el(
    "button",
    { class: "link", "aria-label": `「${book.title}」を編集`, onclick: () => openEditor(book) },
    "編集"
  );

  return el("li", { class: "book" }, cover, info, el("div", { class: "actions" }, button, edit));
}

async function load() {
  try {
    const books = await api("/api/books");
    listEl.replaceChildren(...books.map(renderBook));
    $("#empty").hidden = books.length > 0;
    const available = books.filter((b) => !b.loan).length;
    $("#summary").textContent = books.length ? `${books.length}冊中 ${available}冊 貸出可` : "";
  } catch (e) {
    showMessage(e.message);
  }
}

async function act(book, action) {
  const nickname = nicknameInput.value.trim();
  if (action === "borrow" && !nickname) {
    showMessage("右上にニックネームを入力してください");
    nicknameInput.focus();
    return;
  }
  // 押し間違いで他の人の貸出を終わらせないよう確認する
  if (action === "return" && !confirm(`「${book.title}」を返却済みにしますか？\n（借りている人：${book.loan.borrower}）`)) {
    return;
  }
  try {
    await api(`/api/books/${book.id}/${action}`, {
      method: "POST",
      body: JSON.stringify({ nickname }),
    });
    showMessage(action === "borrow" ? "借りました" : "返しました", "info");
  } catch (e) {
    showMessage(e.message);
  }
  load();
}

// 本の編集・削除
const editDialog = $("#edit-dialog");
const editForm = $("#edit-form");
let editing = null;

function openEditor(book) {
  editing = book;
  editForm.title.value = book.title;
  editForm.author.value = book.author ?? "";
  editForm.owner.value = book.owner;
  editDialog.showModal();
}

$("#edit-cancel").addEventListener("click", () => editDialog.close());

// モーダルの外側（背景）をクリックしたら閉じる。中身はformが覆っているので、dialog自体に当たるのは背景だけ
editDialog.addEventListener("click", (event) => {
  if (event.target === editDialog) editDialog.close();
});

editForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(editForm));
  try {
    await api(`/api/books/${editing.id}`, { method: "PATCH", body: JSON.stringify(data) });
    editDialog.close();
    showMessage("保存しました", "info");
  } catch (e) {
    showMessage(e.message);
  }
  load();
});

$("#delete-book").addEventListener("click", async () => {
  if (!confirm(`「${editing.title}」を一覧から削除しますか？`)) return;
  try {
    await api(`/api/books/${editing.id}`, { method: "DELETE" });
    editDialog.close();
    showMessage("削除しました", "info");
  } catch (e) {
    editDialog.close();
    showMessage(e.message);
  }
  load();
});

const form = $("#add-form");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  try {
    await api("/api/books", { method: "POST", body: JSON.stringify(data) });
    form.reset();
    form.owner.value = nicknameInput.value.trim();
    showMessage("登録しました", "info");
    load();
  } catch (e) {
    showMessage(e.message);
  }
});

$("#add-panel").addEventListener("toggle", () => {
  if (!form.owner.value) form.owner.value = nicknameInput.value.trim();
});

load();
