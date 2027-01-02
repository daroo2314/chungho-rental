"use strict";
document.documentElement.classList.remove("no-js");

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const won = n => n.toLocaleString("ko-KR");
const params = new URLSearchParams(location.search);

const LABEL = {
  situation: { new: "신규 설치", switch: "교체", store: "매장·사무실", org: "학교·기관" },
  func: { pure: "정수", hotcold: "냉온정수", ice: "얼음", any: "기능은 상담 후 결정" }
};
const AREAS = [
  "서울", "경기", "인천", "강원", "충북", "충남", "대전", "세종", "전북", "전남", "광주",
  "경북", "경남", "대구", "부산", "울산", "제주"
];
const HERO = {
  switch: "정수기 약정 끝나셨나요?\n교체 비용부터 비교해 보세요",
  b2b: "학교·관공서 정수기,\n비교견적서 보내드립니다",
  flyer: "RO와 직수,\n우리 집에는 뭐가 맞을까요?",
  local: "정수기 렌탈,\n전문 담당자와 바로 상담하세요"
};

let site = { draft: true, formEndpoint: null };
let data = null;
let filter = "all";
let use = null;
let expanded = false;
const pick = { situation: "", func: "" };

/* 측정: 외부로 보내지 않고 쌓아 두기만 한다. GA4 연결은 공개 단계에서 한다. */
window.dataLayer = window.dataLayer || [];
const track = (event, extra = {}) => window.dataLayer.push({ event, ...extra });

/* 화면 요소 만들기: 데이터는 항상 글자로만 넣는다. */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(2).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const mark = t => h("mark", {}, `[${t}]`);
const example = ok => (ok ? null : [" ", mark("예시")]);
const orCheck = v => v || mark("확인 필요");

function today() {
  const forced = site.draft && params.get("qa_today");
  return forced || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
}
const isLive = until => Boolean(until) && today() <= until;

/* 구간이 1개월부터 끝까지 이어지고 합계가 총액과 같은지 확인한다. */
function priceOk(p) {
  let next = 1, sum = 0;
  for (const s of p.segments) {
    if (s.from !== next || s.to < s.from) return false;
    sum += s.price * (s.to - s.from + 1);
    next = s.to + 1;
  }
  return next - 1 === p.contractMonths && sum === p.totalCost;
}

function heroTitle() {
  const src = params.get("utm_source") || "";
  const camp = params.get("utm_campaign") || "";
  const key = camp.includes("switch") ? "switch" : src === "b2b" ? "b2b" : src === "flyer" ? "flyer"
    : ["daangn", "naver"].includes(src) ? "local" : "";
  if (key) $("#hero-title").textContent = HERO[key];
}

/* 제품 사진. 불러오지 못하면 도형으로 바꾼다. */
function photo(p) {
  if (!p.image) return h("div", { class: "shot" }, drawing(p));
  const img = h("img", { src: p.image.src, width: p.image.w, height: p.image.h, alt: `${p.name} 제품 사진`, loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => img.replaceWith(drawing(p)), { once: true });
  return h("div", { class: "shot" }, img);
}
function drawing(p) {
  const tall = p.use === "large";
  const w = Math.round(p.widthMm / (tall ? 12 : 5.6));
  const height = tall ? 76 : 60;
  const x = (76 - w) / 2;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", 76); svg.setAttribute("height", 80); svg.setAttribute("aria-hidden", "true");
  const add = (n, a) => { const e = document.createElementNS(ns, n); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); };
  add("rect", { x, y: 79 - height, width: w, height, rx: 4, fill: "#f3f7f8", stroke: "#7c9099" });
  add("path", { d: `M${x + 4} ${79 - height + 18}H${x + w - 4}M38 ${79 - height + 18}v7`, stroke: "#7c9099", fill: "none" });
  return h("div", { class: "pic" }, svg, `폭 ${p.widthMm / 10}cm`);
}

function priceBlock(p) {
  if (!isLive(data.priceValidUntil) || !priceOk(p)) {
    return h("div", { class: "total" }, h("p", { class: "mid" }, "현재 요금은 상담으로 안내해 드립니다"),
      h("p", {}, "가격 기준일이 지나 새 요금을 확인하고 있습니다."));
  }
  const flat = p.segments.length === 1;
  const firstPaid = p.segments.findIndex(s => s.price > 0);
  const rows = p.segments.map((s, i) => {
    const last = i === p.segments.length - 1 && !flat;
    const range = flat ? `계약 ${p.contractMonths}개월 동안` : `${s.from}~${s.to}개월`;
    const price = s.price === 0 ? h("span", { class: "mid" }, "렌탈료 면제")
      : i === firstPaid ? h("span", { class: "big" }, h("small", {}, "월 "), won(s.price), h("small", {}, "원"))
      : h("span", { class: last ? "after" : "mid" }, `월 ${won(s.price)}원`);
    return h("div", { class: "price-row" },
      h("span", { class: "price-label" }, i === 0 ? ["② 할인 요금", example(p.confirmed)].flat() : last ? "할인 종료 후" : "", h("small", {}, range)), price);
  });
  const bar = flat ? null : [
    h("div", { class: "track", role: "img", "aria-label": p.segments.map(s => `${s.from}~${s.to}개월 ${s.price ? `월 ${won(s.price)}원` : "면제"}`).join(", ") },
      p.segments.map((s, i) => h("i", { style: `flex:${s.to - s.from + 1}`, class: s.price === 0 ? "free" : i === p.segments.length - 1 ? "up" : null }))),
    h("div", { class: "track-ends", "aria-hidden": "true" }, h("span", {}, "1개월"), h("span", {}, `${p.contractMonths}개월`))
  ];
  const c = data.cardPromotion;
  const card = isLive(c.validUntil)
    ? h("div", { class: "cardoff" },
        h("div", { class: "price-row" }, h("span", { class: "price-label" }, "③ 제휴카드"), h("span", { class: "mid" }, `월 최대 ${won(c.maxDiscount)}원 할인`)),
        h("p", { class: "model" }, `전월 실적 ${won(c.minSpend / 10000)}만원 이상, ${c.validUntil}까지. ${c.note}`, example(c.confirmed)))
    : h("div", { class: "cardoff" }, h("p", {}, "③ 제휴카드 할인은 현재 조건을 확인해 안내해 드립니다."));
  return h("div", {},
    h("div", { class: "price-row" }, h("span", { class: "price-label" }, "① 기본 요금", example(p.confirmed || data.basicInfoConfirmed)), h("span", {}, `월 ${won(p.basePrice)}원`)),
    rows, bar, card,
    h("div", { class: "total" },
      h("div", { class: "price-row" }, h("span", { class: "price-label" }, `${p.contractMonths}개월 총 렌탈비용`), h("span", { class: "mid" }, `${won(p.totalCost)}원`)),
      h("p", {}, "등록비 할인 적용, 카드 할인 제외", example(p.confirmed)),
      h("p", {}, "소비자판매가격 ", p.retailPrice ? `${won(p.retailPrice)}원` : mark("확인 필요"))));
}

function card(p) {
  return h("article", { class: "card", "data-id": p.id, "data-method": p.method },
    photo(p),
    h("div", { class: "card-head" },
      h("div", {}, h("span", { class: `tag ${p.method}` }, p.method === "ro" ? "RO" : "직수"),
        h("h3", {}, p.name), h("p", { class: "model" }, p.model), h("p", { class: "model" }, `${p.functions.join("·")} / 폭 ${p.widthMm / 10}cm`))),
    h("div", { class: "highs" }, p.highlights.map(t => h("span", {}, t)), p.confirmed || data.basicInfoConfirmed ? null : mark("예시")),
    priceBlock(p),
    h("p", { class: "duty" }, h("strong", {}, `의무사용 ${p.mandatoryMonths}개월`), ` · ${p.careType}`),
    h("details", {}, h("summary", {}, "설치비·해지·소유권 조건"),
      h("dl", { class: "facts" },
        h("dt", {}, "등록비"), h("dd", {}, p.registrationFee, example(p.confirmed)),
        h("dt", {}, "설치비"), h("dd", {}, orCheck(p.installFee)),
        h("dt", {}, "소유권"), h("dd", {}, orCheck(p.ownership)),
        h("dt", {}, "중도해지"), h("dd", {}, orCheck(p.cancellation)),
        h("dt", {}, "고장·분실"), h("dd", {}, orCheck(p.liability)))),
    h("button", { type: "button", class: "btn primary", onclick: () => chooseProduct(p) }, "이 제품 상담하기"),
    h("p", { class: "stamp" }, `${data.asOf} 기준`));
}

const visible = () => data.products.filter(p => (site.draft || p.confirmed)
  && (!use || p.use === use)
  && (filter === "all" || p.method === filter || p.group === filter || p.use === filter));

function render() {
  const items = visible();
  const shown = expanded ? items : items.slice(0, 4);
  const cards = shown.map(card);
  cards.forEach((c, i) => c.style.setProperty("--i", i % 4));
  $("#product-list").replaceChildren(...cards);
  reveal(cards);
  $("#product-count").textContent = items.length ? `${items.length}개 제품` : "맞는 제품을 상담으로 안내해 드립니다.";
  $("#more").hidden = items.length <= shown.length;
  $$(".chip").forEach(c => c.setAttribute("aria-pressed", String(c.dataset.filter === filter)));
}
/* 화면에 들어오면 한 번만 나타난다. 지원하지 않으면 바로 보여준다. */
const seen = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
}), { rootMargin: "0px 0px -8% 0px" }) : null;
function reveal(els) {
  els.forEach(e => { e.classList.add("rise"); if (seen) seen.observe(e); else e.classList.add("in"); });
}
/* 물 흐름과 제품 움직임은 화면에 보일 때만 돌린다. */
function playInView(els) {
  if (!seen) return;
  const io = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle("play", e.isIntersecting)));
  els.forEach(e => io.observe(e));
}
function setFilter(f, u = null) { filter = f; use = u; expanded = false; if (data) render(); }

function goTo(id) {
  const t = $(id);
  t.scrollIntoView();
  const head = t.querySelector("h2");
  if (head && head.tabIndex === -1) head.focus({ preventScroll: true });
}

/* 폼 자동 채움 */
function showPicked() {
  const f = $("#form");
  const sel = f.product.selectedOptions[0];
  const parts = [LABEL.situation[f.situation.value], LABEL.func[pick.func], f.product.value && f.product.value !== "recommend" ? sel.textContent : ""].filter(Boolean);
  $("#picked").hidden = !parts.length;
  $("#picked").textContent = parts.length ? `선택하신 내용: ${parts.join(" / ")}` : "";
}
function setSituation(v) {
  pick.situation = v;
  $$('#form [name="situation"]').forEach(r => { r.checked = r.value === v; });
  showPicked();
}
function chooseProduct(p) {
  $("#f-product").value = p.id;
  setError("product", "");
  showPicked();
  track("product_select", { product: p.id });
  goTo("#consult");
}

/* 두 가지 질문 */
function quizStep(n) {
  $("#q1").hidden = n !== 1;
  $("#q2").hidden = n !== 2;
  $("#quiz-done").hidden = n !== 3;
  $("#quiz-skip").hidden = n === 3;
  $("#quiz-step").textContent = n === 3 ? "선택 완료" : `${n}/2`;
}
function answer(btn) {
  const { q, v } = btn.dataset;
  $$(`.opt[data-q="${q}"]`).forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
  if (q === "situation") {
    setSituation(v);
    quizStep(2);
    $("#q2-t").focus({ preventScroll: true });
    return;
  }
  pick.func = v;
  $("#form").func.value = v;
  const large = ["store", "org"].includes(pick.situation);
  setFilter(large || v === "any" ? "all" : v, large ? "large" : "home");
  if (!$("#f-product").value) $("#f-product").value = "recommend";
  showPicked();
  $("#quiz-summary").textContent = `선택하신 조건: ${LABEL.situation[pick.situation]} / ${LABEL.func[v]}. 맞는 제품과 요금을 아래에서 확인하실 수 있습니다.`;
  quizStep(3);
  $("#quiz-summary").focus({ preventScroll: true });
  track("quiz_complete", { situation: pick.situation, func: v });
}

/* 상담 폼 */
function setError(name, msg) {
  const input = $(`#f-${name}`);
  $(`#e-${name}`).textContent = msg;
  if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
}
const RULES = {
  name: f => (f.name.value.trim().length >= 2 ? "" : "이름을 두 글자 이상 적어주세요."),
  phone: f => (/^01[016789]\d{7,8}$/.test(f.phone.value.replace(/\D/g, "")) ? "" : "휴대폰 번호를 확인해 주세요."),
  product: f => (f.product.value ? "" : "관심 제품을 골라주세요."),
  area: f => (f.area.value ? "" : "설치 지역을 골라주세요."),
  agree: f => (f.agree.checked ? "" : "개인정보 수집·이용에 동의해 주세요.")
};
function showResult(bad, ...lines) {
  const r = $("#result");
  r.hidden = false;
  r.classList.toggle("bad", bad);
  r.replaceChildren(...lines.map(l => h("p", {}, l)));
  r.focus({ preventScroll: true });
  r.scrollIntoView({ block: "center" });
}
async function send(form) {
  const qa = site.draft && params.get("qa_form");
  if (qa) { await new Promise(r => setTimeout(r, 600)); if (qa === "fail") throw new Error("qa"); return "ok"; }
  if (site.draft || !site.formEndpoint) return "draft";
  const body = Object.fromEntries(new FormData(form));
  delete body.website;
  const res = await fetch(site.formEndpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(String(res.status));
  return "ok";
}
let sending = false;
async function submit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  if (sending) return;
  let first = null;
  for (const [name, rule] of Object.entries(RULES)) {
    const msg = rule(form);
    setError(name, msg);
    if (msg && !first) first = $(`#f-${name}`);
  }
  if (first) { first.focus(); return; }
  if (form.website.value) return;
  sending = true;
  const btn = $("#submit");
  btn.disabled = true;
  btn.textContent = "신청하는 중입니다";
  try {
    const out = await send(form);
    if (out === "draft") {
      showResult(false, "검토용 미리보기라 실제로 전송하지 않았습니다.", "입력 확인은 모두 통과했습니다.");
    } else {
      track("form_submit", { product: form.product.value, situation: form.situation.value });
      showResult(false, "신청이 접수되었습니다.", "담당자가 010-9852-0634 번호로 연락드리겠습니다.");
    }
  } catch {
    showResult(true, "접수되지 않았습니다. 적으신 내용은 그대로 남아 있습니다.",
      h("a", { href: "tel:01098520634" }, "010-9852-0634로 전화해 주세요."));
  } finally {
    sending = false;
    btn.disabled = false;
    btn.textContent = "무료 견적 신청하기";
  }
}

function bind() {
  $$(".opt").forEach(b => { b.setAttribute("aria-pressed", "false"); b.addEventListener("click", () => answer(b)); });
  $("#quiz-back").addEventListener("click", () => { quizStep(1); $("#q1-t").focus({ preventScroll: true }); });
  $("#quiz-reset").addEventListener("click", () => {
    $$(".opt").forEach(b => b.setAttribute("aria-pressed", "false"));
    pick.func = ""; $("#form").func.value = "";
    setSituation(""); setFilter("all"); quizStep(1); $("#q1-t").focus({ preventScroll: true });
  });
  $$(".chip").forEach(c => c.addEventListener("click", () => setFilter(c.dataset.filter)));
  $$("[data-filter-go]").forEach(b => b.addEventListener("click", () => { setFilter(b.dataset.filterGo); goTo("#products"); }));
  $("#more").addEventListener("click", () => { expanded = true; render(); });
  $$("[data-situation]").forEach(a => a.addEventListener("click", () => setSituation(a.dataset.situation)));
  $$("[data-track]").forEach(a => a.addEventListener("click", () => track(a.dataset.track)));

  const form = $("#form");
  form.addEventListener("submit", submit);
  form.addEventListener("change", e => { if (RULES[e.target.name]) setError(e.target.name, RULES[e.target.name](form)); showPicked(); });
  form.phone.addEventListener("input", () => {
    const d = form.phone.value.replace(/\D/g, "").slice(0, 11);
    form.phone.value = d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
  });
  const typing = e => e.target.matches('input[type="text"], input[type="tel"]');
  form.addEventListener("focusin", e => { if (typing(e)) document.body.classList.add("typing"); });
  form.addEventListener("focusout", e => { if (typing(e)) document.body.classList.remove("typing"); });
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) form[k].value = (params.get(k) || "").slice(0, 80);
  AREAS.forEach(a => $("#f-area").append(h("option", { value: a }, a)));
}

async function load(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(url);
  return r.json();
}
async function start() {
  heroTitle();
  bind();
  reveal($$(".sec > h2, .method, .event, .org-top, .steps"));
  playInView($$(".flow-art, .stage"));
  try {
    [site, data] = await Promise.all([load("data/site.json"), load("data/products.json")]);
  } catch {
    $("#product-list").replaceChildren(h("p", {}, "제품 정보를 불러오지 못했습니다. 010-9852-0634로 문의해 주세요."));
    return;
  }
  if (!site.draft) $$("[data-draft]").forEach(e => e.remove());
  data.products.filter(p => site.draft || p.confirmed).forEach(p => $("#f-product").append(h("option", { value: p.id }, `${p.name} (${p.method === "ro" ? "RO" : "직수"})`)));
  if (isLive(data.priceValidUntil)) {
    $("#products-title").textContent = "할인 끝난 뒤 요금까지 비교하세요";
    $("#products-sub").textContent = "월 요금과 총 렌탈비용을 제품마다 적어 두었습니다.";
  }
  const c = data.cardPromotion;
  if (isLive(c.validUntil)) {
    const max = `월 최대 ${won(c.maxDiscount)}원 할인`;
    const spend = `전월 실적 ${won(c.minSpend / 10000)}만원 이상`;
    const ex = () => example(c.confirmed) || [];
    $('[data-cardpromo="badge"]').replaceChildren(h("span", {}, `제휴카드, ${spend}`), h("strong", {}, max, ...ex()));
    $('[data-cardpromo="strip"]').replaceChildren(max, ...ex());
    $('[data-cardpromo="title"]').replaceChildren(`카드 할인 월 최대 ${won(c.maxDiscount)}원`, ...ex());
    $("#card-benefit").textContent = `${spend}일 때 적용되고, ${c.validUntil.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1년 $2월 $3일")}에 끝납니다. 카드마다 조건이 다르니 의무사용기간과 함께 확인하세요.`;
  }
  $("#as-of").textContent = `· 가격 기준일 ${data.asOf}`;
  render();
}
start();
