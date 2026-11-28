// portal/src/store.ts
var hasProposal = (j) => j.proposal.version > 0;
var canSeeDesign = (j) => !j.cancelled && (!!j.signature || !!j.designShared);
var isDraft = (j) => !j.signature && !!j.designShared;
var emptyShop = { company: [], about: "", terms: "", docs: [] };
async function getShop(env) {
  return { ...emptyShop, ...await env.PORTAL.get("shop", "json") };
}
var putShop = (env, s) => env.PORTAL.put("shop", JSON.stringify(s));
var getJob = async (env, jobId) => await env.PORTAL.get(`job:${jobId}`, "json");
var putJob = (env, j) => env.PORTAL.put(`job:${j.jobId}`, JSON.stringify(j));
async function jobByToken(env, token) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const id = await env.PORTAL.get(`tok:${token}`, "json");
  return id ? getJob(env, id) : null;
}
function randomToken(bytes = 18) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256(text2) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text2));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function b64ToBytes(b64) {
  const bin = atob(b64.replace(/^data:[^,]+,/, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
var approvedChanges = (j) => (j.changeOrders ?? []).filter((c) => c.signature && !c.voided).reduce((t, c) => t + c.amount, 0);
var adjustedTotal = (j) => signedTotals(j).total + approvedChanges(j);
function signedTotals(j) {
  const s = j.signature;
  return s?.total != null ? { total: s.total, deposit: s.deposit ?? j.proposal.deposit } : { total: j.proposal.total, deposit: j.proposal.deposit };
}

// portal/src/showroom.ts
var sr = (j) => j;
var invLabel = (k) => k === "deposit" ? "the deposit" : k === "final" ? "the final payment" : "a change order";
var esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
var money = (v) => `$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
var dateText = (ymd2) => (/* @__PURE__ */ new Date(`${ymd2}T12:00:00Z`)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
function approveDrawings(j, a) {
  const s = sr(j);
  if (!j.drawings) return { ok: false, why: "There\u2019s no drawing set to approve yet." };
  if (a.version !== j.drawings.version) return { ok: false, why: "A newer drawing set has been published since this page was opened: look over the latest version." };
  if (!a.name.trim()) return { ok: false, why: "Type your name to approve." };
  if ((s.approvals ?? []).some((x) => x.kind === "drawings" && x.version === a.version)) return { ok: true };
  s.approvals = [...s.approvals ?? [], { kind: "drawings", version: a.version, ...s.drawingsDesign ? { design: s.drawingsDesign } : {}, name: a.name.trim().slice(0, 80), at: a.at ?? Date.now(), ip: a.ip, ua: a.ua.slice(0, 200) }];
  return { ok: true };
}
function selectionRev(x) {
  const t = JSON.stringify([x.title, x.options.map((o) => [o.id, o.label, o.priceDelta, o.note ?? ""])]);
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
var signedJob = (j) => !!j.signature && !j.cancelled;
function choose(j, a) {
  const s = sr(j);
  const sel = (s.selections ?? []).find((x) => x.id === a.selectionId);
  const opt = sel?.options.find((o) => o.id === a.optionId);
  if (!sel || !opt) return { ok: false, why: "That choice isn\u2019t on this project." };
  if (j.cancelled) return { ok: false, why: "This project was cancelled." };
  if (a.rev !== sel.rev) return { ok: false, why: `The options for \u201C${sel.title}\u201D changed since this page was opened. Look them over again and choose.` };
  if (sel.chosen && sel.chosen.optionId === a.optionId) return { ok: true, awaitingChangeOrder: sel.chosen.state === "awaiting-change-order" };
  const at = a.at ?? Date.now();
  const snap = { optionId: opt.id, label: opt.label, priceDelta: opt.priceDelta, rev: sel.rev, by: a.name.trim().slice(0, 80) || "Client", at, ip: a.ip };
  let state;
  if (!signedJob(j)) state = "pending-proposal";
  else if (sel.settled) state = sel.settled.optionId === opt.id ? sel.settled.state : "awaiting-change-order";
  else state = opt.priceDelta === 0 ? "confirmed" : "awaiting-change-order";
  if (sel.chosen) sel.history = [...sel.history ?? [], { ...sel.chosen, supersededAt: at, why: "chose again" }];
  sel.chosen = state === "awaiting-change-order" || !sel.settled || sel.settled.optionId !== opt.id ? { ...snap, state } : { ...sel.settled };
  if (state === "confirmed") sel.settled = sel.chosen;
  return { ok: true, awaitingChangeOrder: state === "awaiting-change-order" };
}
var choiceDelta = (x) => x.chosen ? x.chosen.priceDelta - (x.settled?.priceDelta ?? 0) : 0;
function putSelections(j, incoming, at = Date.now()) {
  const s = sr(j);
  const old = new Map((s.selections ?? []).map((x) => [x.id, x]));
  s.selections = incoming.map((x) => {
    const prev = old.get(x.id);
    const sel = { ...x, rev: selectionRev(x), ...prev?.settled ? { settled: prev.settled } : {}, ...prev?.history?.length ? { history: prev.history } : {} };
    const c = prev?.chosen;
    if (c) {
      const o = x.options.find((o2) => o2.id === c.optionId);
      if (o && o.label === c.label && o.priceDelta === c.priceDelta) sel.chosen = c;
      else {
        sel.history = [...sel.history ?? [], { ...c, supersededAt: at, why: o ? "the shop changed this option" : "the shop took this option off" }];
        if (sel.settled) sel.chosen = sel.settled;
      }
    }
    return sel;
  });
  const kept = new Set(incoming.map((x) => x.id));
  const retired = Array.from(old.values()).filter((x) => !kept.has(x.id) && (x.chosen || x.settled || x.history?.length));
  if (retired.length) s.retiredSelections = [...(s.retiredSelections ?? []).filter((r) => !retired.some((x) => x.id === r.id)), ...retired];
}
function choicesNotInProposal(j) {
  const s = sr(j), inc = s.proposalChoices;
  return (s.selections ?? []).filter((x) => {
    const c = x.chosen;
    if (!c || c.state !== "pending-proposal") return false;
    if (inc?.[x.id] === c.optionId) return false;
    return !(c.priceDelta === 0 && inc?.[x.id] === void 0);
  });
}
function settleAtSigning(j, version, at = Date.now()) {
  const s = sr(j), inc = s.proposalChoices ?? {};
  for (const x of s.selections ?? []) {
    const c = x.chosen;
    if (c && c.state === "pending-proposal") {
      x.chosen = { ...c, state: "in-agreement", proposalVersion: version };
      x.settled = x.chosen;
      continue;
    }
    const optId = inc[x.id], o = optId ? x.options.find((o2) => o2.id === optId) : void 0;
    if (o && !c) {
      x.settled = { optionId: o.id, label: o.label, priceDelta: o.priceDelta, rev: x.rev, by: "The proposal", at, ip: "", state: "in-agreement", proposalVersion: version };
      x.chosen = x.settled;
    }
  }
}
function linkChangeOrder(j, coId, coNumber, refs) {
  const s = sr(j);
  for (const r of refs) {
    const x = (s.selections ?? []).find((y) => y.id === r.id);
    if (!x) return `There\u2019s no selection \u201C${r.id}\u201D on this job.`;
    if (x.chosen?.optionId !== r.optionId) return `The client\u2019s choice for \u201C${x.title}\u201D is now ${x.chosen ? `\u201C${x.chosen.label}\u201D` : "not made"}: make the change order for that.`;
    if (x.chosen.state !== "awaiting-change-order") return `The choice for \u201C${x.title}\u201D doesn\u2019t need a change order.`;
  }
  for (const r of refs) {
    const x = s.selections.find((y) => y.id === r.id);
    x.chosen = { ...x.chosen, changeOrderId: coId, changeOrderNumber: coNumber, baseDelta: x.settled?.priceDelta ?? 0 };
  }
  s.coChoices = { ...s.coChoices ?? {}, [coId]: refs };
  return null;
}
function changeOrderOutdated(j, coId) {
  const s = sr(j);
  return (s.coChoices?.[coId] ?? []).map((r) => (s.selections ?? []).find((x) => x.id === r.id && !(x.chosen?.optionId === r.optionId && x.chosen.changeOrderId === coId)) ?? null).find((x) => x) ?? void 0;
}
function settleChangeOrder(j, coId, at = Date.now()) {
  const s = sr(j);
  for (const r of s.coChoices?.[coId] ?? []) {
    const x = (s.selections ?? []).find((y) => y.id === r.id);
    if (!x?.chosen || x.chosen.changeOrderId !== coId) continue;
    if (x.settled) x.history = [...x.history ?? [], { ...x.settled, supersededAt: at, why: `replaced by change order ${x.chosen.changeOrderNumber ?? ""}`.trim() }];
    x.chosen = { ...x.chosen, state: "in-change-order" };
    x.settled = x.chosen;
  }
}
function reconcile(j) {
  const s = sr(j);
  const cos = j.changeOrders ?? [];
  const coState2 = (c) => c.signature ? "approved" : c.declined ? "declined" : c.voided ? "taken back" : "waiting for the client";
  const selections = (s.selections ?? []).map((x) => {
    const co = x.chosen?.changeOrderId ? cos.find((c) => c.id === x.chosen.changeOrderId) : void 0;
    let problem;
    if (x.chosen?.state === "awaiting-change-order") problem = !co ? "waiting for a change order: none sent yet" : co.declined ? `change order ${co.number} was declined` : co.voided ? `change order ${co.number} was taken back` : void 0;
    return { id: x.id, title: x.title, ...x.chosen ? { chosen: x.chosen } : {}, ...x.settled ? { inForce: x.settled } : {}, delta: x.chosen?.state === "awaiting-change-order" ? choiceDelta(x) : 0, ...co ? { changeOrder: { number: co.number, state: coState2(co) } } : {}, ...problem ? { problem } : {} };
  });
  const changeOrders = cos.filter((c) => s.coChoices?.[c.id]?.length && !c.voided).map((c) => {
    const refs = s.coChoices[c.id];
    const expected = refs.reduce((t, r) => {
      const x = (s.selections ?? []).find((y) => y.id === r.id);
      const ch = x ? [x.chosen, x.settled, ...x.history ?? []].find((h) => h?.changeOrderId === c.id) : void 0;
      return t + (ch ? ch.priceDelta - (ch.baseDelta ?? 0) : 0);
    }, 0);
    const problem = Math.abs(expected - c.amount) > 0.5 ? `its amount (${money(c.amount)}${c.amount < 0 ? " credit" : ""}) isn\u2019t the price change of the choices it settles (${expected < 0 ? "\u2212" : ""}${money(expected)})` : void 0;
    return { number: c.number, amount: c.amount, choices: refs.length, ...problem ? { problem } : {} };
  });
  return { selections, changeOrders };
}
function outstanding(j, today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)) {
  const s = sr(j);
  const out = [];
  if (j.proposal?.version && !j.signature && !j.cancelled) out.push({ text: "Review and sign the proposal", href: "#signing" });
  for (const inv of (j.invoices ?? []).filter((i) => i.balance > 5e-3)) out.push({ text: `Pay ${invLabel(inv.kind)}: ${money(inv.balance)}`, href: inv.link || "#signing" });
  if (j.drawings && j.signature && !(s.approvals ?? []).some((a) => a.kind === "drawings" && a.version === j.drawings.version)) out.push({ text: `Approve the drawings (version ${j.drawings.version})`, href: "drawings#approve" });
  for (const c of (j.changeOrders ?? []).filter((c2) => !c2.signature && !c2.declined && !c2.voided)) out.push({ text: `Review change order ${c.number ?? ""}: ${c.title}`.replace("  ", " "), href: `change/${c.id}` });
  const notIn = choicesNotInProposal(j);
  if (notIn.length && !j.signature) out.push({ text: `Wait for the updated proposal with your ${notIn.length === 1 ? `choice for ${notIn[0].title}` : `${notIn.length} choices`}`, href: "#choices" });
  for (const x of (s.selections ?? []).filter((x2) => x2.required && !x2.chosen && !x2.settled)) out.push({ text: `Choose: ${x.title}`, href: `#sel-${x.id}`, ...x.deadline ? { due: x.deadline, late: x.deadline < today } : {} });
  return out.sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
}
function timeline(j) {
  const s = sr(j);
  const ymd2 = (t) => new Date(t).toISOString().slice(0, 10);
  const ev = [];
  if (j.proposal?.publishedAt) ev.push({ at: ymd2(j.proposal.publishedAt), text: `Proposal ${j.proposal.version > 1 ? `version ${j.proposal.version} ` : ""}sent`, done: true });
  if (j.signature) ev.push({ at: ymd2(j.signature.at), text: `Agreement signed by ${j.signature.name}`, done: true });
  for (const i of j.invoices ?? []) {
    if (i.createdAt) ev.push({ at: ymd2(i.createdAt), text: `Invoice for ${invLabel(i.kind)}`, done: true });
    for (const p of i.payments ?? []) ev.push({ at: ymd2(p.at), text: `Payment received for ${invLabel(i.kind)}`, done: true });
  }
  if (j.drawings) ev.push({ at: ymd2(j.drawings.publishedAt), text: `Drawings version ${j.drawings.version} shared`, done: true });
  for (const a of s.approvals ?? []) ev.push({ at: ymd2(a.at), text: `Drawings version ${a.version} approved by ${a.name}`, done: true });
  for (const c of j.changeOrders ?? []) if (c.signature) ev.push({ at: ymd2(c.signature.at), text: `Change order ${c.number ?? ""} approved`.replace("  ", " "), done: true });
  for (const x of s.selections ?? []) for (const c of [...x.history ?? [], ...x.chosen ? [x.chosen] : []].filter((c2, i, a) => c2.by !== "The proposal" && a.findIndex((d) => d.at === c2.at && d.optionId === c2.optionId) === i)) ev.push({ at: ymd2(c.at), text: `Chose ${c.label} for ${x.title}`, done: true });
  for (const m of s.info?.milestones ?? []) if (m.date || m.done) ev.push({ at: m.date ?? "", text: m.label, done: !!m.done });
  return ev.sort((a, b) => (a.at || "9").localeCompare(b.at || "9"));
}
function showroomHtml(j, base, today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), selWhy) {
  const s = sr(j);
  const base_ = base;
  const todo = outstanding(j, today);
  const parts = [];
  if (todo.length) parts.push(`<section class="card" id="todo"><h2>What\u2019s next for you</h2><ul class="todo">${todo.map((t) => `<li${t.late ? ' class="late"' : ""}><a href="${t.href.startsWith("#") || t.href.startsWith("http") ? t.href : `${base}/${t.href}`}">${esc(t.text)}</a>${t.due ? ` <span class="muted">by ${esc(dateText(t.due))}${t.late ? " (past due)" : ""}</span>` : ""}</li>`).join("")}</ul></section>`);
  const alts = s.info?.alternatives ?? [];
  if (alts.length > 1) parts.push(`<section class="card"><h2>The designs we priced</h2><div class="alts">${alts.map((a) => `<div class="alt${a.current ? " cur" : ""}"><h3>${esc(a.name)}${a.current ? ' <span class="muted">(this proposal)</span>' : ""}</h3><p class="big">${money(a.total)}</p><ul>${a.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></div>`).join("")}</div><p class="muted">Prefer another design? Say so below and we\u2019ll send you that proposal to sign.</p></section>`);
  const sels = s.selections ?? [];
  const notIn = new Set(choicesNotInProposal(j).map((x) => x.id));
  const signed = signedJob(j);
  const stateText = (x) => {
    const c = x.chosen;
    if (!c) return x.settled ? `In your agreement: ${esc(x.settled.label)}.` : "";
    const who = c.by === "The proposal" ? "" : `, by ${esc(c.by)}`;
    const head = `Chosen: ${esc(c.label)}${who}`;
    switch (c.state) {
      case "pending-proposal":
        return notIn.has(x.id) ? `${head}. It isn\u2019t in the proposal on this page yet: we\u2019ll send an updated proposal that includes it, and that\u2019s the one to sign.` : `${head}. It\u2019s included in the proposal on this page.`;
      case "in-agreement":
        return `${head}. It\u2019s part of your signed agreement.`;
      case "confirmed":
        return `${head}.`;
      case "in-change-order":
        return `${head}. Approved with change order ${c.changeOrderNumber ?? ""}.`.replace(" .", ".");
      case "awaiting-change-order":
        return `${head}. It changes your signed agreement${x.settled ? ` (now: ${esc(x.settled.label)})` : ""}, so it takes effect only once you approve the change order we send for it${c.changeOrderNumber ? ` (change order ${c.changeOrderNumber})` : ""}. Until then your agreement stands as signed.`;
    }
  };
  if (sels.length) parts.push(`<section class="card" id="choices"><h2>Choices to make</h2>${sels.map((x) => {
    const cur = x.chosen?.optionId;
    const base2 = x.settled?.priceDelta ?? 0;
    const priceText = (o) => {
      const d = o.priceDelta - (signed ? base2 : 0);
      return d ? ` <b>${d > 0 ? "adds" : "saves"} ${money(d)}</b>` : ' <span class="muted">no change in price</span>';
    };
    const flash = selWhy && selWhy.id === x.id ? `<p class="warn">${esc(selWhy.why)}</p>` : "";
    return `<form class="sel" id="sel-${esc(x.id)}" method="post" action="${base_}/select"><input type="hidden" name="selection" value="${esc(x.id)}"><input type="hidden" name="rev" value="${esc(x.rev)}"><h3>${esc(x.title)}${x.deadline ? ` <span class="muted">by ${esc(dateText(x.deadline))}</span>` : ""}</h3>${flash}
${x.options.map((o) => `<label class="chk"><input type="radio" name="option" value="${esc(o.id)}"${cur === o.id ? " checked" : ""} required> <span>${esc(o.label)}${priceText(o)}${o.note ? `<br><span class="muted">${esc(o.note)}</span>` : ""}</span></label>`).join("")}
${x.chosen || x.settled ? `<p class="${x.chosen?.state === "awaiting-change-order" || notIn.has(x.id) ? "warn" : "ok"}">${stateText(x)}</p>` : ""}
${signed ? '<p class="muted">On a signed agreement, changing a choice that\u2019s part of it, or one that changes the price, takes effect once you approve the change order we send for it.</p>' : ""}
<p class="row"><input type="text" name="name" placeholder="Your name" autocomplete="name" required> <button class="btn">${x.chosen ? "Change my choice" : "Save my choice"}</button></p></form>`;
  }).join("")}</section>`);
  const tl = timeline(j);
  if (tl.length) parts.push(`<section class="card"><h2>Timeline</h2><ol class="tl">${tl.map((e) => `<li class="${e.done ? "done" : "next"}"><span class="muted">${e.at ? esc(dateText(e.at)) : "to be scheduled"}</span> ${esc(e.text)}</li>`).join("")}</ol></section>`);
  if (j.signature && (s.info?.care || s.info?.warranty)) parts.push(`<section class="card"><h2>Care and warranty</h2>${s.info?.care ? `<details><summary>Caring for your cabinetry</summary>${paras(s.info.care)}</details>` : ""}${s.info?.warranty ? `<details><summary>Warranty</summary>${paras(s.info.warranty)}</details>` : ""}</section>`);
  return parts.join("\n");
}
var paras = (t) => t.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
function approveCard(j, base, flash = "") {
  const s = sr(j);
  if (!j.drawings || !j.signature || j.cancelled) return "";
  const done = (s.approvals ?? []).find((a) => a.kind === "drawings" && a.version === j.drawings.version);
  const d = s.drawingsDesign;
  const what = `drawing set version ${j.drawings.version}${d?.altName ? `, design \u201C${d.altName}\u201D` : ""}${d?.fingerprint ? ` (revision ${d.fingerprint.slice(0, 8)})` : ""}`;
  if (done) return `<section class="card" id="approve"><h2>Approved</h2><p>You approved ${esc(what)} on ${esc(new Date(done.at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }))} (${esc(done.name)}).</p></section>`;
  return `<section class="card" id="approve"><h2>Approve these drawings</h2>${flash ? `<p class="warn">${esc(flash)}</p>` : ""}<p>When everything looks right, approve the ${esc(what)}. Building starts from what you approve. Anything you\u2019d like changed, note it below instead.</p>
<form method="post" action="${base}/approve"><input type="hidden" name="version" value="${j.drawings.version}">
<label class="chk"><input type="checkbox" name="agree" required> <span>I\u2019ve reviewed these drawings and approve them as the design to build.</span></label>
<p class="row"><input type="text" name="name" placeholder="Your full name" autocomplete="name" required> <button class="btn">Approve version ${j.drawings.version}</button></p></form></section>`;
}
var showroomCss = `.todo{margin:0;padding-left:20px}.todo li{margin:4px 0}.todo li.late a{color:#9a3412}
.alts{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.alt{border:1px solid #e3ddd2;border-radius:10px;padding:10px 12px}.alt.cur{border-color:#2b4a3c;box-shadow:0 0 0 1px #2b4a3c inset}.alt h3{margin:0 0 4px;font-size:16px}.alt .big{font-size:22px;font-weight:700;margin:2px 0 6px}.alt ul{margin:0;padding-left:18px;font-size:14px}
.sel{border-top:1px solid #eee;padding-top:10px;margin-top:10px}.sel h3{font-size:16px;margin:0 0 6px}.sel input[type=text]{max-width:220px}
.tl{list-style:none;margin:0;padding:0}.tl li{padding:6px 0 6px 16px;border-left:2px solid #2b4a3c;margin-left:4px}.tl li.next{border-left-style:dashed;color:#555}`;

// portal/src/calendar.ts
var apptLabel = { measure: "Measure", design: "Design meeting", review: "Review & sign", install: "Install", delivery: "Delivery", other: "Appointment" };
async function listAppts(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.PORTAL.list({ prefix: "appt:", cursor });
    for (const k of page.keys) {
      const a = await env.PORTAL.get(k.name, "json");
      if (a) out.push(a);
    }
    cursor = page.list_complete ? void 0 : page.cursor;
  } while (cursor);
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
async function saveAppt(env, a) {
  const old = a.id ? await env.PORTAL.get(`appt:${a.id}`, "json") : null;
  if (Number.isNaN(Date.parse(a.start))) throw new Error("The appointment needs a date and time.");
  const appt = {
    id: old?.id ?? randomToken(9),
    jobId: a.jobId ?? old?.jobId,
    who: String(a.who ?? old?.who ?? "").slice(0, 120) || "Appointment",
    kind: a.kind ?? old?.kind ?? "other",
    start: new Date(a.start).toISOString(),
    minutes: Math.max(5, Math.min(24 * 60, Number(a.minutes ?? old?.minutes ?? 60))),
    location: a.location ?? old?.location,
    phone: a.phone ?? old?.phone,
    notes: a.notes ?? old?.notes,
    clientNote: a.clientNote ?? old?.clientNote,
    remind: (a.remind ?? old?.remind ?? [60]).filter((m) => Number.isFinite(m) && m >= 0).slice(0, 3),
    share: a.share ?? old?.share ?? false,
    folder: a.folder && typeof a.folder.id === "string" ? { id: a.folder.id.slice(0, 80), stage: String(a.folder.stage).slice(0, 20) } : old?.folder,
    cancelled: a.cancelled ?? old?.cancelled,
    updatedAt: Date.now()
  };
  await env.PORTAL.put(`appt:${appt.id}`, JSON.stringify(appt));
  return appt;
}
var deleteAppt = (env, id) => env.PORTAL.delete(`appt:${id}`);
var feedCode = async (key) => (await sha256(`cjc-portal-calendar:${key}`)).slice(0, 32);
var stamp = (t) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
var text = (s) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = "";
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
    }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}
function vevent(a, forClient, shop) {
  const end = new Date(Date.parse(a.start) + a.minutes * 6e4).toISOString();
  const summary = forClient ? `${apptLabel[a.kind]} with ${shop}` : a.kind === "other" ? a.who : `${a.who} \u2013 ${apptLabel[a.kind]}`;
  const desc = forClient ? [a.clientNote].filter(Boolean).join("\n") : [a.phone && `Phone: ${a.phone}`, a.notes].filter(Boolean).join("\n");
  const lines = [
    "BEGIN:VEVENT",
    `UID:${a.id}@cjc-portal`,
    `DTSTAMP:${stamp(a.updatedAt)}`,
    `LAST-MODIFIED:${stamp(a.updatedAt)}`,
    `DTSTART:${stamp(a.start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(summary)}`,
    ...a.location ? [`LOCATION:${text(a.location)}`] : [],
    ...desc ? [`DESCRIPTION:${text(desc)}`] : [],
    "STATUS:CONFIRMED"
  ];
  for (const m of forClient ? [24 * 60] : a.remind) {
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${text(summary)}`, `TRIGGER:-PT${m}M`, "END:VALARM");
  }
  lines.push("END:VEVENT");
  return lines;
}
function calendar(appts, name, forClient = false, shop = "CJC Custom Carpentry") {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CJC Custom Carpentry//Client portal//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(name)}`,
    "X-WR-TIMEZONE:America/New_York",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M",
    ...appts.flatMap((a) => vevent(a, forClient, shop)),
    "END:VCALENDAR"
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
var whenEastern = (iso) => new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

// portal/src/cancel.ts
var nth = (y, m, weekday, n) => {
  const d = new Date(Date.UTC(y, m, 1));
  const shift = (weekday - d.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(y, m, 1 + shift + 7 * (n - 1)));
};
var last = (y, m, weekday) => {
  const d = new Date(Date.UTC(y, m + 1, 0));
  return new Date(Date.UTC(y, m, d.getUTCDate() - (d.getUTCDay() - weekday + 7) % 7));
};
var fixed = (y, m, day2) => {
  const d = new Date(Date.UTC(y, m, day2));
  const wd = d.getUTCDay();
  return wd === 0 ? [new Date(Date.UTC(y, m, day2 + 1))] : wd === 6 ? [d, new Date(Date.UTC(y, m, day2 - 1))] : [d];
};
function holidays(y) {
  return [
    ...fixed(y, 0, 1),
    nth(y, 0, 1, 3),
    nth(y, 1, 1, 3),
    nth(y, 3, 1, 3),
    last(y, 4, 1),
    ...fixed(y, 5, 19),
    ...fixed(y, 6, 4),
    nth(y, 8, 1, 1),
    nth(y, 9, 1, 2),
    ...fixed(y, 10, 11),
    nth(y, 10, 4, 4),
    ...fixed(y, 11, 25)
  ].map((d) => d.toISOString().slice(0, 10));
}
function cancelDeadline(signedYmd) {
  const [y, m, d] = signedYmd.split("-").map(Number);
  const day2 = new Date(Date.UTC(y, m - 1, d));
  let count2 = 0;
  while (count2 < 3) {
    day2.setUTCDate(day2.getUTCDate() + 1);
    const ymd2 = day2.toISOString().slice(0, 10);
    if (day2.getUTCDay() !== 0 && !holidays(day2.getUTCFullYear()).includes(ymd2)) count2++;
  }
  return day2.toISOString().slice(0, 10);
}
var easternYmd = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
var longDate = (ymd2) => (/* @__PURE__ */ new Date(`${ymd2}T12:00:00Z`)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
var canCancel = (signedAt, now = Date.now()) => easternYmd(now) <= cancelDeadline(easternYmd(signedAt));
function noticeOfCancellation(signedYmd, seller, address) {
  const deadline = longDate(cancelDeadline(signedYmd));
  return `<section class="notice"><h3>NOTICE OF CANCELLATION</h3>
<p><b>${longDate(signedYmd)}</b><br><span class="muted">(date of transaction)</span></p>
<p>YOU MAY CANCEL THIS TRANSACTION, WITHOUT ANY PENALTY OR OBLIGATION, WITHIN THREE BUSINESS DAYS FROM THE ABOVE DATE.</p>
<p>IF YOU CANCEL, ANY PROPERTY TRADED IN, ANY PAYMENTS MADE BY YOU UNDER THE CONTRACT OR SALE, AND ANY NEGOTIABLE INSTRUMENT EXECUTED BY YOU WILL BE RETURNED WITHIN 10 BUSINESS DAYS FOLLOWING RECEIPT BY THE SELLER OF YOUR CANCELLATION NOTICE, AND ANY SECURITY INTEREST ARISING OUT OF THE TRANSACTION WILL BE CANCELLED.</p>
<p>IF YOU CANCEL, YOU MUST MAKE AVAILABLE TO THE SELLER AT YOUR RESIDENCE, IN SUBSTANTIALLY AS GOOD CONDITION AS WHEN RECEIVED, ANY GOODS DELIVERED TO YOU UNDER THIS CONTRACT OR SALE, OR YOU MAY, IF YOU WISH, COMPLY WITH THE INSTRUCTIONS OF THE SELLER REGARDING THE RETURN SHIPMENT OF THE GOODS AT THE SELLER'S EXPENSE AND RISK.</p>
<p>IF YOU DO MAKE THE GOODS AVAILABLE TO THE SELLER AND THE SELLER DOES NOT PICK THEM UP WITHIN 20 DAYS OF THE DATE OF YOUR NOTICE OF CANCELLATION, YOU MAY RETAIN OR DISPOSE OF THE GOODS WITHOUT ANY FURTHER OBLIGATION. IF YOU FAIL TO MAKE THE GOODS AVAILABLE TO THE SELLER, OR IF YOU AGREE TO RETURN THE GOODS TO THE SELLER AND FAIL TO DO SO, THEN YOU REMAIN LIABLE FOR PERFORMANCE OF ALL OBLIGATIONS UNDER THE CONTRACT.</p>
<p>TO CANCEL THIS TRANSACTION, MAIL OR DELIVER A SIGNED AND DATED COPY OF THIS CANCELLATION NOTICE, OR ANY OTHER WRITTEN NOTICE, TO <b>${seller.toUpperCase()}</b>, AT <b>${address.toUpperCase()}</b>, NOT LATER THAN MIDNIGHT OF <b>${deadline.toUpperCase()}</b>. YOU MAY ALSO USE THE CANCEL BUTTON ON YOUR PROJECT PAGE BEFORE THEN.</p>
<p>I HEREBY CANCEL THIS TRANSACTION.</p>
<p class="sigline">(Date) ____________________ &nbsp; (Buyer's signature) ______________________________</p></section>`;
}

// src/drawings/logo.ts
var LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA4QAAAEWAQAAAAAWBGT3AAAUL0lEQVR42r2dTW/kyHmAnyIZNQ/KNBM4SBuZbNNBzrFg5DAHZ5t7CXzMMUf9gyiID4tgYdV6DGMOATzI2YiVf5Af4GQ5kw12AgSIcnMAB+DsDgxdglCzAkzJbL45FIssssmWZlclAqORutl86/3+rGpkdFVKmo1sxNdVRoyuZ5JchpfneLuUDP++jgFYlr4AXgYDcJpn5rfqgXB8vfmvxPwW1g+DY/E6wfs1wFH1vzUPgeOlA1z84ehALH/gvK4vY/8Qi586r+fnvmTHtQAXzu//kyn/OObu62+8sTKYf0s/OMT8wSGePxDEhUjt1baOIaoKQsNBX+rRucoCgI2ISD566149co/jWSsuOajCo7COqJohGnjsrMEfRA0szmiAwHCy9AvxNcCHQAZw7FFYLUcBQimkFpGnRkFCr5IjdOyDyCqIzxhAAkC4XIq6jhcVr1NPgUAXAzTAAkC9iLnOOnT9SU4NrABeZ8BLQm+hh4VYAQWwTQEkobBi6wnidQIhEIdGJd6yapfgC2IFHFrfIT9B0sUoDLlviCVwBJJarl6Qe/IeLcTC+Py3xrAlob7mCLZ+7WoInH+j/eOY7NCT9wi6mOYQJGupymPOA0+hTo9jAjfKgEgJuVLaj7D2EI/h4qAP0Lcce/JXnecQEb1uRERkI1KxKY2q+PEd1xCC6ONuIQecH/pRDwPxGURwo7SNPVC6Cox990LVBjgUKRbSmL82IoUS7SOcM1RtgD+GsxUKeAkvYSU686OQIiIV8NfScNqJ0VoaNkUbvt4vjpif8IXUiEi9FKkhFNHLCtb+4hz1Da5CIDqBIGWrOa4iPwrZJgCLX0uxFClM/KZZSxk2PhTS4FhAHHGWQHoI53DCBYdbP3m5pWoSoY+55gQqWHJDgM69mABDRDZSK5E87BKtU9GbwkOQ3ElORh1gnCICK87IisSL0enseLmU2mhkcyoNSymXFcqTPkIoUqylNABqEdGhVIvaB8SgKySdHXN+0BUEjxuiOjDJwf1TtYGlCCJs5NSWyzkVxENqbnFMkJAtn5z21bMcrT1GVilNRB1CjlIxEFJwnGeeIDaQUcdcHDYff6LgWgN5SULqM7KqEoojxedtSJClV8RF4ikGqECk2Ahy3Wr8qawrJf+wrDxIDiJSokTy00aJlHxbpGDRLGtkvag9QSwIRbT8ciGSL0VEappQOF08bTxBzFmIqGa1bAOPn0m9PBW9CV+LJ4iwkCZsjtZShSIin4n8RiRfb0rR9w8xAoGaJuJozcVjo5xEkJb5tf7AS2W+gYY65njD2TG2AsGqIiIlqu9fOyrgtFo3ShrXVdShNJv7F1ZrV/MqJaA5cG1Dg8pDEQ82p4LjosyaiKvVRDVr96rvwcqtyuKkXlEeD7oPc56j+roQS/jx1YtfVCnf0m7vwUv9yOKofhDUZYbLxpjUU/1RpEBJsfgil9rNMi7lck7cvvz6shqwih+/oHbd4UL7ageK5IRSryWUUuTXvTrOp1X3gGMEJRGX8B89g0t8Sg71X8qKX7k9B+UVYkz19/+S8goO4WKu5igjdSm/moUITCns8uCXGRqO4HtsvzkZUb18Ofhz+7vGzcgxbFUCV/zZtQY+/i2rVtP5oElPX8u5NH/VMjdnafn8umd5g60TfNlmtRspWLf/lGl8bURMnluxbn/MWPLP+RbN87aenHHVrkatlbLR3sthW0l016BMKUzzCQp425K13MfHlIi3tpq6jWFrPv9D+vr86wzeOB9s4IqElISMHM5s2fActm1HvJoKeANTs3lFwY155Q3Aj1yL3iJiy/bmuoJtFpMRg2iLUmnK+dme3m1g0tXnHFpSpmCRdAzrNQwL5+d0fV8NcOkWY89RVFBOeYMu7zhvHyddiXfCQ924voVumqBxbpPb/FlgUraMMxL30+cjHEsrLi6tp5KEG6uR9T6qajSZ4Xxed2waXGeD/yZUXqGB2qDX9PX+GaoK6Lbx2LJqO6KfHtkZ6VjeEjFwiSHMV0oDGlzLUJ4NJLQzMIxQHz3vsC93oyr76Xwex16Wv7SQfvTKvc1C2v5h5tjOrMPrb4oIYHFFznsLyOf7bMHomX/SYfVdulKPM//wprCEXLqioZMYyVnFwHHHPz0NsTZQ/9fc8k/TC5vQqyTsn6g4TOCIFLTSJPvaFoEVhMJAnL51l0IlKS+cp4SFXVgA8TyGRocjaJ4Gm3lmu5qf9mh/Z3RXDAgRRL3ETuFo7EMejFU82hsTF2h2O1vawA32LL6TnPMfjYU+nnb3Wce6SdI1JKBuizpiQPbGisXYk9zWQ6uYtQGBWX9YJuMQJblrw2vw7JrULqvY/8FmZ0WuM+0xUlNs3pWRev9SE4D0N3dKm4Ip5R4Ut4xHFijrvU+oM/S0iHCXXus79LiDltyV5mxSREaOxBJzkJXERmGjEUeqeRxbNjybE8EJ8uiJ6LkevlPN8yUFLlkUH33VzljUm/pqLGETEHMLWQYypxxBrabtgrvsq93363IGoobGxIxRqyHLaqRv5qOnc6ENyrA6unOm00plExtOhOXCvrvMwUZAa30y0tIBV9O9lsqFKKaQ8qrnQgRFu+CTo94ApCyZG2fJHL3S1ibMBDpBA9QmDks6VqwMQzJXB7I9xvQIqh2RlunVBTVAo5/3FDuChWFY2LJGA0rDkzlhPrwTPXs+aiOYVUuaHMhJR6JwABzMCX24g+Ae7aiAKiCtLY9Cg2cGPHEkdgUoHcy6s8YSI79rL6DjfTRFppbkx9FMWPB4ZIkiYbUPYmC47MRVTpxG3tuFJJ4xf2FvPIoez8f7+x1mDtFajaeT8eNhZwB0PUQ2H1h6Hc/bgyA29OzDdqOCH408vBnACHeEMN/x32VvLNO9OEb21+z2IKMLNKLp2LDZK6tRFzbkc9pWTzw7a6PYYqfCUAMkwh/NS46iIDgriQw19N0quAKfEQCFgueOHja9I5kkV9CPr+l9qhtP2NJMY6bc+P647JLO09Xy5wnEZj6XiRxj10ul/NsWFDU6QBrXjZyRtdjpWYgRPJljGGTFpNjVf0oO2y1wI7roUX9jwqJC7/EdP6cknm8zTNmtBM4p0EREwMfdVomUbdQ6TLVf6guSfdFqNs3XzFQux9zYl3gEY0resVYd9ZY4GShI4tSlbtPsdF+6McOUtPtcdNcVB9WtLnSSTEGPUTaAdMAtMVbQI5DN2cLZILYkBjTvOXcq60y7avEYouVB3uh3mXFSOYRwAMpASdz1HQ9TjCHEYm8C2swZ8rYtqgwZczi21vAYlKbZk7FaGVP7XMfu9Z5hXU5sPJyGkty44QBqyKdBBpbrZXBrWjwm6wlwxBHwyERH9omPISLLCNUEVSNbz0puV7/htVlo4JHKsb3KtQCoIi0glKm8e0DVk1aj755dVTA5yb+Wu8Ry+p0o+rWuQN8aSsvdbd9dcyt7vXoYHJ3fvzevk5UfiOV8AH/fVE16J6gehKoN0gW1M6lM4oeq89U7X5LDvDMuHxSiZxzlHRzy/UB8AFnVLVrlLI5+qFqR8HaP5NynzbGRWOlpK+A8ju9O0GdfC2IMrN/tk9d/C8BlBvCxigBMY10B17/dJqcvVMRWqdZoSagpoF43i2bZ7l8ddu9ts3S5O0mi2z2vYbuxYNPObDcAUnIqwrIBlOSgROBUSluz2kuCaSPRzQM0nXfdaviUrtgxYJNkLZgk2G+jm33vXHUxfNTVdmz/NOodgJAC520elgZWF6tZCzBNgitbsJeWDFsCg7pTKkubDrCdRsiCtrH1zrbmfMeHaTUT3WuTfxu42lRX1D67etfEOW+js8yJ0WqHC7G5o905Vt9Cw2py4QmmLehSqNy7uFJ11ZX5qhaKiY6HTFU8nScH45UKkbkjUO3rH+0pM8zJbDqAXw5hjB+kA0qKwCpbc0uUPL+EvHt05XCu2kU+b38Epqqqb6kBTLX7jsl6vi8aMPnNrq0oYFNixlkiAjIUcJbNc35alBY/baEVACula4jIG+xMLAqWrUXID20zvuvO6+b28Gp4rUI9kKDWpLSi1lAggHKmKnQNMQGpaU2m72YASlI+GAhRW5yRkSHWEaBQQNZIb6bN5s543tvnE1Ws7xgJKkfClE6zp8R00vt9OrPVBz1VGrDzAOOwPe6cTuXUFcRU6gRSAhLDpOWOXZpV712TryZurSdSie+3M19VQ5ZPZ/uzPe886G6ohuKlWxJPDTM87/h4XRC3a2v2mJY7GNyou130VEqo2yrhv0PEkStkL7JdvoNE89WPeEDVqQpZ1OlJLX+eFFbjpA0Sih6FpMPl7XZCP+sZK1iMRLtleDvdPRauz8fCXc+YwdL1JHYZ22CoHpVy4sYAIE8plRW5YlI0t72QD4hYGLs20JDt1YxPhcBMkmx1FoNu+1qvDaJVj0JsH3YzwRxl7ZqZIKt7wDcDFudWh4JdmdPtBoyhrl1xh1mKkgjNcK5hQPWogxgBjZi5/Oft8raWupH968whd2L1MpE5Bc4maybOyRJyY+65jHgFDXU2yBRUttWOOMx7tXTWTmXmaQkc5e3QjLl5KxkIFO09LV1fXU0Z3chKU+kAMpr3+a67S6ysGlPzsU4cpDQl4iYB18mkAMYtmGJWQA0nk9alBQDPCgXEB0PLWV3aJHZe3YXYym8WAJwru4rvDjC82akDmAbkqBhmc7Ds9kSk3BJB5UwdDPxyfkEKCZl9vURDVAyM5R2DusTc+fYNoK+bvuz2gWvuz1NnJTF8Cpme2wkQDZyHzASRkhJD2zdTxTg0uoSsZXkwX4ncX5XrROTC3tnfZQTieDo2C4ggqEhzVHWXBuuO1zsb6uEK29JJJmIGDYGD10e3JDduiNXOA9R22B23C5W664xH5AtQUNQkBbw/mVnF+xpfFW+6temReYsGNIoczmkUxCXIQA/q/aXVHTUJexpo94WWXCsH4jFlsz+eCaaV5mYgwVEHRk2xPHUetgJNVEGip4Cmk39mAp+1Au3aITeGPZ5bfgRCUEM8cLeHPVPUVHCekk1w/Yg+907mCVZlqAaiwrlpUU6qxKaD9/ra0rjp+b7OmZlfL0Ys0gBB6RBl5ULr6KPyXp7iHl/FI6Mm5rnqm0mnF+aekz5+CADqFE45U1fOyVkDJjyeLgAXPczf0TzrxfOiVY9O9P+O68wNrkhyMp3ygx6QPRDF8DDcEYzeDC21AGlGbTK3sd+vWjCFu+jGCAJZT8zAGtbh3HQyiK9LNJRZ/1I8kpF8QubNA+MCclj3piEahu7pbAqiSEEgJXYELNnNxAZRkwBJAUk/1/RkSL71SHD6XRoHJLO7SyalPQAFUUlcQqx357+S6RxZAZRNx4YiHsBMx/qbdameWesPIapMUzkcQTh2cX40sASh1bO8gYi0tekayOpRcpIqlzoaKoK6JOhUdWGxszJ7YC2KY1wi6hZqTRlqZCfNKoxbK9oUozIVJIAXQPMLEy2sP3TZaLFSv9EuG+ERrKjMRsYLgJOs6eMSXXU23rwa/hAoKUxdPGf9VIT/E/mJcwyTVHafnD1rwp778mV39kTFWqRgIbnZWfcHIiIrQCpEhLU0KJF6YU862djd+uunIvpU5LP2yJ7J3ZnVxEEzl191z3X5PmR5J6jTZd3FRBzy6Kv1OxKqlDot4PdSvF+taV7yq6SE6M3DQIyp0cQVhM2D4RjzKKqBTx4KYhPlSdAAT/SDQIyQoDASenD2UFT9GJTWoP4xfSCInBiF5LsXDwQxfwJpAYT/PULy2b2DNE3G9RcipbFi5udntgG59HSyRPkI4rZVcQHwcy5TXuvLyBsfFxC16v9TbD/zzNe5ZDUs6tPutLd/NX5Cnwruhu97/r6AOshR+pMuJn0VixZR5B4mvgyOStYi+brftb6pQ6lDuf8T5spux+UJpJ0uviW/OqSO3r3zcjfJCdpgbdUFRsmC8oiLWDyc+mp7yPoxXG27gvGKs5wiaTycTWgnZvNH3RaLLVcU8hTytPYxPdOe2reuRESvzUFo+ULqpTSclvd/wFxpy2hllPV1quwJVyc06JLID44VLJq1PULvZyIiX4hUoQcD0J8QUqvS9hjKNiu+iLwYgH5X6YfwGSnwFzZpWKFnKiRfm6oNIC9E/jN3D0Ji4+EALefUd/1tIHU2CQv5jQ/l6CDmsWb12JTfDZ1DKh8DfN2YUhGdQQiX1shcHfqZ9eqQKIOSFXl7LAhQHlH4UMfA1gWuVAW8D9LS9SzfbQ7cm6yKBiUv7CzXqY2wPJ6/moGYCkoRViZg3D7xeiJ6CmSJkZlFsQK4yrnBx9GEQVe0KQ7PTNFkXQD8Giovp7AHbcIKZXDhBhkrX9+JgD1Lj1BCc8B0dy6Q9nceMixhyz/rDuHpZsq9WoAcsqPn7jufip+J3aAvehXxWyTrcExv/OaPh3BxMNyzXPmZxA76/2+UfuXUOh6f48OsdhCVRvTxte4iVsjxYlZxvvhlXREbm6qVCQzWHrQDp7QYNl1ot+zmbv1FHRFslSYzX8d2YnoWuU+qCrAuUFJhxo41Hs4mdqkq2tQzN1KwbOO7hQ+IvfxncL2AT9v9Uo3bu/IS55gGcM62tQJX4CM8HluVN0rzsusYKI1XySkBVHcYqfbDRin780AvE0A1179fAmwjGwzc8+V8w10MILrtrUa+2OhQ1VT6lx1NvWjjQDuitq5C+wVCvjYNBaPfJLEAJ06XuGeIynL2OujCAs/62Gpfl0Lm3iGOouEQ7xA3w4jY17c/uScCb/efUXXvFmBExyX+qToIwr0dvzqE6MjO+zwIxCezgusL4qLuOwMPA5Gw1XqfLbrRedmXCYBqXmx8AbwcOQhj4Q68fDXBJFWJgA958q679r4GVbcRahv43Og5pmrAyYHyKam7J60H228VXgGOceTHyi9A+H/hYG+7PlJeUAAAAABJRU5ErkJggg==";

// portal/src/pages.ts
var esc2 = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var money2 = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
var paras2 = (text2) => text2.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc2(p).replace(/\n/g, "<br>")}</p>`).join("");
var termsOf = (j, shop) => j.proposal.terms ?? shop.terms;
function termsHtml(text2, signedAt, seller = "CJC Custom Carpentry LLC", address = "") {
  const ymd2 = signedAt ? easternYmd(signedAt) : "";
  const filled = text2.replace(/\[DATE OF TRANSACTION\]/gi, ymd2 ? longDate(ymd2) : "(the date you sign)").replace(/\[CANCELLATION DEADLINE\]/gi, ymd2 ? longDate(cancelDeadline(ymd2)).toUpperCase() : "(THE THIRD BUSINESS DAY AFTER YOU SIGN)");
  const at = filled.search(/^\s*NOTICE OF CANCELLATION\s*$/m);
  if (at < 0) return paras2(filled) + (ymd2 ? noticeOfCancellation(ymd2, seller, address) : "");
  const notice = filled.slice(at).replace(/^\s*NOTICE OF CANCELLATION\s*/, "");
  return `${paras2(filled.slice(0, at))}<section class="notice"><h3>NOTICE OF CANCELLATION</h3>${paras2(notice)}</section>`;
}
var clientName = (j) => [j.client.first, j.client.last].filter(Boolean).join(" ") || "there";
var msgCss = `.tip{background:#fff7e6;border:1px solid #f0d9a8;border-radius:8px;padding:10px 12px;margin:0 0 10px}.sheet-head{display:flex;gap:8px;align-items:baseline;margin-bottom:8px}.sheet-head .big-btn{margin-left:auto}button.link{background:none;border:0;color:var(--accent);font:inherit;font-weight:600;cursor:pointer;padding:4px}.sheet-scroll{overflow:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:6px}.sheet-box{position:relative}.sheet-box img{display:block;width:100%;height:auto}.sheet.big .sheet-box{width:280%}.layer{position:absolute;inset:0}.marking .layer{touch-action:none;cursor:crosshair;background:rgba(194,65,12,.06);outline:2px dashed #c2410c;outline-offset:-2px}.mk{position:absolute;border:2.5px solid #c2410c;border-radius:50%;box-sizing:border-box;display:block}.mk.shop{border-color:var(--accent)}.mk.new{border-style:dashed}.mk .n,.pin{display:inline-block;background:#c2410c;color:#fff;border-radius:50%;width:22px;height:22px;font:700 12px/22px sans-serif;text-align:center;text-decoration:none}.mk .n{position:absolute;top:-11px;left:-11px}.markform{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid var(--line);box-shadow:0 -4px 18px rgba(0,0,0,.15);padding:12px max(16px,env(safe-area-inset-left)) calc(12px + env(safe-area-inset-bottom));z-index:20}.markform textarea{min-height:80px}.msg .state{font-size:13px;color:var(--accent);margin-top:6px}.sent{margin:10px 0}details.more{margin-top:12px}details.more>summary{display:inline-block;list-style:none;cursor:pointer}details.more>summary::-webkit-details-marker{display:none}details.more[open]>summary{display:none}.msg{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:10px 0;background:#fff}.msg.shop{background:#eef3ef;border-color:#cfdcd3}.msg .who{font-size:13px;color:var(--muted);margin-bottom:4px}.msg p{margin:4px 0}textarea{width:100%;font:inherit;padding:10px;border:1px solid var(--line);border-radius:8px}iframe.dwgs{height:80vh}`;
var noticeCss = `.notice{border:1px solid #999;padding:14px;margin:18px 0;font-size:13px;break-inside:avoid}.notice h3{text-align:center;margin:0 0 8px}.sigline{margin-top:28px}.muted{color:#646b73}`;
var css = `:root{--ink:#1f2328;--muted:#646b73;--line:#e3e0da;--bg:#f7f5f1;--card:#fff;--accent:#2b4a3c;--accent-ink:#fff;--warn:#9a3412}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:760px;margin:0 auto;padding:0 16px 48px}header.top{background:var(--card);border-bottom:1px solid var(--line)}
header.top .in{max-width:760px;margin:0 auto;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px}
header.top img{height:40px}header.top .who{font-size:13px;color:var(--muted);text-align:right}
h1{font-size:26px;line-height:1.2;margin:28px 0 4px}h2{font-size:19px;margin:0 0 10px}.muted{color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;margin:16px 0}
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}.gallery a{display:block;border-radius:8px;overflow:hidden;background:#ddd}
.gallery img{width:100%;display:block;aspect-ratio:4/3;object-fit:cover}
.price{display:flex;gap:24px;flex-wrap:wrap;margin:6px 0 12px}.price div{min-width:140px}.price b{display:block;font-size:24px}
iframe.doc{width:100%;height:70vh;border:1px solid var(--line);border-radius:8px;background:#fff;margin-top:10px}
.design{margin:16px 0}.design .hero{display:block;border-radius:12px;overflow:hidden;background:#ddd;box-shadow:0 2px 14px rgba(0,0,0,.12)}.design .hero img{width:100%;display:block}.design .gallery{margin-top:10px}.design p{font-size:14px;margin:8px 2px 0}
.pic{margin:0}.ai-label{font-size:12.5px;line-height:1.35;color:#6b4a12;background:#fdf3df;border:1px solid #ecd3a0;border-radius:6px;padding:6px 8px;margin-top:6px}
h3{font-size:16px;margin:16px 0 6px}ul.items{margin:0;padding-left:20px}ul.items li{margin:5px 0}
dl.mat{margin:0;display:grid;gap:10px}dl.mat div{display:grid;grid-template-columns:170px 1fr;gap:12px;border-top:1px solid var(--line);padding-top:10px}dl.mat div:first-child{border-top:0;padding-top:0}dt{color:var(--muted)}dd{margin:0}
@media (max-width:520px){dl.mat div{grid-template-columns:1fr;gap:2px}}
table.lines{width:100%;border-collapse:collapse;margin:0 0 6px}table.lines td{padding:8px 0;border-top:1px solid var(--line)}table.lines tr:first-child td{border-top:0}table.lines .num{text-align:right;white-space:nowrap}table.lines tr.sub td{font-weight:600}
.opt{display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid var(--line);border-radius:10px;margin:8px 0;cursor:pointer}.opt input{margin-top:4px;width:18px;height:18px}.opt span{display:flex;flex-direction:column;gap:2px;flex:1}.opt span .muted{font-size:14px}.opt .add{white-space:nowrap}
.opt:has(input:checked){border-color:var(--accent);background:#f2f6f3}details.agree{border-top:1px solid var(--line);margin-top:14px;padding-top:12px}
details{border-top:1px solid var(--line);padding:10px 0}details:first-of-type{border-top:0}summary{cursor:pointer;font-weight:600}
ul.docs{list-style:none;padding:0;margin:0}ul.docs li{padding:10px 0;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:10px}ul.docs li:first-child{border-top:0}
a{color:var(--accent)}.btn{display:inline-block;padding:11px 18px;border-radius:8px;border:1px solid var(--accent);background:var(--accent);color:var(--accent-ink);font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.btn.ghost{background:transparent;color:var(--accent)}.btn:disabled{opacity:.5;cursor:default}
label.chk{display:flex;gap:10px;align-items:flex-start;margin:10px 0}label.chk input{margin-top:5px;width:18px;height:18px;flex:none}
input[type=text]{width:100%;padding:11px;font:inherit;border:1px solid #c9c4ba;border-radius:8px}
canvas.pad{width:100%;height:160px;border:1px dashed #a9a296;border-radius:8px;background:#fffdf8;touch-action:none;display:block}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:12px}.ok{color:#14532d;background:#ecfdf3;border:1px solid #bbf7d0;border-radius:10px;padding:12px 14px}
.warn{color:var(--warn)}.pay{margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}${noticeCss}${msgCss}footer{font-size:13px;color:var(--muted);text-align:center;margin-top:28px}
@media print{body{background:#fff}header.top,.noprint{display:none}main{max-width:none;padding:0}.card{border:0;padding:0}}`;
function shell(title, body, shop, who = "") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc2(title)}</title><style>${css}${showroomCss}</style></head><body>
<header class="top"><div class="in"><img src="${LOGO}" alt="CJC Custom Carpentry"><div class="who">${who}</div></div></header>
<main>${body}<footer>${shop.company.map(esc2).join(" \xB7 ")}</footer></main></body></html>`;
}
function payBlock(j, shop) {
  const invs = (j.invoices ?? []).filter((i) => i.amount > 0);
  if (!invs.length) return "";
  const payee = shop.company[0] || "CJC Custom Carpentry LLC";
  const label = { deposit: "Deposit", final: "Final payment", change: "Change order" };
  const receipt = (i) => i.balance < i.amount ? ` <a href="/p/${j.token}/receipt/${esc2(i.id)}" target="_blank" rel="noopener">Receipt</a>` : "";
  return `<div class="pay">${invs.map((i) => i.balance <= 0 ? `<p class="ok">${label[i.kind]} of ${money2(i.amount)} received. Thank you!${receipt(i)}</p>` : `<p><b>${label[i.kind]} due: ${money2(i.balance)}</b>${i.docNumber ? ` <span class="muted">(invoice ${esc2(i.docNumber)})</span>` : ""}</p>
${i.link ? `<div class="row"><a class="btn" href="${esc2(i.link)}" target="_blank" rel="noopener">Pay by card or bank transfer</a></div>` : ""}
${i.balance < i.amount ? `<p class="muted">${money2(i.amount - i.balance)} received so far.${receipt(i)}</p>` : ""}<p class="muted">${i.link ? "Or pay" : "Pay"} by check to <b>${esc2(payee)}</b>${shop.company[1] ? `, ${esc2(shop.company[1])}` : ""}, or in person.</p>`).join("")}</div>`;
}
var padScript = (formId, busy) => `<script>(()=>{const c=document.getElementById('pad'),x=c.getContext('2d');let drawn=false,down=false;
const fit=()=>{const r=c.getBoundingClientRect(),k=devicePixelRatio||1;c.width=r.width*k;c.height=r.height*k;x.scale(k,k);x.lineWidth=2.2;x.lineCap='round';x.strokeStyle='#111'};fit();
const p=e=>{const r=c.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
const go=document.getElementById('go'),f=document.getElementById('${formId}');const ready=()=>{go.disabled=!(drawn&&f.checkValidity())};f.addEventListener('input',ready);f.addEventListener('change',ready);
c.addEventListener('pointerdown',e=>{down=true;c.setPointerCapture(e.pointerId);x.beginPath();x.moveTo(...p(e))});
c.addEventListener('pointermove',e=>{if(!down)return;x.lineTo(...p(e));x.stroke();drawn=true});
c.addEventListener('pointerup',()=>{down=false;ready()});
document.getElementById('clear').onclick=()=>{x.clearRect(0,0,c.width,c.height);drawn=false;ready()};
f.addEventListener('submit',()=>{document.getElementById('image').value=c.toDataURL('image/png');go.disabled=true;go.textContent='${busy}'});})();</script>`;
var signedMoney = (n) => `${n < 0 ? "\u2212" : ""}${money2(Math.abs(n))}`;
var coState = (c) => c.signature ? `Approved ${longDate(easternYmd(c.signature.at))}` : c.declined ? `Declined ${longDate(easternYmd(c.declined.at))}` : "Waiting for your approval";
function changeOrderPage(j, c, shop, token, flash = "") {
  const base = `/p/${token}/change/${c.id}`;
  const signedAt = j.signature.at;
  const earlier = (j.changeOrders ?? []).filter((x) => x.id !== c.id && x.signature && !x.voided && (!c.signature || x.signature.at < c.signature.at)).reduce((t, x) => t + x.amount, 0);
  const before = signedTotals(j).total + earlier;
  const sched = c.hours ? `Adds about ${c.hours} hour${c.hours === 1 ? "" : "s"} of work.` : c.days == null ? "" : c.days === 0 ? "No change to the schedule." : c.days > 0 ? `Adds about ${c.days} working day${c.days === 1 ? "" : "s"} to the schedule.` : `Takes about ${-c.days} working day${c.days === -1 ? "" : "s"} off the schedule.`;
  const bill = c.amount <= 0 ? c.amount < 0 ? "The credit comes off your final payment." : "" : c.billing === "now" ? "Invoiced once you approve it." : "Added to your final payment.";
  const payBy = j.signature?.payBy === "check" && j.proposal.pay ? `<p class="muted">Prices are at your check or bank transfer rate, as in your agreement.</p>` : "";
  const doc = `<section class="card"><h2>Change order ${c.number}: ${esc2(c.title)}</h2>
<p class="muted">A change to the agreement for ${esc2(j.project)} signed ${esc2(longDate(easternYmd(signedAt)))}. Issued ${esc2(longDate(easternYmd(c.publishedAt)))}.</p>
<table class="lines">${c.lines.map((l) => `<tr><td>${esc2(l.label)}</td><td class="num">${signedMoney(l.amount)}</td></tr>`).join("")}
<tr class="sub"><td>${c.amount < 0 ? "Credit" : "This change"}</td><td class="num">${signedMoney(c.amount)}</td></tr></table>
${payBy}
<div class="price"><div><span class="muted">Contract total before this change</span><b>${money2(before)}</b></div><div><span class="muted">New contract total</span><b>${money2(before + c.amount)}</b></div></div>
${sched ? `<p>${esc2(sched)}</p>` : ""}${bill ? `<p>${esc2(bill)}</p>` : ""}${c.note ? paras2(c.note) : ""}
<p class="muted">Everything else in your agreement, including the Terms and Conditions, stays the same.</p></section>`;
  const open = !c.signature && !c.declined;
  const s = c.signature;
  const answer = s ? `<section class="card"><h2>Approved</h2><div class="ok">Approved by <b>${esc2(s.name)}</b> on ${esc2(new Date(s.at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "long", timeStyle: "short" }))} (Eastern). Thank you!</div>
<p><img src="${esc2(s.image)}" alt="Signature of ${esc2(s.name)}" style="max-width:320px;border-bottom:1px solid #111"></p>
<p class="muted" style="font-size:12px">Signed electronically from ${esc2(s.ip)}. Change order fingerprint (SHA-256) ${esc2(c.hash.slice(0, 32))}.</p>
<div class="row noprint"><button class="btn ghost" onclick="print()">Print or save</button><a class="btn ghost" href="/p/${token}">Back to your project</a></div></section>` : c.declined ? `<section class="card"><h2>Declined</h2><p class="warn">You declined this change on ${esc2(longDate(easternYmd(c.declined.at)))}. The work goes ahead as in your agreement.</p>${c.declined.reason ? `<p class="muted">Your note: ${esc2(c.declined.reason)}</p>` : ""}<p class="row"><a class="btn ghost" href="/p/${token}">Back to your project</a></p></section>` : `<section class="card" id="signing"><h2>Approve this change</h2>
<form id="cosign" method="post" action="${base}/sign">
<label class="chk"><input type="checkbox" name="consent" required> <span>I agree to sign this change order electronically. I can save or print it, and ask CJC Custom Carpentry for a paper copy at any time.</span></label>
<label class="chk"><input type="checkbox" name="agree" required> <span>I approve this change to my agreement, at the price and schedule above.</span></label>
<p><input type="text" name="name" placeholder="Your full name" autocomplete="name" required></p>
<p class="muted" style="margin:0 0 6px">Sign with your finger or mouse:</p>
<canvas class="pad" id="pad"></canvas><input type="hidden" name="image" id="image">
<div class="row"><button class="btn" id="go" disabled>Approve and sign</button><button type="button" class="btn ghost" id="clear">Clear</button></div>
</form>${padScript("cosign", "Signing\u2026")}
<details class="more"><summary class="btn ghost">Decline this change</summary>
<form method="post" action="${base}/decline"><p>If you decline, the work goes ahead as in your agreement.</p>
<textarea name="reason" rows="3" placeholder="Anything you\u2019d like Cody to know (optional)"></textarea>
<div class="row"><button class="btn ghost">Decline the change</button></div></form></details></section>`;
  const body = `${flash ? `<p class="warn">${esc2(flash)}</p>` : ""}<h1>${esc2(j.project)}</h1><p class="muted">For ${esc2(clientName(j))}${j.client.address ? ` \xB7 ${esc2(j.client.address)}` : ""}${open ? "" : ` \xB7 ${esc2(coState(c))}`}</p>${doc}${answer}`;
  return shell(`Change order ${c.number} \xB7 ${j.project}`, body, shop, esc2(clientName(j)));
}
function changeOrdersBlock(j, base) {
  const list = (j.changeOrders ?? []).filter((c) => !c.voided);
  if (!list.length || !j.signature || j.cancelled) return "";
  const approved = list.filter((c) => c.signature).reduce((t, c) => t + c.amount, 0);
  const waiting = list.filter((c) => !c.signature && !c.declined).length;
  return `<section class="card" id="changes"><h2>Change orders</h2>${waiting ? `<p class="warn"><b>${waiting === 1 ? "A change is" : `${waiting} changes are`} waiting for your approval.</b></p>` : ""}
<table class="lines">${list.map((c) => `<tr><td><a href="${base}/change/${esc2(c.id)}">${c.number}. ${esc2(c.title)}</a><br><span class="muted">${esc2(coState(c))}</span></td><td class="num">${signedMoney(c.amount)}</td></tr>`).join("")}</table>
<div class="price"><div><span class="muted">Signed contract</span><b>${money2(signedTotals(j).total)}</b></div><div><span class="muted">With approved changes</span><b>${money2(signedTotals(j).total + approved)}</b></div></div>
${list.filter((c) => !c.signature && !c.declined).map((c) => `<p class="row"><a class="btn" href="${base}/change/${esc2(c.id)}">Review change order ${c.number}</a></p>`).join("")}</section>`;
}
function receiptPage(j, inv, shop) {
  const label = { deposit: "Deposit", final: "Final payment", change: "Change order" };
  const day2 = (t) => new Date(t).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });
  const recorded = inv.payments ?? [];
  const paidHere = recorded.reduce((t, x) => t + x.amount, 0);
  const received = Math.max(0, inv.amount - inv.balance);
  const online = Math.round((received - paidHere) * 100) / 100;
  const how = (x) => x.method === "check" ? `Check${x.ref ? ` #${esc2(x.ref)}` : ""}` : x.method === "cash" ? "Cash" : `Payment${x.ref ? ` (${esc2(x.ref)})` : ""}`;
  const rows = [
    ...recorded.map((x) => `<tr><td>${esc2(day2(x.at))}</td><td>${how(x)}</td><td class="num">${money2(x.amount)}</td></tr>`),
    ...online > 4e-3 ? [`<tr><td>${esc2(day2(inv.checkedAt))}</td><td>Paid online (card or bank transfer)</td><td class="num">${money2(online)}</td></tr>`] : []
  ].join("");
  const no = `${inv.docNumber ? `${esc2(inv.docNumber)}-` : ""}${recorded.length + (online > 4e-3 ? 1 : 0)}`;
  const company = shop.company.length ? shop.company : ["CJC Custom Carpentry LLC"];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Receipt \xB7 ${esc2(j.project)}</title><style>body{font:15px/1.5 system-ui,-apple-system,sans-serif;color:#1f2328;max-width:640px;margin:24px auto;padding:0 16px}h1{font-size:22px;margin:16px 0 4px}.muted{color:#646b73}table{width:100%;border-collapse:collapse;margin:14px 0}td,th{padding:8px 4px;border-bottom:1px solid #e3e0da;text-align:left}.num{text-align:right;white-space:nowrap}.tot td{font-weight:700;border-bottom:0}.head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.head img{height:56px}.btn{display:inline-block;padding:10px 16px;border-radius:8px;background:#2b4a3c;color:#fff;border:0;font:inherit;cursor:pointer}@media print{.noprint{display:none}body{margin:0}}</style></head><body>
<div class="head"><div><b>${esc2(company[0])}</b>${company.slice(1).map((l) => `<br><span class="muted">${esc2(l)}</span>`).join("")}</div><img src="${LOGO}" alt=""></div>
<h1>Payment receipt</h1><p class="muted">Receipt ${no} \xB7 ${esc2(day2(Date.now()))}</p>
<p><b>Received from</b> ${esc2(clientName(j))}${j.client.address ? `<br>${esc2(j.client.address)}` : ""}<br><b>For</b> ${esc2(j.project)}: ${esc2(label[inv.kind].toLowerCase())}${inv.docNumber ? ` (invoice ${esc2(inv.docNumber)})` : ""}</p>
<table><thead><tr><th>Date</th><th>Paid by</th><th class="num">Amount</th></tr></thead><tbody>${rows}
<tr class="tot"><td></td><td>Total received</td><td class="num">${money2(received)}</td></tr></tbody></table>
<p>Invoice amount ${money2(inv.amount)} \xB7 ${inv.balance <= 0 ? "<b>paid in full</b>" : `balance due ${money2(inv.balance)}`}</p>
<p>Thank you!</p>
<p class="noprint"><button class="btn" onclick="print()">Print or save as PDF</button></p></body></html>`;
}
function projectPage(j, shop, token, flash = "", visits = [], sent = false, selWhy) {
  const base = `/p/${token}`;
  const s = j.signature;
  const [hero, ...more] = j.renderings;
  const img = (r, cls = "") => `<figure class="pic${r.ai ? " ai" : ""}"><a href="${base}/img/${esc2(r.id)}" target="_blank" rel="noopener"${cls ? ` class="${cls}"` : ""}><img src="${base}/img/${esc2(r.id)}" alt="${esc2(r.name)}"${cls ? "" : ' loading="lazy"'}></a>${r.ai ? '<figcaption class="ai-label"><b>AI-enhanced visualization.</b> It may differ from the engineered design; the drawings, the model renderings and the written scope are what will be built.</figcaption>' : ""}</figure>`;
  const shots = hero ? `<section class="design">${img(hero, "hero")}${more.length ? `<div class="gallery">${more.map((r) => img(r)).join("")}</div>` : ""}<p class="muted">${isDraft(j) ? "Renderings show the look of the work; the design draft below has the sizes." : "Renderings show the look of the work. Exact sizes come with the shop drawings you approve after signing."}</p></section>` : "";
  const draftCard = isDraft(j) ? `<section class="card"><h2>Your design draft</h2><p>A working draft of the design for us to talk through. Nothing is final${hasProposal(j) ? "" : ", and there\u2019s no price yet: that comes once the layout is settled"}.</p>${j.drawings ? `<p>Version ${j.drawings.version}, ${esc2(longDate(easternYmd(j.drawings.publishedAt)))}.</p><p class="row"><a class="btn" href="${base}/drawings">Look over the drawings</a>${j.model ? ` <a class="btn ghost" href="${base}/model">Look around in 3D</a>` : ""}</p><p class="muted">Tap a spot on a drawing or the 3D model to tell Cody what you\u2019d change.</p>` : '<p class="muted">The drawings will appear here shortly.</p>'}</section>` : "";
  if (!hasProposal(j)) {
    const body2 = `${flash ? `<p class="ok">${esc2(flash)}</p>` : ""}
<h1>${esc2(j.project)}</h1><p class="muted">Prepared for ${esc2(clientName(j))}${j.client.address ? ` \xB7 ${esc2(j.client.address)}` : ""}</p>
${visits.length ? `<section class="card"><h2>Coming up</h2>${visits.map((v) => `<p><b>${esc2(apptLabel[v.kind])}</b> \xB7 ${esc2(whenEastern(v.start))}${v.location ? `<br><span class="muted">${esc2(v.location)}</span>` : ""}${v.clientNote ? `<br>${esc2(v.clientNote)}` : ""}</p><p><a class="btn ghost" href="${base}/visit/${esc2(v.id)}.ics">Add to my calendar</a></p>`).join("")}</section>` : ""}
${shots}${draftCard}
${shop.about ? `<section class="card"><h2>About CJC Custom Carpentry</h2>${paras2(shop.about)}</section>` : ""}
${commentsBlock(j, base, "proposal", "Questions about the design, or something you\u2019d like changed? Write here and Cody will answer on this page.", sent)}`;
    return shell(`${j.project} \xB7 CJC Custom Carpentry`, body2, shop, esc2(clientName(j)));
  }
  const pr = j.proposal;
  const build = pr.summary?.areas.length ? `<section class="card"><h2>What we\u2019ll build</h2>${pr.summary.areas.map((a) => `<h3>${esc2(a.title)}</h3><ul class="items">${a.items.map((i) => `<li>${esc2(i)}</li>`).join("")}</ul>`).join("")}</section>` : "";
  const mats = pr.summary?.materials.length ? `<section class="card"><h2>Materials &amp; finishes</h2><dl class="mat">${pr.summary.materials.map((m) => `<div><dt>${esc2(m.label)}</dt><dd>${esc2(m.value)}</dd></div>`).join("")}</dl></section>` : "";
  const share = pr.pick ? pr.pick.share : pr.total ? pr.deposit / pr.total : 0.3;
  const pick = !!pr.pick && !!pr.options?.length;
  const chosen = (pr.options ?? []).filter((o) => s?.options?.includes(o.id));
  const signedFor = s?.total != null ? { total: s.total, deposit: s.deposit ?? pr.deposit } : { total: pr.total, deposit: pr.deposit };
  const open = !s && !j.cancelled;
  const optionsBlock = pr.options?.length ? open ? `<h3>${pick ? "Choose the items you\u2019d like" : "Options"}</h3><p class="muted" style="margin-top:0">${pick ? "Each item is priced on its own, its painting included, so you can do one now and others later. Tick the ones you\u2019d like: the total and deposit add up as you go, and what you tick is what you sign for. Done together, items share setup, delivery and the painter\u2019s visit, so several cost less than their prices added up." : "Tick any you\u2019d like added. The total and deposit update, and what you tick is part of what you sign."}</p>${pr.options.map((o) => `<label class="opt"><input type="checkbox" name="opt_${esc2(o.id)}" form="sign" data-price="${o.price}"${o.share != null ? ` data-share="${o.share}"` : ""}${pr.pay?.optionCheck?.[o.id] != null ? ` data-check="${pr.pay.optionCheck[o.id]}"` : ""}><span><b>${esc2(o.label)}</b>${o.items.length ? `<span class="muted">${o.items.map(esc2).join("; ")}</span>` : ""}</span><b class="add">${pick ? "" : "+"}${money2(o.price)}</b></label>`).join("")}` : chosen.length ? `<h3>${pick ? "Items chosen" : "Options chosen"}</h3><ul class="items">${chosen.map((o) => `<li>${esc2(o.label)} (+${money2(o.price)})</li>`).join("")}</ul>` : "" : "";
  const rows = (pr.sections?.length ?? 0) > 1 ? pr.sections : [];
  const lines = pick ? "" : rows.length || pr.options?.length ? `<table class="lines">${rows.map((l) => `<tr><td>${esc2(l.label)}</td><td class="num">${money2(l.price)}</td></tr>`).join("")}${pr.options?.length ? `<tr class="sub"><td>${rows.length ? "Before options" : "Base price"}</td><td class="num">${money2(pr.total)}</td></tr>` : ""}</table>` : "";
  const pay = pr.pay;
  const pct = pay ? `${+(pay.discount * 100).toFixed(1)}%` : "";
  const payNote = pay && open ? `<div class="price"><div><span class="muted">Paying by check or bank transfer (${pct} off)</span><b id="ctot">${money2(pay.checkTotal)}</b></div><div><span class="muted">Deposit at signing</span><b id="cdep">${money2(pay.checkDeposit)}</b></div></div>` : pay && s ? `<p class="muted">${s.payBy === "check" ? `Paying by check or bank transfer (${pct} off the listed price).` : "Paying by card, at the listed price."}</p>` : "";
  const price = `<section class="card"><h2>Your investment</h2>${lines}${optionsBlock}${pick && open ? '<p class="muted" id="together"></p>' : ""}
<div class="price"><div><span class="muted">Total project investment${pay && open ? " (paying by card)" : ""}</span><b id="tot">${money2(signedFor.total)}</b></div><div><span class="muted">Deposit at signing (${Math.round(share * 100)}%)</span><b id="dep">${money2(signedFor.deposit)}</b></div></div>
${payNote}${!pay && pr.ways ? `<p class="muted">${esc2(pr.ways)}</p>` : ""}
${open && pr.options?.length ? `<script>(()=>{const base=${pr.total},share=${share},cbase=${pay ? pay.checkTotal : 0},cshare=${pick ? share : pay && pay.checkTotal ? pay.checkDeposit / pay.checkTotal : 0},d=${pay ? pay.discount : 0},f=n=>'$'+Math.round(n).toLocaleString('en-US');const combos=${JSON.stringify(pr.pick?.combos ?? {})},ccombos=${JSON.stringify(pr.pick?.checkCombos ?? {})};const go=()=>{let t=base,c=cbase;const on=[];document.querySelectorAll('input[data-price]').forEach(i=>{if(i.checked){on.push(i.name.slice(4));t+=+i.dataset.price;c+=+(i.dataset.check||Math.round(i.dataset.price*(1-d)))}});const k=on.sort().join('+');if(on.length>1&&combos[k]!=null){t=combos[k];c=ccombos[k]!=null?ccombos[k]:Math.round(t*(1-d))}const tg=document.getElementById('together');if(tg){const sum=[...document.querySelectorAll('input[data-price]')].filter(i=>i.checked).reduce((s,i)=>s+ +i.dataset.price,0);tg.textContent=on.length>1&&sum>t?'Done together, these come to '+f(t)+', '+f(sum-t)+' less than their prices added up.':''}const ticked=[...document.querySelectorAll('input[data-price]')].filter(i=>i.checked),own=ticked.some(i=>i.dataset.share),psum=ticked.reduce((s,i)=>s+ +i.dataset.price,0),pdep=ticked.reduce((s,i)=>s+ +i.dataset.price*(i.dataset.share?+i.dataset.share:share),0),dshare=own&&t>0?(base*share+(psum?pdep*(t-base)/psum:0))/t:share;document.getElementById('tot').textContent=f(t);document.getElementById('dep').textContent=f(Math.round(t*dshare));const ct=document.getElementById('ctot');if(ct){ct.textContent=f(c);document.getElementById('cdep').textContent=f(Math.round(c*(own?dshare:cshare)))}};document.querySelectorAll('input[data-price]').forEach(i=>i.addEventListener('change',go));go()})();</script>` : ""}
<details class="agree"><summary>Read the full proposal and agreement</summary><iframe class="doc" title="Project scope and purchase agreement" sandbox srcdoc="${esc2(pr.agreementHtml)}"></iframe></details>
<p class="row"><a href="${base}/agreement" target="_blank" rel="noopener">Open the full agreement to print or save</a></p></section>`;
  const docs = shop.docs.filter((d) => d.kind !== "terms");
  const termsDoc = shop.docs.find((d) => d.kind === "terms");
  const signBlock = j.cancelled ? `<div class="warn">This agreement was cancelled on ${esc2(longDate(easternYmd(j.cancelled.at)))}. Any deposit paid will be returned within 10 business days.</div>` : s ? `<div class="ok">Signed by <b>${esc2(s.name)}</b> on ${esc2(longDate(easternYmd(s.at)))}. Thank you!</div>
<div class="row"><a class="btn" href="${base}/agreement" target="_blank" rel="noopener">Your signed agreement</a></div>
${payBlock(j, shop)}
` : `<p>Read the scope, price and terms above.${pick ? " Tick at least one item above; the ones you tick are what you sign for." : pr.options?.length ? " Any options you ticked are included." : ""} When you\u2019re ready, sign below; your signed copy opens right away to save or print.</p>
<form id="sign" method="post" action="${base}/sign">
${pr.pay ? `<fieldset class="payby"><legend><b>How will you pay?</b></legend>
<label class="chk"><input type="radio" name="pay_by" value="check" required> <span>By check or bank transfer: ${+(pr.pay.discount * 100).toFixed(1)}% off the listed price</span></label>
<label class="chk"><input type="radio" name="pay_by" value="card" required> <span>By card, at the listed price</span></label></fieldset>` : ""}
<label class="chk"><input type="checkbox" name="consent" required> <span>I agree to sign and receive this agreement electronically. I can save or print it, and I can ask CJC Custom Carpentry for a paper copy at any time.</span></label>
<label class="chk"><input type="checkbox" name="agree" required> <span>I have read the Project Scope of Work, the Purchase Agreement and the Terms and Conditions, and I agree to them.</span></label>
<p><input type="text" name="name" placeholder="Your full name" autocomplete="name" required></p>
<p class="muted" style="margin:0 0 6px">Sign with your finger or mouse:</p>
<canvas class="pad" id="pad"></canvas><input type="hidden" name="image" id="image">
<div class="row"><button class="btn" id="go" disabled>Sign the agreement</button><button type="button" class="btn ghost" id="clear">Clear</button></div>
</form>
<script>(()=>{const c=document.getElementById('pad'),x=c.getContext('2d');let drawn=false,down=false;
const fit=()=>{const r=c.getBoundingClientRect(),k=devicePixelRatio||1;c.width=r.width*k;c.height=r.height*k;x.scale(k,k);x.lineWidth=2.2;x.lineCap='round';x.strokeStyle='#111'};fit();
const p=e=>{const r=c.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
const go=document.getElementById('go'),f=document.getElementById('sign');const ready=()=>{go.disabled=!(drawn&&f.checkValidity())};f.addEventListener('input',ready);f.addEventListener('change',ready);
c.addEventListener('pointerdown',e=>{down=true;c.setPointerCapture(e.pointerId);x.beginPath();x.moveTo(...p(e))});
c.addEventListener('pointermove',e=>{if(!down)return;x.lineTo(...p(e));x.stroke();drawn=true});
c.addEventListener('pointerup',()=>{down=false;ready()});
document.getElementById('clear').onclick=()=>{x.clearRect(0,0,c.width,c.height);drawn=false;ready()};
f.addEventListener('submit',()=>{document.getElementById('image').value=c.toDataURL('image/png');go.disabled=true;go.textContent='Signing\u2026'});})();</script>`;
  const body = `${flash ? `<p class="ok">${esc2(flash)}</p>` : ""}
<h1>${esc2(j.project)}</h1><p class="muted">Prepared for ${esc2(clientName(j))}${j.client.address ? ` \xB7 ${esc2(j.client.address)}` : ""}</p>
${visits.length ? `<section class="card"><h2>Coming up</h2>${visits.map((v) => `<p><b>${esc2(apptLabel[v.kind])}</b> \xB7 ${esc2(whenEastern(v.start))}${v.location ? `<br><span class="muted">${esc2(v.location)}</span>` : ""}${v.clientNote ? `<br>${esc2(v.clientNote)}` : ""}</p><p><a class="btn ghost" href="${base}/visit/${esc2(v.id)}.ics">Add to my calendar</a></p>`).join("")}</section>` : ""}
${showroomHtml(j, base, void 0, selWhy)}
${shots}${draftCard}
${build}${mats}${price}
<section class="card"><h2>Terms and conditions</h2>${termsOf(j, shop) ? `<details><summary>Read the terms</summary>${termsHtml(termsOf(j, shop), j.signature?.at)}</details>` : '<p class="muted">Terms are attached to the agreement.</p>'}${termsDoc ? `<p><a href="${base}/doc/${esc2(termsDoc.id)}" target="_blank" rel="noopener">${esc2(termsDoc.title)} (PDF)</a></p>` : ""}</section>
${docs.length ? `<section class="card"><h2>Licenses and insurance</h2><ul class="docs">${docs.map((d) => `<li><a href="${base}/doc/${esc2(d.id)}" target="_blank" rel="noopener">${esc2(d.title)}</a>${d.expires ? `<span class="muted">valid through ${esc2((/* @__PURE__ */ new Date(`${d.expires}T12:00:00Z`)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }))}</span>` : ""}</li>`).join("")}</ul></section>` : ""}
${shop.about ? `<section class="card"><h2>About CJC Custom Carpentry</h2>${paras2(shop.about)}</section>` : ""}
<section class="card" id="signing"><h2>${s ? "Signed" : "Sign the agreement"}</h2>${signBlock}</section>
${changeOrdersBlock(j, base)}
${s && !j.cancelled ? `<section class="card"><h2>Your drawings</h2>${j.drawings ? `<p>Version ${j.drawings.version} is ready for your review (${esc2(longDate(easternYmd(j.drawings.publishedAt)))}).</p><p class="row"><a class="btn" href="${base}/drawings">Review the drawings</a>${j.model ? ` <a class="btn ghost" href="${base}/model">Look around in 3D</a>` : ""}</p>` : '<p class="muted">Your detailed drawings come next, with every size, for you to review and approve here.</p>'}</section>` : ""}
${commentsBlock(j, base, "proposal", s ? "Questions about your project? Write here and Cody will answer on this page." : "Questions about the proposal, or something you\u2019d like changed? Write here and Cody will answer on this page.", sent)}`;
  return shell(`${j.project} \xB7 CJC Custom Carpentry`, body, shop, esc2(clientName(j)));
}
function agreementPage(j, shop) {
  const html2 = j.proposal.agreementHtml;
  const style = (html2.match(/<style[^>]*>([\s\S]*?)<\/style>/i)?.[1] ?? "").replace(/body\s*\{[^}]*\}/, "");
  const inner = html2.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html2;
  const s = j.signature;
  const signed = s ? `<section style="page-break-before:always"><h2>Electronic signature</h2>
<p>Signed by <b>${esc2(s.name)}</b> on ${esc2(new Date(s.at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "long", timeStyle: "short" }))} (Eastern), from ${esc2(s.ip)}.</p>
${s.total != null ? `<p>${j.proposal.options?.length ? `<b>Options chosen:</b> ${(j.proposal.options ?? []).filter((o) => s.options?.includes(o.id)).map((o) => `${esc2(o.label)} (+${money2(o.price)})`).join("; ") || "none"}.<br>` : ""}${s.payBy ? `<b>Paying ${s.payBy === "check" ? `by check or bank transfer (${+((j.proposal.pay?.discount ?? 0) * 100).toFixed(1)}% off the listed price)` : "by card, at the listed price"}.</b><br>` : ""}<b>Total project investment: ${money2(s.total)}</b>; deposit ${money2(s.deposit ?? 0)}, balance ${money2(s.total - (s.deposit ?? 0))} on completion.</p>` : ""}
<p><img src="${esc2(s.image)}" alt="Signature of ${esc2(s.name)}" style="max-width:360px;border-bottom:1px solid #111"></p>
<p class="muted" style="font-size:12px">The signer agreed to sign electronically and confirmed reading the Project Scope of Work, Purchase Agreement and Terms and Conditions. Document fingerprint (SHA-256) ${esc2(s.hash.slice(0, 32))}, version ${s.version}.</p>
</section>` : '<p class="muted">Not signed yet.</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc2(j.project)} agreement</title><style>body{font:11pt/1.45 Georgia,serif;max-width:7.5in;margin:.5in auto;padding:0 16px;color:#111}${style}${noticeCss}
.terms p{font-size:10pt}</style></head><body>${inner}
${termsOf(j, shop) ? `<section class="terms" style="page-break-before:always"><h2>Terms and Conditions</h2>${termsHtml(termsOf(j, shop), s?.at, shop.company[0] || void 0, shop.company[1] || "")}</section>` : s ? noticeOfCancellation(easternYmd(s.at), shop.company[0] || "CJC Custom Carpentry LLC", shop.company[1] || "") : ""}
${signed}${(j.changeOrders ?? []).some((c) => c.signature && !c.voided) ? `<section><h2>Approved change orders</h2>${(j.changeOrders ?? []).filter((c) => c.signature && !c.voided).map((c) => `<p><b>${c.number}. ${esc2(c.title)}</b>: ${signedMoney(c.amount)}, approved by ${esc2(c.signature.name)} on ${esc2(longDate(easternYmd(c.signature.at)))}.</p>`).join("")}<p><b>Contract total with approved changes: ${money2(signedTotals(j).total + (j.changeOrders ?? []).filter((c) => c.signature && !c.voided).reduce((t, c) => t + c.amount, 0))}</b></p></section>` : ""}</body></html>`;
}
function commentsBlock(j, base, about, intro, sent = false) {
  const all = (j.comments ?? []).filter((c) => about === "drawings" ? c.about.startsWith("drawings") : about === "model" ? c.about.startsWith("model") : !c.about.startsWith("drawings") && !c.about.startsWith("model"));
  const when = (t) => new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const answered = (i) => all.slice(i + 1).some((c) => c.from === "shop");
  const status2 = (c, i) => c.from === "client" ? `<div class="state">${answered(i) ? "\u2713 Answered below" : "\u2713 Sent to Cody \xB7 waiting for an answer"}</div>` : "";
  const asked = all.some((c) => c.from === "client");
  const form = `<form method="post" action="${base}/comment">
${about === "drawings" ? `<p><input type="text" name="sheet" placeholder="Which sheet or cabinet (optional)" oninput="this.form.about.value=this.value?'drawings: '+this.value:'drawings'"></p>` : ""}
<input type="hidden" name="about" value="${esc2(about)}">
<p><textarea name="text" rows="4" required maxlength="2000" placeholder="Write a question or a change you'd like"></textarea></p>
<div class="row"><button class="btn">${asked ? "Send this question" : "Send to CJC Custom Carpentry"}</button></div></form>`;
  return `<section class="card" id="comments"><h2>Questions and changes</h2><p class="muted">${esc2(intro)}</p>
${sent ? '<div class="ok sent">Your question was sent to Cody. The answer will show up right here on this page.</div>' : ""}
${all.map((c, i) => `<div class="msg ${c.from}" id="c-${esc2(c.id)}"><div class="who">${c.mark ? `<a class="pin" href="#sheet-${c.mark.sheet}">${(j.comments ?? []).filter((x) => x.mark).indexOf(c) + 1}</a> ` : c.pin ? `<a class="pin" href="#view" data-pin="${esc2(c.id)}">${(j.comments ?? []).filter((x) => x.pin).indexOf(c) + 1}</a> ` : ""}${esc2(c.from === "shop" ? `${c.name} answered` : c.name)} \xB7 ${esc2(when(c.at))}${c.about !== "proposal" && c.about !== "drawings" && c.about !== "model" ? ` \xB7 ${esc2(c.about.replace(/^(drawings|model):\s*/, ""))}` : ""}</div>${paras2(c.text)}${status2(c, i)}</div>`).join("")}
${asked ? `<details class="more"><summary class="btn ghost">Ask another question</summary>${form}</details>` : form}</section>`;
}
function drawingsPage(j, shop, token, doc, sent = false, split = null, why = "") {
  const base = `/p/${token}`;
  const d = j.drawings;
  const top = `<p><a href="${base}">\u2190 Back to your project</a></p>
<h1>${esc2(d.title)}</h1><p class="muted">${esc2(j.project)} \xB7 version ${d.version}, ${esc2(longDate(easternYmd(d.publishedAt)))}</p>${isDraft(j) ? `<p class="warn"><b>Draft for discussion.</b> This is a working design for us to talk through: nothing is final, and the price comes once the layout is settled. Mark anything you\u2019d like changed.</p>` : ""}
<p class="row"><a class="btn ghost" href="${base}/drawings?print" target="_blank" rel="noopener">Open full size to zoom, print or save</a></p>${approveCard(j, base, why)}`;
  if (!split?.sheets.length) {
    return shell(`${d.title} \xB7 ${j.project}`, `${top}<section class="card"><iframe class="doc dwgs" title="Drawings" sandbox srcdoc="${esc2(doc)}"></iframe></section>
${commentsBlock(j, base, "drawings", "Questions or changes about the drawings. Say which sheet.", sent)}`, shop, esc2(clientName(j)));
  }
  const marked = (j.comments ?? []).filter((c) => c.mark);
  const markHtml = (i) => marked.map((c, k) => c.mark.sheet === i ? `<a class="mk ${c.from}" href="#c-${esc2(c.id)}" title="${esc2(c.text.slice(0, 80))}" style="left:${c.mark.x * 100}%;top:${c.mark.y * 100}%;width:${c.mark.w * 100}%;height:${c.mark.h * 100}%"><span class="n">${k + 1}</span></a>` : "").join("");
  const img = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/^<svg([^>]*)>/, `<svg$1><style>${split.css}</style>`))}`;
  const sheets = split.sheets.map((sh, i) => `<section class="card sheet" id="sheet-${i}" data-i="${i}" data-label="${esc2(`${sh.number} ${sh.title}`.trim())}">
<div class="sheet-head"><b>${esc2(sh.number)}</b> ${esc2(sh.title)}<button type="button" class="link big-btn">Enlarge</button></div>
<div class="sheet-scroll"><div class="sheet-box"><img src="${img(sh.svg)}" alt="Sheet ${esc2(sh.number)}: ${esc2(sh.title)}"><div class="layer">${markHtml(i)}</div></div></div>
<p class="row"><button type="button" class="btn ghost mark-btn">Mark a change on this sheet</button></p></section>`).join("");
  const how = `<section class="card"><h2>How to review</h2>
<p class="tip"><b>Tip:</b> drawings are easiest to read on a laptop or computer. On a phone, turn it sideways and use <b>Enlarge</b>.</p>
<ol class="items">
<li>Look over each sheet below. Tap <b>Enlarge</b> to see a sheet bigger, then scroll sideways to move around.</li>
<li>Want something changed? Tap the button <b>Mark a change on this sheet</b> under that sheet.</li>
<li>Then on the sheet, either <b>tap the spot</b> once, <b>OR</b> <b>draw a circle around it</b> with your finger (or mouse).</li>
<li>A box opens at the bottom of the screen. Type what you\u2019d like changed and tap <b>Send to Cody</b>.</li>
<li>Your mark stays on the sheet with a number, and Cody\u2019s answer shows up on this page.</li></ol></section>`;
  const dialog = `<form id="markform" class="markform" method="post" action="${base}/comment" hidden>
<p class="muted" id="mf-where"></p>
<input type="hidden" name="about" id="mf-about" value="drawings"><input type="hidden" name="sheet_i" id="mf-i">
<input type="hidden" name="mx" id="mf-x"><input type="hidden" name="my" id="mf-y"><input type="hidden" name="mw" id="mf-w"><input type="hidden" name="mh" id="mf-h">
<textarea name="text" rows="3" required maxlength="2000" placeholder="What would you like changed here?"></textarea>
<div class="row"><button class="btn">Send to Cody</button><button type="button" class="btn ghost" id="mf-cancel">Cancel</button></div></form>`;
  const script = `<script>(()=>{let on=null,start=null,temp=null;const f=document.getElementById('markform');
const off=()=>{if(on){on.classList.remove('marking');on.querySelector('.mark-btn').textContent='Mark a change on this sheet'}on=null};
const clear=()=>{if(temp){temp.remove();temp=null}f.hidden=true};
document.querySelectorAll('.sheet').forEach(sh=>{const layer=sh.querySelector('.layer'),btn=sh.querySelector('.mark-btn');
sh.querySelector('.big-btn').onclick=e=>{sh.classList.toggle('big');e.target.textContent=sh.classList.contains('big')?'Fit to screen':'Enlarge'};
btn.onclick=()=>{if(on===sh){off();clear();return}off();clear();on=sh;sh.classList.add('marking');btn.textContent='Now tap the spot OR draw a circle on the sheet \xB7 tap here to cancel'};
const pt=e=>{const r=layer.getBoundingClientRect();return[Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))]};
const draw=(a,b)=>{const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.abs(a[0]-b[0]),h=Math.abs(a[1]-b[1]);return[x,y,w,h]};
const put=([x,y,w,h])=>{if(!temp){temp=document.createElement('div');temp.className='mk new';layer.appendChild(temp)}Object.assign(temp.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'})};
layer.addEventListener('pointerdown',e=>{if(on!==sh)return;e.preventDefault();clear();layer.setPointerCapture(e.pointerId);start=pt(e)});
layer.addEventListener('pointermove',e=>{if(on!==sh||!start)return;put(draw(start,pt(e)))});
layer.addEventListener('pointerup',e=>{if(on!==sh||!start)return;let m=draw(start,pt(e));start=null;
if(m[2]<0.02&&m[3]<0.02){const r=layer.getBoundingClientRect(),s=0.035,sy=s*r.width/r.height;m=[Math.max(0,m[0]-s/2),Math.max(0,m[1]-sy/2),s,sy]}
put(m);const ids=['x','y','w','h'];ids.forEach((k,i)=>document.getElementById('mf-'+k).value=m[i].toFixed(4));
document.getElementById('mf-i').value=sh.dataset.i;document.getElementById('mf-about').value='drawings: '+sh.dataset.label;
document.getElementById('mf-where').textContent='Your mark on '+sh.dataset.label;f.hidden=false;f.querySelector('textarea').focus();off()});});
document.getElementById('mf-cancel').onclick=()=>{clear()};
f.addEventListener('submit',()=>{f.querySelector('button').disabled=true;f.querySelector('button').textContent='Sending\u2026'});})();</script>`;
  const body = `${top}${sent ? '<div class="ok sent">Your note was sent to Cody, with the spot you marked. The answer will show up on this page.</div>' : ""}${how}${sheets}
${commentsBlock(j, base, "drawings", "Your notes on the drawings, and Cody\u2019s answers. Numbers match the marks on the sheets.", false)}${dialog}${script}`;
  return shell(`${d.title} \xB7 ${j.project}`, body, shop, esc2(clientName(j)));
}
function modelPage(j, shop, token, sent = false) {
  const base = `/p/${token}`;
  const pins = (j.comments ?? []).filter((c) => c.pin).map((c, i) => ({ id: c.id, n: i + 1, p: c.pin, from: c.from, text: c.text.slice(0, 80) }));
  const top = `<p><a href="${base}">\u2190 Back to your project</a> \xB7 <a href="${base}/drawings">Drawings</a></p>
<h1>Your project in 3D</h1><p class="muted">${esc2(j.project)} \xB7 version ${j.model.version}, ${esc2(longDate(easternYmd(j.model.publishedAt)))}</p>${isDraft(j) ? `<p class="warn"><b>Draft for discussion.</b> This is a working design for us to talk through: nothing is final, and the price comes once the layout is settled. Mark anything you\u2019d like changed.</p>` : ""}`;
  const how = `<section class="card"><h2>How to use it</h2><ol class="items">
<li><b>Stand in the room</b> puts you inside it at eye height: drag to look around, tap the floor to walk there, tap a cabinet to walk up to it.</li>
<li><b>Turn</b> the room by dragging with one finger (or the mouse). <b>Zoom</b> by pinching (or scrolling). <b>Slide</b> it with two fingers (or right-drag).</li>
<li>Want something changed? Tap <b>Mark a change</b>, then tap the spot on the model.</li>
<li>A box opens: type what you\u2019d like changed and tap <b>Send to Cody</b>. A numbered pin stays on that spot, and Cody\u2019s answer shows up below.</li></ol></section>`;
  const view = `<section class="card m3d" id="view"><div class="m3d-bar"><button type="button" class="btn" id="m-walk" disabled>Stand in the room</button><button type="button" class="btn ghost" id="m-mark">Mark a change</button><button type="button" class="btn ghost" id="m-reset">Reset view</button><span class="m3d-rooms" id="m-rooms"></span><span class="muted" id="m-msg">Loading the model\u2026</span></div>
<div class="m3d-box" id="m-box"><canvas id="m-canvas"></canvas><div id="m-pins"></div><div class="m3d-walk" id="m-hint" hidden><span>Drag to look around \xB7 tap the floor to walk there \xB7 tap a cabinet to walk up to it</span><button type="button" class="btn ghost" id="m-turn">Turn around</button></div></div></section>`;
  const opts = `<section class="card" id="m-opts" hidden><h2>Try your options</h2><p class="muted">Tap a choice and the 3D changes to show it. When you like what you see, send your picks to Cody; he\u2019ll confirm them and any change in price before anything is ordered.</p><div id="m-opt-rows"></div>
<form id="pickform" method="post" action="${base}/comment"><input type="hidden" name="about" value="model"><input type="hidden" name="picks" id="pk-json"><input type="hidden" name="text" id="pk-text">
<p class="muted" id="pk-sum"></p><textarea id="pk-note" rows="2" maxlength="1500" placeholder="Anything to add? (optional)"></textarea><div class="row"><button class="btn" id="pk-send" disabled>Send my picks to Cody</button></div></form></section>`;
  const dialog = `<form id="markform" class="markform" method="post" action="${base}/comment" hidden>
<p class="muted">Your pin on the 3D model</p>
<input type="hidden" name="about" value="model"><input type="hidden" name="px" id="mf-x"><input type="hidden" name="py" id="mf-y"><input type="hidden" name="pz" id="mf-z">
<textarea name="text" rows="3" required maxlength="2000" placeholder="What would you like changed here?"></textarea>
<div class="row"><button class="btn">Send to Cody</button><button type="button" class="btn ghost" id="mf-cancel">Cancel</button></div></form>`;
  const css3 = `<style>.m3d-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}.m3d-box{position:relative;height:min(70vh,640px);border-radius:8px;overflow:hidden;background:#f3f1ec;touch-action:none}.m3d-box canvas{display:block;width:100%;height:100%}.m3d.marking .m3d-box{outline:3px solid var(--accent);cursor:crosshair}#m-pins{position:absolute;inset:0;pointer-events:none}.p3{position:absolute;transform:translate(-50%,-100%);pointer-events:auto;min-width:24px;height:24px;border-radius:12px 12px 12px 2px;background:#c2410c;color:#fff;font:700 13px/24px system-ui;text-align:center;padding:0 6px;text-decoration:none;box-shadow:0 1px 4px rgba(0,0,0,.35)}.p3.shop{background:var(--accent)}.p3.new{background:#2563eb}.m3d-rooms{display:flex;gap:6px;flex-wrap:wrap}.m3d-rooms .btn.on{background:var(--accent);color:#fff;border-color:var(--accent)}.m3d-walk{position:absolute;left:8px;right:8px;bottom:8px;display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:rgba(255,255,255,.88);border-radius:8px;padding:6px 10px;font-size:13px;pointer-events:auto}.m3d-walk[hidden]{display:none}.m3d-walk .btn{padding:4px 10px}.opt-row{margin:10px 0}.opt-row h3{font-size:14px;margin:0 0 6px}.opt-row .chips{display:flex;gap:6px;flex-wrap:wrap}.opt{display:flex;align-items:center;gap:6px;border:1px solid #d6d3cc;background:#fff;border-radius:18px;padding:5px 12px;font:inherit;font-size:14px;cursor:pointer}.opt.on{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent) inset}.opt i{width:18px;height:18px;border-radius:50%;border:1px solid rgba(0,0,0,.2);display:inline-block}#pk-note{width:100%;margin:6px 0}</style>`;
  const script = `<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {OrbitControls} from 'three/addons/controls/OrbitControls.js';import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const pins=${JSON.stringify(pins).replace(/</g, "\\u003c")};
const box=document.getElementById('m-box'),cv=document.getElementById('m-canvas'),msg=document.getElementById('m-msg'),layer=document.getElementById('m-pins'),sec=document.getElementById('view'),f=document.getElementById('markform');
const r=new THREE.WebGLRenderer({canvas:cv,antialias:true});r.setPixelRatio(Math.min(2,devicePixelRatio));r.toneMapping=THREE.NeutralToneMapping;r.toneMappingExposure=0.95;
const scene=new THREE.Scene();scene.background=new THREE.Color('#f3f1ec');
// Soft light from all around, as in a lit room (and something for paint and hardware to reflect), with a key light for shape
const pm=new THREE.PMREMGenerator(r);scene.environment=pm.fromScene(new RoomEnvironment(),0.04).texture;scene.environmentIntensity=0.55;
scene.add(new THREE.HemisphereLight('#ffffff','#b9b2a6',0.6));const sun=new THREE.DirectionalLight('#ffffff',1.3);sun.position.set(1,2,1.5);scene.add(sun);const fill=new THREE.DirectionalLight('#ffffff',0.4);fill.position.set(-1,1,-1);scene.add(fill);
const cam=new THREE.PerspectiveCamera(42,1,1,20000);const ctl=new OrbitControls(cam,cv);ctl.enableDamping=true;ctl.screenSpacePanning=true;
let home=null,model=null,facing=[],ceils=[],rooms=[],shown=null,sb=null;
const size=()=>{const w=box.clientWidth,h=box.clientHeight;r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()};addEventListener('resize',size);size();
const reset=()=>{if(!home)return;cam.position.copy(home.pos);ctl.target.copy(home.target);ctl.update()};
new GLTFLoader().load('${base}/model.glb',g=>{model=g.scene;scene.add(model);model.updateMatrixWorld(true);
// The walls cut away like in Cabinet Studio: a wall's trim and the ceiling hide when they're between the camera and the room
model.traverse(o=>{if(o.isMesh&&o.material&&o.material.metalness>=0.4){o.material.envMap=scene.environment;o.material.envMapIntensity=3;o.material.needsUpdate=true}if(/^cjc-facing/.test(o.name))facing.push(o);else if(/^cjc-ceiling/.test(o.name))ceils.push({o,y:new THREE.Box3().setFromObject(o).min.y})});const frame=o=>{const b=new THREE.Box3().setFromObject(o),c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3());const d=Math.max(s.x,s.z);home={target:new THREE.Vector3(c.x,Math.min(c.y,40),c.z),pos:new THREE.Vector3(c.x+d*0.55,c.y+s.y*0.9,c.z+d*1.15)};reset()};
// A job with more than one room comes as one group per room: a button for each shows that room alone
setupOptions(g.scene.userData.cjcChoices);rooms=model.children.filter(o=>o.userData&&o.userData.cjcRoom);const bar=document.getElementById('m-rooms');
const show=i=>{shown=i<0?null:rooms[i];rooms.forEach((o,k)=>{o.visible=i<0||k===i});[...bar.children].forEach((x,k)=>x.classList.toggle('on',k===(i<0?rooms.length:i)));sb=shown?new THREE.Box3().setFromObject(shown).expandByScalar(6):null;frame(shown||model);if(W.on)enter()};
if(rooms.length>1){rooms.forEach((o,i)=>{const bt=document.createElement('button');bt.type='button';bt.className='btn ghost';bt.textContent=o.userData.cjcRoom;bt.onclick=()=>show(i);bar.appendChild(bt)});const all=document.createElement('button');all.type='button';all.className='btn ghost';all.textContent='All rooms';all.onclick=()=>show(-1);bar.appendChild(all);show(0)}else frame(model);wb.disabled=false;msg.textContent=pins.length?pins.length+' note'+(pins.length>1?'s':'')+' pinned':'';},undefined,()=>{msg.textContent='The model didn\u2019t load. Reload the page to try again.'});
const v=new THREE.Vector3();const tags=pins.map(p=>{const a=document.createElement('a');a.className='p3 '+p.from;a.textContent=p.n;a.href='#c-'+p.id;a.title=p.text;layer.appendChild(a);return{el:a,p:new THREE.Vector3(...p.p)}});
let pending=null;const inShown=p=>!sb||sb.containsPoint(p);const place=(t)=>{v.copy(t.p).project(cam);const vis=v.z<1&&v.z>-1&&inShown(t.p);t.el.style.display=vis?'':'none';t.el.style.left=((v.x+1)/2*box.clientWidth)+'px';t.el.style.top=((1-v.y)/2*box.clientHeight)+'px'};
// Stand in the room: the camera at eye height inside the room, turned by dragging, moved by tapping
const W={on:false,yaw:0,pitch:0,fov:68,p:new THREE.Vector3(),anim:null,R:null,keys:new Set()};const EYE=62;
const wb=document.getElementById('m-walk'),hint=document.getElementById('m-hint');
const roomRect=()=>{const root=shown||(rooms.length?rooms[0]:model);const b=new THREE.Box3();root.updateMatrixWorld(true);root.traverse(o=>{if(/^cjc-ceiling/.test(o.name))b.expandByObject(o)});if(b.isEmpty())b.setFromObject(root);return{x0:b.min.x,x1:b.max.x,z0:b.min.z,z1:b.max.z}};
const clampXZ=v=>{const R=W.R,m=14;v.x=Math.min(Math.max(v.x,R.x0+m),R.x1-m);v.z=Math.min(Math.max(v.z,R.z0+m),R.z1-m);v.y=EYE;return v};
const aim=()=>{const c=Math.cos(W.pitch);cam.position.copy(W.p);cam.lookAt(W.p.x+Math.sin(W.yaw)*c,W.p.y+Math.sin(W.pitch),W.p.z-Math.cos(W.yaw)*c)};
const setFov=v=>{W.fov=Math.min(80,Math.max(30,v));cam.fov=W.fov;cam.updateProjectionMatrix()};
function enter(){if(!model)return;W.R=roomRect();const R=W.R,root=shown||(rooms.length?rooms[0]:model);
// Face the wall with the most cabinetry, from about a third of the room back
const face=root.userData.cjcFace||model.userData.cjcFace||'back',Wd=R.x1-R.x0,Dp=R.z1-R.z0,bk=L=>L-Math.min(40,L/3);
const st={back:[R.x0+Wd/2,R.z0+bk(Dp),0],front:[R.x0+Wd/2,R.z1-bk(Dp),Math.PI],left:[R.x0+bk(Wd),R.z0+Dp/2,-Math.PI/2],right:[R.x1-bk(Wd),R.z0+Dp/2,Math.PI/2]}[face]||[R.x0+Wd/2,R.z0+bk(Dp),0];
W.p.set(st[0],EYE,st[1]);clampXZ(W.p);W.yaw=st[2];W.pitch=-0.04;W.anim=null;W.on=true;ctl.enabled=false;cam.near=1;setFov(68);aim();wb.textContent='Back to the overview';hint.hidden=false}
function leave(){W.on=false;W.anim=null;ctl.enabled=true;cam.fov=42;cam.updateProjectionMatrix();wb.textContent='Stand in the room';hint.hidden=true;reset()}
const turnTo=(y)=>{let d=y-W.yaw;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return W.yaw+d};
// Stop three feet short of anything in the way (a cabinet, a wall), checked at knee and chest height
const vis3=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true};
const clear=(to)=>{const d=new THREE.Vector3(to.x-W.p.x,0,to.z-W.p.z),len=d.length();if(len<1)return to;d.divideScalar(len);let reach=len+36;
for(const h of [20,50]){const rc=new THREE.Raycaster(new THREE.Vector3(W.p.x,h,W.p.z),d,0,reach);const hit=rc.intersectObject(model,true).find(x=>x.object.isMesh&&vis3(x.object));if(hit)reach=Math.min(reach,hit.distance)}
const go2=Math.max(0,Math.min(len,reach-36));return clampXZ(new THREE.Vector3(W.p.x+d.x*go2,EYE,W.p.z+d.z*go2))};
const go=(to,yaw)=>{to=clear(to);const dist=W.p.distanceTo(to);W.anim={from:W.p.clone(),to,y0:W.yaw,y1:yaw==null?W.yaw:turnTo(yaw),t0:performance.now(),dur:Math.min(1600,Math.max(450,dist*7))}};
function walkStep(){if(W.anim){const a=W.anim,t=Math.min(1,(performance.now()-a.t0)/a.dur),e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;W.p.lerpVectors(a.from,a.to,e);W.yaw=a.y0+(a.y1-a.y0)*e;if(t>=1)W.anim=null}
if(W.keys.size){const k=W.keys,sp=2.2,fw=(k.has('ArrowUp')||k.has('w')?1:0)-(k.has('ArrowDown')||k.has('s')?1:0),st=(k.has('d')?1:0)-(k.has('a')?1:0);W.yaw+=((k.has('ArrowRight')||k.has('e')?1:0)-(k.has('ArrowLeft')||k.has('q')?1:0))*0.03;
W.p.x+=(Math.sin(W.yaw)*fw+Math.cos(W.yaw)*st)*sp;W.p.z+=(-Math.cos(W.yaw)*fw+Math.sin(W.yaw)*st)*sp;clampXZ(W.p)}aim()}
wb.onclick=()=>W.on?leave():enter();document.getElementById('m-turn').onclick=()=>{if(W.on)go(W.p.clone(),W.yaw+Math.PI)};
addEventListener('keydown',e=>{if(!W.on||/INPUT|TEXTAREA/.test(document.activeElement&&document.activeElement.tagName||''))return;const k=e.key.length===1?e.key.toLowerCase():e.key;if(/^(Arrow(Up|Down|Left|Right)|[wasdqe])$/.test(k)){W.keys.add(k);W.anim=null;e.preventDefault()}});
addEventListener('keyup',e=>{W.keys.delete(e.key.length===1?e.key.toLowerCase():e.key)});addEventListener('blur',()=>W.keys.clear());
// Drag to look (the view follows the finger, like a street photo), pinch or scroll to zoom
const pts=new Map();let pinch=0;
cv.addEventListener('pointerdown',e=>{if(!W.on)return;pts.set(e.pointerId,[e.clientX,e.clientY]);cv.setPointerCapture(e.pointerId);if(pts.size===2){const [a,b]=[...pts.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1])}});
cv.addEventListener('pointermove',e=>{if(!W.on||!pts.has(e.pointerId))return;const q=pts.get(e.pointerId);if(pts.size===1){W.anim=null;W.yaw-=(e.clientX-q[0])*0.0038*(W.fov/62);W.pitch=Math.min(1.15,Math.max(-1.15,W.pitch+(e.clientY-q[1])*0.0038*(W.fov/62)))}pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size===2){const [a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)setFov(W.fov*pinch/d);pinch=d}});
const lift=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch=0};cv.addEventListener('pointercancel',lift);
cv.addEventListener('wheel',e=>{if(!W.on)return;e.preventDefault();setFov(W.fov+e.deltaY*0.03)},{passive:false});
// Tap to walk: on the floor, to that spot; on a cabinet or wall, up to about three feet from it, facing it
const walkTap=(e)=>{const rc=cv.getBoundingClientRect(),m=new THREE.Vector2((e.clientX-rc.left)/rc.width*2-1,-((e.clientY-rc.top)/rc.height)*2+1);const ray=new THREE.Raycaster();ray.setFromCamera(m,cam);const vis=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true};const hit=ray.intersectObject(model,true).find(h=>h.object.isMesh&&vis(h.object));if(!hit)return;
const n=hit.face?hit.face.normal.clone().transformDirection(hit.object.matrixWorld):new THREE.Vector3(0,1,0);const to=hit.point.clone();
if(n.y>0.7&&hit.point.y<3){go(clampXZ(to))}else{const d=new THREE.Vector3(to.x-W.p.x,0,to.z-W.p.z);const len=d.length();if(len<1)return;d.divideScalar(len);const stand=to.clone().addScaledVector(d,-54);go(clampXZ(stand),Math.atan2(d.x,-d.z))}};
// Options the shop offers: door styles (other styles' fronts ride hidden in the model), paint colors and
// hardware finishes, swapped live; the picks go to Cody as a note
const nm=(o,re)=>re.test(o.name||'');const under=(o,re)=>{for(;o;o=o.parent)if(nm(o,re))return o;return null};
function setupOptions(CH){if(!CH||!model)return;const rowsEl=document.getElementById('m-opt-rows'),card=document.getElementById('m-opts');
const RS=/^cjc-style:?([a-z0-9-]+?)(_\\d+)?$/i,RD=/^cjc-m:?door(_\\d+)?$/,RP=/^cjc-m:?(door|faceframe|toeSkin)(_\\d+)?$/,RPG=/^cjc-paint(_\\d+)?$/,RH=/^cjc-hw(_\\d+)?$/;
const styles={},base=[],paint=new Set(),hw=new Set();
model.traverse(o=>{const m=RS.exec(o.name||'');if(m&&!under(o.parent,RS)){(styles[m[1]]=styles[m[1]]||[]).push(o);o.visible=false}});
model.traverse(o=>{if(!o.isMesh)return;const inStyle=under(o,RS);if(nm(o,RD)&&!inStyle)base.push(o);if((nm(o,RP)||under(o,RPG))&&o.material&&!o.material.map)paint.add(o.material);if(under(o,RH)&&o.material)hw.add(o.material)});
const pick={};const now=CH.now||{};
const setDoor=d=>{const cur=d.id===now.door;base.forEach(o=>o.visible=cur);Object.keys(styles).forEach(k=>styles[k].forEach(o=>o.visible=!cur&&k===d.id));applyPaint(pick.paint||now.paint)};
const P0=now.paint?new THREE.Color(now.paint.hex):null;
// New paint keeps each part's shading: its color over the drawn paint, times the new paint
function applyPaint(p){if(!p||!P0)return;const c=new THREE.Color(p.hex);model.traverse(o=>{if(o.isMesh&&o.material&&!o.material.map&&(nm(o,RP)||under(o,RPG)))paint.add(o.material)});paint.forEach(m=>{const u=m.userData.cjc0||(m.userData.cjc0=m.color.clone());m.color.setRGB(c.r*u.r/Math.max(.001,P0.r),c.g*u.g/Math.max(.001,P0.g),c.b*u.b/Math.max(.001,P0.b))})}
const setHw=h=>{hw.forEach(m=>{m.color.set(h.color);m.metalness=h.metalness;m.roughness=h.roughness})};
const sum=document.getElementById('pk-sum'),send=document.getElementById('pk-send');
const describe=()=>{const parts=[];if(pick.door)parts.push('Door style: '+pick.door.name);if(pick.paint)parts.push('Paint: '+pick.paint.name);if(pick.hardware)parts.push('Hardware: '+pick.hardware.label);sum.textContent=parts.length?'Your picks: '+parts.join(' \xB7 '):'Nothing changed yet.';send.disabled=!parts.length};
const row=(title,items,label,swatch,isNow,choose)=>{if(!items||items.length<2)return;const r=document.createElement('div');r.className='opt-row';const h=document.createElement('h3');h.textContent=title;r.appendChild(h);const chips=document.createElement('div');chips.className='chips';r.appendChild(chips);
items.forEach(it=>{const b=document.createElement('button');b.type='button';b.className='opt'+(isNow(it)?' on':'');if(swatch){const i=document.createElement('i');i.style.background=swatch(it);b.appendChild(i)}b.appendChild(document.createTextNode(label(it)+(isNow(it)?' (as drawn)':'')));b.onclick=()=>{[...chips.children].forEach(x=>x.classList.remove('on'));b.classList.add('on');choose(it);describe()};chips.appendChild(b)});rowsEl.appendChild(r)};
row('Door and drawer-front style',CH.doors,d=>d.name,null,d=>d.id===now.door,d=>{setDoor(d);if(d.id===now.door)delete pick.door;else pick.door={id:d.id,name:d.name}});
row('Paint color',CH.paints,p=>p.name+' ('+p.code+')',p=>p.hex,p=>now.paint&&p.code===now.paint.code,p=>{applyPaint(p);if(now.paint&&p.code===now.paint.code)delete pick.paint;else pick.paint={code:p.code,name:p.name+' ('+p.code+')',hex:p.hex}});
row('Hardware finish',CH.hardware,h=>h.label,h=>h.color,h=>h.v===now.hardware,h=>{setHw(h);if(h.v===now.hardware)delete pick.hardware;else pick.hardware={v:h.v,label:h.label}});
if(!rowsEl.children.length)return;card.hidden=false;describe();
document.getElementById('pickform').addEventListener('submit',e=>{if(send.disabled){e.preventDefault();return}const note=document.getElementById('pk-note').value.trim();document.getElementById('pk-json').value=JSON.stringify(pick);document.getElementById('pk-text').value=sum.textContent.replace(/^Your picks: /,'My picks: ')+(note?'\\n'+note:'');send.disabled=true;send.textContent='Sending\u2026'})}
const cv3=new THREE.Vector3();const cut=()=>{for(const o of facing){cv3.copy(cam.position);o.parent.worldToLocal(cv3);o.visible=cv3.z>0.5}for(const c of ceils)c.o.visible=cam.position.y<c.y};
(function loop(){requestAnimationFrame(loop);if(W.on)walkStep();else ctl.update();cut();r.render(scene,cam);tags.forEach(place);if(pending)place(pending)})();
let marking=false;const mb=document.getElementById('m-mark');const setMark=on=>{marking=on;sec.classList.toggle('marking',on);mb.textContent=on?'Now tap the spot \xB7 tap here to cancel':'Mark a change'};
mb.onclick=()=>setMark(!marking);document.getElementById('m-reset').onclick=()=>W.on?enter():reset();
let down=null;cv.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});
cv.addEventListener('pointerup',e=>{lift(e);if(!model||!down)return;if(Math.hypot(e.clientX-down[0],e.clientY-down[1])>8)return;if(!marking){if(W.on)walkTap(e);return}
const rc=cv.getBoundingClientRect(),m=new THREE.Vector2((e.clientX-rc.left)/rc.width*2-1,-((e.clientY-rc.top)/rc.height)*2+1);const ray=new THREE.Raycaster();ray.setFromCamera(m,cam);const shown=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true};const hit=ray.intersectObject(model,true).find(h=>h.object.isMesh&&shown(h.object));
if(!hit)return;if(pending)pending.el.remove();const a=document.createElement('span');a.className='p3 new';a.textContent='+';layer.appendChild(a);pending={el:a,p:hit.point.clone()};
['x','y','z'].forEach(k=>document.getElementById('mf-'+k).value=hit.point[k].toFixed(2));f.hidden=false;f.querySelector('textarea').focus();setMark(false)});
document.getElementById('mf-cancel').onclick=()=>{f.hidden=true;if(pending){pending.el.remove();pending=null}};
f.addEventListener('submit',()=>{f.querySelector('button').disabled=true;f.querySelector('button').textContent='Sending\u2026'});
</script>`;
  const body = `${css3}${top}${sent ? '<div class="ok sent">Your note was sent to Cody, pinned where you tapped. The answer will show up on this page.</div>' : ""}${how}${view}${opts}
${commentsBlock(j, base, "model", "Your notes on the 3D model, and Cody\u2019s answers. Numbers match the pins.", false)}${dialog}${script}`;
  return shell(`3D \xB7 ${j.project}`, body, shop, esc2(clientName(j)));
}
var simplePage = (title, text2, shop) => shell(title, `<h1>${esc2(title)}</h1><p>${esc2(text2)}</p>`, shop);

// portal/src/dbx.ts
var dbxReady = (env) => Boolean(env.DBX_APP_KEY && env.DBX_APP_SECRET);
var dbxRedirect = (origin) => `${origin}/dropbox/callback`;
var getDbx = async (env) => await env.PORTAL.get("dbx", "json");
var TOKEN_URL = "https://api.dropboxapi.com/oauth2/token";
async function dbxConnectUrl(env, origin) {
  const state = randomToken(18);
  await env.PORTAL.put(`dbxstate:${state}`, JSON.stringify(Date.now() + 10 * 6e4));
  const q = new URLSearchParams({ client_id: env.DBX_APP_KEY, response_type: "code", token_access_type: "offline", redirect_uri: dbxRedirect(origin), state });
  return `https://www.dropbox.com/oauth2/authorize?${q}`;
}
async function tokenCall(env, body) {
  const res = await fetch(TOKEN_URL, { method: "POST", headers: { authorization: `Basic ${btoa(`${env.DBX_APP_KEY}:${env.DBX_APP_SECRET}`)}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Dropbox sign-in failed: ${j.error_description || j.error || res.status}`);
  return j;
}
async function dbxFinish(env, url) {
  const state = url.searchParams.get("state") || "";
  const exp = await env.PORTAL.get(`dbxstate:${state}`, "json");
  await env.PORTAL.delete(`dbxstate:${state}`);
  if (!exp || exp < Date.now()) throw new Error("That connect link expired. Start again from the Dropbox page.");
  if (url.searchParams.get("error")) throw new Error(`Dropbox said: ${url.searchParams.get("error_description") || url.searchParams.get("error")}`);
  const t = await tokenCall(env, { grant_type: "authorization_code", code: url.searchParams.get("code") || "", redirect_uri: dbxRedirect(url.origin) });
  if (!t.refresh_token) throw new Error("Dropbox didn\u2019t give the portal lasting access. Try again.");
  const conn = { refresh: t.refresh_token, access: t.access_token, accessExp: Date.now() + (t.expires_in - 60) * 1e3, connectedAt: Date.now() };
  const acct = await api(conn, "users/get_current_account", null);
  conn.name = acct.name?.display_name;
  conn.email = acct.email;
  conn.rootNs = acct.root_info?.root_namespace_id;
  conn.homeNs = acct.root_info?.home_namespace_id;
  await env.PORTAL.put("dbx", JSON.stringify(conn));
  return conn;
}
var dbxDisconnect = (env) => env.PORTAL.delete("dbx");
async function accessToken(env, conn) {
  if (conn.access && (conn.accessExp ?? 0) > Date.now()) return conn.access;
  const t = await tokenCall(env, { grant_type: "refresh_token", refresh_token: conn.refresh });
  conn.access = t.access_token;
  conn.accessExp = Date.now() + (t.expires_in - 60) * 1e3;
  await env.PORTAL.put("dbx", JSON.stringify(conn));
  return conn.access;
}
var rootHeader = (conn) => conn.rootNs && conn.rootNs !== conn.homeNs ? { "Dropbox-API-Path-Root": JSON.stringify({ ".tag": "root", root: conn.rootNs }) } : {};
async function api(conn, endpoint, body) {
  const res = await fetch(`https://api.dropboxapi.com/2/${endpoint}`, {
    method: "POST",
    headers: { authorization: `Bearer ${conn.access}`, ...body === null ? {} : { "content-type": "application/json" }, ...rootHeader(conn) },
    body: body === null ? void 0 : JSON.stringify(body)
  });
  const text2 = await res.text();
  if (!res.ok) throw new Error(`Dropbox: ${text2.slice(0, 200) || res.status}`);
  return text2 ? JSON.parse(text2) : {};
}
var asciiJson = (v) => JSON.stringify(v).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
async function dbxWhere(env, id) {
  const conn = await getDbx(env);
  if (!conn) throw new Error("Dropbox isn\u2019t connected to the portal yet. Open the portal\u2019s /dropbox page to connect it.");
  await accessToken(env, conn);
  try {
    const m = await api(conn, "files/get_metadata", { path: id });
    return m[".tag"] === "folder" ? m.path_display : null;
  } catch {
    return null;
  }
}
async function dbxFindFolders(env, under, startsWith) {
  const conn = await getDbx(env);
  if (!conn) throw new Error("Dropbox isn\u2019t connected to the portal yet. Open the portal\u2019s /dropbox page to connect it.");
  await accessToken(env, conn);
  const r = await api(conn, "files/search_v2", { query: startsWith, options: { path: under, filename_only: true, file_status: "active", max_results: 50 } });
  const want = startsWith.toLowerCase();
  return (r.matches ?? []).map((m) => m.metadata?.metadata).filter((m) => m?.[".tag"] === "folder" && String(m.name).toLowerCase().startsWith(want)).map((m) => ({ id: m.id, path: m.path_display }));
}
async function dbxUpload(env, folder, name, bytes) {
  const conn = await getDbx(env);
  if (!conn) throw new Error("Dropbox isn\u2019t connected to the portal yet. Open the portal\u2019s /dropbox page to connect it.");
  const token = await accessToken(env, conn);
  const clean = (s) => s.replace(/[\\:*?"<>|]/g, "-").trim();
  const path = `/${folder.split("/").filter(Boolean).map(clean).join("/")}/${clean(name)}`;
  const res = await fetch("https://content.dropboxapi.com/2/files/upload", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "Dropbox-API-Arg": asciiJson({ path, mode: "add", autorename: true, mute: true }), ...rootHeader(conn) },
    body: bytes
  });
  const text2 = await res.text();
  if (!res.ok) throw new Error(`Dropbox didn\u2019t take the file: ${text2.slice(0, 200) || res.status}`);
  const j = JSON.parse(text2);
  return { path: j.path_display, size: j.size };
}
async function dbxChunk(env, a) {
  const conn = await getDbx(env);
  if (!conn) throw new Error("Dropbox isn\u2019t connected to the portal yet. Open the portal\u2019s /dropbox page to connect it.");
  const token = await accessToken(env, conn);
  const call = async (endpoint, arg) => {
    const res = await fetch(`https://content.dropboxapi.com/2/files/${endpoint}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "Dropbox-API-Arg": asciiJson(arg), ...rootHeader(conn) },
      body: a.bytes
    });
    const text2 = await res.text();
    if (!res.ok) throw new Error(`Dropbox didn\u2019t take that piece of the video: ${text2.slice(0, 200) || res.status}`);
    return text2 ? JSON.parse(text2) : {};
  };
  let session = a.session;
  if (!session) {
    if (a.offset !== 0) throw new Error("A new upload has to start at the beginning of the file.");
    if (a.finish) {
      const r2 = await dbxUpload(env, a.finish.folder, a.finish.name, a.bytes);
      return { session: "", offset: a.bytes.length, ...r2 };
    }
    const r = await call("upload_session/start", { close: false });
    return { session: r.session_id, offset: a.bytes.length };
  }
  if (a.finish) {
    const clean = (s) => s.replace(/[\\:*?"<>|]/g, "-").trim();
    const path = `/${a.finish.folder.split("/").filter(Boolean).map(clean).join("/")}/${clean(a.finish.name)}`;
    const r = await call("upload_session/finish", { cursor: { session_id: session, offset: a.offset }, commit: { path, mode: "add", autorename: true, mute: true } });
    return { session, offset: a.offset + a.bytes.length, path: r.path_display, size: r.size };
  }
  await call("upload_session/append_v2", { cursor: { session_id: session, offset: a.offset }, close: false });
  return { session, offset: a.offset + a.bytes.length };
}
var CONFLICT = "CONFLICT";
var JOBS_ROOT = "/CJC/Jobs";
var JOB_TEXT_FILES = ["Cabinet Studio design.json", "Client info.md", "Quote and purchase agreement.html", "Orders.md"];
var textPath = (path) => {
  const parts = path.split("/");
  const root = JOBS_ROOT.split("/");
  const inJobs = path.toLowerCase().startsWith(`${JOBS_ROOT.toLowerCase()}/`) && (parts.length === root.length + 3 || parts.length === root.length + 4);
  const steps = parts.slice(root.length);
  if (!inJobs || steps.some((x) => !x.trim() || x === "." || x === "..")) throw new Error(`Only files in a client\u2019s folder under ${JOBS_ROOT} (stage/client/file) can be saved or read this way.`);
  if (!JOB_TEXT_FILES.includes(steps[steps.length - 1])) throw new Error(`Only Cabinet Studio\u2019s job files (${JOB_TEXT_FILES.join(", ")}) can be saved or read this way.`);
  return path;
};
async function dbxSaveText(env, path, content, rev) {
  const conn = await getDbx(env);
  if (!conn) throw new Error("Dropbox isn\u2019t connected to the portal yet. Open the portal\u2019s /dropbox page to connect it.");
  const token = await accessToken(env, conn);
  const mode = rev ? { ".tag": "update", update: rev } : { ".tag": "overwrite" };
  const res = await fetch("https://content.dropboxapi.com/2/files/upload", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "Dropbox-API-Arg": asciiJson({ path: textPath(path), mode, autorename: false, mute: true, strict_conflict: true }), ...rootHeader(conn) },
    body: new TextEncoder().encode(content)
  });
  const text2 = await res.text();
  if (res.status === 409 && /conflict/i.test(text2)) throw new Error(`${CONFLICT}: the file in Dropbox has changed since revision ${rev}.`);
  if (!res.ok) throw new Error(`Dropbox didn\u2019t take the file: ${text2.slice(0, 200) || res.status}`);
  const j = JSON.parse(text2);
  return { path: j.path_display, rev: j.rev, server_modified: j.server_modified, size: j.size };
}
async function dbxRevisions(env, path, limit = 25) {
  const conn = await getDbx(env);
  if (!conn) throw new Error("Dropbox isn\u2019t connected to the portal yet. Open the portal\u2019s /dropbox page to connect it.");
  await accessToken(env, conn);
  const r = await api(conn, "files/list_revisions", { path: textPath(path), mode: "path", limit: Math.min(100, Math.max(1, limit)) });
  return (r.entries ?? []).map((e) => ({ rev: e.rev, server_modified: e.server_modified, size: e.size }));
}
async function dbxReadRevision(env, path, rev) {
  const conn = await getDbx(env);
  if (!conn) throw new Error("Dropbox isn\u2019t connected to the portal yet. Open the portal\u2019s /dropbox page to connect it.");
  const token = await accessToken(env, conn);
  textPath(path);
  if (!/^[0-9a-f]{9,}$/i.test(rev)) throw new Error("That isn\u2019t a Dropbox revision.");
  if (!(await dbxRevisions(env, path, 100)).some((r) => r.rev === rev)) throw new Error("That revision isn\u2019t one of this file\u2019s.");
  const res = await fetch("https://content.dropboxapi.com/2/files/download", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "Dropbox-API-Arg": asciiJson({ path: `rev:${rev}` }), ...rootHeader(conn) }
  });
  if (!res.ok) throw new Error(`Dropbox couldn\u2019t find that version: ${(await res.text()).slice(0, 200) || res.status}`);
  const len = Number(res.headers.get("content-length") || 0);
  if (len > 5e6) throw new Error("That version is over 5 MB.");
  return { rev, content: await res.text() };
}

// portal/src/qb.ts
var defaultQbSettings = { autoDeposit: true, email: true };
var qbReady = (env) => Boolean(env.QB_CLIENT_ID && env.QB_CLIENT_SECRET);
var sandbox = (env) => String(env.QB_ENV || "").toLowerCase() === "sandbox";
var apiBase = (env) => sandbox(env) ? "https://sandbox-quickbooks.api.intuit.com" : "https://quickbooks.api.intuit.com";
var TOKEN_URL2 = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
var REVOKE_URL = "https://developer.api.intuit.com/v2/oauth2/tokens/revoke";
var MINOR = "75";
var redirectUri = (origin) => `${origin}/qb/callback`;
var getConn = async (env) => await env.PORTAL.get("qb", "json");
async function getQbSettings(env) {
  return { ...defaultQbSettings, ...await env.PORTAL.get("qb-settings", "json") };
}
var putQbSettings = (env, s) => env.PORTAL.put("qb-settings", JSON.stringify(s));
async function connectUrl(env, origin) {
  const state = randomToken(18);
  await env.PORTAL.put(`qbstate:${state}`, JSON.stringify(Date.now() + 10 * 6e4));
  const q = new URLSearchParams({ client_id: env.QB_CLIENT_ID, response_type: "code", scope: "com.intuit.quickbooks.accounting", redirect_uri: redirectUri(origin), state });
  return `https://appcenter.intuit.com/connect/oauth2?${q}`;
}
var basic = (env) => `Basic ${btoa(`${env.QB_CLIENT_ID}:${env.QB_CLIENT_SECRET}`)}`;
async function tokenCall2(env, body) {
  const res = await fetch(TOKEN_URL2, { method: "POST", headers: { authorization: basic(env), accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const tid = res.headers.get("intuit_tid") || "";
    await logQbError(env, { at: (/* @__PURE__ */ new Date()).toISOString(), method: "POST", path: "oauth2/tokens", status: res.status, code: j.error ?? null, message: String(j.error_description || j.error || res.status), tid });
    throw new Error(`QuickBooks sign-in failed: ${j.error_description || j.error || res.status}${tid ? ` [intuit_tid ${tid}]` : ""}`);
  }
  return j;
}
async function finishConnect(env, url) {
  const state = url.searchParams.get("state") || "";
  const exp = await env.PORTAL.get(`qbstate:${state}`, "json");
  await env.PORTAL.delete(`qbstate:${state}`);
  if (!exp || exp < Date.now()) throw new Error("That connect link expired. Start again from the QuickBooks page.");
  if (url.searchParams.get("error")) throw new Error(`QuickBooks said: ${url.searchParams.get("error")}`);
  const code = url.searchParams.get("code") || "";
  const realmId = url.searchParams.get("realmId") || "";
  if (!code || !realmId) throw new Error("QuickBooks didn\u2019t send the company back. Try again.");
  const t = await tokenCall2(env, { grant_type: "authorization_code", code, redirect_uri: redirectUri(url.origin) });
  const now = Date.now();
  const conn = { realmId, access: t.access_token, accessExp: now + t.expires_in * 1e3, refresh: t.refresh_token, refreshExp: now + t.x_refresh_token_expires_in * 1e3, connectedAt: now };
  await env.PORTAL.put("qb", JSON.stringify(conn));
  try {
    const info = await qb(env, "GET", `companyinfo/${realmId}`);
    conn.companyName = info.CompanyInfo?.CompanyName;
    await env.PORTAL.put("qb", JSON.stringify(conn));
  } catch {
  }
  return conn.companyName || "your company";
}
async function disconnect(env) {
  const c = await getConn(env);
  if (c) await fetch(REVOKE_URL, { method: "POST", headers: { authorization: basic(env), accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ token: c.refresh }) }).catch(() => void 0);
  await env.PORTAL.delete("qb");
}
async function access(env) {
  const c = await getConn(env);
  if (!c) throw new Error("QuickBooks isn\u2019t connected. Connect it from the portal\u2019s QuickBooks page.");
  if (c.accessExp - Date.now() > 6e4) return c;
  if (c.refreshExp < Date.now()) throw new Error("The QuickBooks connection expired. Connect it again from the portal\u2019s QuickBooks page.");
  let t;
  try {
    t = await tokenCall2(env, { grant_type: "refresh_token", refresh_token: c.refresh });
  } catch (e) {
    if (/invalid_grant|401|400/.test(String(e.message))) {
      await env.PORTAL.delete("qb");
      throw new Error("The QuickBooks connection was ended or expired. Reconnect QuickBooks from Portal settings in Cabinet Studio.");
    }
    throw e;
  }
  const now = Date.now();
  const next = { ...c, access: t.access_token, accessExp: now + t.expires_in * 1e3, refresh: t.refresh_token, refreshExp: now + t.x_refresh_token_expires_in * 1e3 };
  await env.PORTAL.put("qb", JSON.stringify(next));
  return next;
}
async function qb(env, method, path, body, query = {}) {
  const c = await access(env);
  const q = new URLSearchParams({ minorversion: MINOR, ...query });
  const res = await fetch(`${apiBase(env)}/v3/company/${c.realmId}/${path}?${q}`, {
    method,
    headers: { authorization: `Bearer ${c.access}`, accept: "application/json", ...body !== void 0 ? { "content-type": typeof body === "string" ? "application/octet-stream" : "application/json" } : {} },
    body: body === void 0 ? void 0 : typeof body === "string" ? body : JSON.stringify(body)
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.Fault) {
    const e = j.Fault?.Error?.[0] ?? j.fault?.error?.[0];
    const tid = res.headers.get("intuit_tid") || "";
    const message = `QuickBooks: ${e?.Message || e?.message || res.status}${e?.Detail || e?.detail ? ` (${e.Detail || e.detail})` : ""}`;
    await logQbError(env, { at: (/* @__PURE__ */ new Date()).toISOString(), method, path: path.split("?")[0], status: res.status, code: e?.code ?? null, message, tid });
    throw Object.assign(new Error(`${message}${tid ? ` [intuit_tid ${tid}]` : ""}`), { qbCode: e?.code, tid });
  }
  return j;
}
async function logQbError(env, entry) {
  try {
    await env.PORTAL.put(`qblog:${Date.now()}:${randomToken(4)}`, JSON.stringify(entry), { expirationTtl: 90 * 86400 });
  } catch {
  }
}
var quote = (s) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
var select = async (env, sql) => (await qb(env, "GET", "query", void 0, { query: sql })).QueryResponse ?? {};
async function listItems(env) {
  const r = await select(env, "select Id, Name, Type, Active from Item where Type = 'Service' maxresults 200");
  return (r.Item ?? []).filter((i) => i.Active !== false).map((i) => ({ id: String(i.Id), name: String(i.Name) }));
}
async function customerFor(env, j) {
  const name = [j.client.first, j.client.last].filter(Boolean).join(" ").trim() || j.project;
  const byName = await select(env, `select Id, DisplayName from Customer where DisplayName = ${quote(name)}`);
  if (byName.Customer?.[0]) return { id: String(byName.Customer[0].Id), name };
  if (j.client.email) {
    const byEmail = await select(env, `select Id, DisplayName, PrimaryEmailAddr from Customer where PrimaryEmailAddr = ${quote(j.client.email)}`);
    if (byEmail.Customer?.[0]) return { id: String(byEmail.Customer[0].Id), name: String(byEmail.Customer[0].DisplayName) };
  }
  const addr = parseAddress(j.client.address || "");
  const body = (display) => ({
    DisplayName: display,
    GivenName: j.client.first || void 0,
    FamilyName: j.client.last || void 0,
    PrimaryEmailAddr: j.client.email ? { Address: j.client.email } : void 0,
    PrimaryPhone: j.client.phone ? { FreeFormNumber: j.client.phone } : void 0,
    BillAddr: addr,
    ShipAddr: addr
  });
  try {
    const r = await qb(env, "POST", "customer", body(name));
    return { id: String(r.Customer.Id), name };
  } catch (e) {
    if (e.qbCode !== "6240") throw e;
    const r = await qb(env, "POST", "customer", body(`${name} (client)`));
    return { id: String(r.Customer.Id), name: `${name} (client)` };
  }
}
function parseAddress(s) {
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return void 0;
  const out = { Line1: parts[0] };
  const tail = parts.slice(1).join(" ");
  const m = tail.match(/^(.*?)\s*,?\s*\b([A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/);
  if (m) Object.assign(out, { City: m[1].replace(/,$/, "").trim() || void 0, CountrySubDivisionCode: m[2], PostalCode: m[3] });
  else if (parts[1]) Object.assign(out, { City: parts[1], CountrySubDivisionCode: "MA" });
  return out;
}
var due = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
async function requestId(key) {
  if (key.length <= 50 && /^[A-Za-z0-9:_-]+$/.test(key)) return key;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  return `h-${[...d].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40)}`;
}
async function makeInvoice(env, j, kind, amount, description, key) {
  const s = await getQbSettings(env);
  if (!s.itemId) throw new Error("Pick the QuickBooks product/service for invoices first (Portal settings \u2192 QuickBooks).");
  if (!(amount > 0)) throw new Error("The invoice amount is $0.");
  const cust = await customerFor(env, j);
  const r = await qb(env, "POST", "invoice", {
    CustomerRef: { value: cust.id },
    Line: [{ Amount: round2(amount), DetailType: "SalesItemLineDetail", Description: description, SalesItemLineDetail: { ItemRef: { value: s.itemId }, Qty: 1, UnitPrice: round2(amount), TaxCodeRef: { value: "NON" } } }],
    BillEmail: j.client.email ? { Address: j.client.email } : void 0,
    AllowOnlineCreditCardPayment: true,
    AllowOnlineACHPayment: true,
    DueDate: due(kind === "deposit" ? 3 : 10),
    CustomerMemo: { value: `${j.project}. Thank you!` },
    PrivateNote: `Client portal job ${j.jobId}, agreement version ${j.proposal.version}.`
  }, key ? { requestid: await requestId(key) } : {});
  const inv = { kind, id: String(r.Invoice.Id), docNumber: r.Invoice.DocNumber, amount: round2(amount), balance: Number(r.Invoice.Balance ?? amount), createdAt: Date.now(), checkedAt: Date.now() };
  if (s.email && j.client.email) {
    await qb(env, "POST", `invoice/${inv.id}/send`, "", { sendTo: j.client.email }).then(() => {
      inv.emailed = true;
    }, () => void 0);
  }
  await refreshInvoice(env, inv);
  return inv;
}
async function refreshInvoice(env, inv) {
  const r = await qb(env, "GET", `invoice/${inv.id}`, void 0, { include: "invoiceLink" });
  inv.balance = Number(r.Invoice?.Balance ?? inv.balance);
  if (r.Invoice?.InvoiceLink) inv.link = String(r.Invoice.InvoiceLink);
  inv.checkedAt = Date.now();
  return inv;
}
async function recordPayment(env, j, inv, method, amount, ref, key) {
  if (!(amount > 0)) throw new Error("The payment amount is $0.");
  const cust = await customerFor(env, j);
  const pm = method === "other" ? null : (await select(env, `select Id, Name from PaymentMethod where Name = ${quote(method === "check" ? "Check" : "Cash")}`)).PaymentMethod?.[0];
  const r = await qb(env, "POST", "payment", {
    CustomerRef: { value: cust.id },
    TotalAmt: round2(amount),
    PaymentMethodRef: pm ? { value: String(pm.Id) } : void 0,
    PaymentRefNum: ref ? ref.slice(0, 21) : void 0,
    Line: [{ Amount: round2(amount), LinkedTxn: [{ TxnId: inv.id, TxnType: "Invoice" }] }],
    PrivateNote: `Recorded from Cabinet Studio (${method}${ref ? ` #${ref}` : ""}).`
  }, key ? { requestid: await requestId(key) } : {});
  inv.payments = [...inv.payments ?? [], { method, amount: round2(amount), ref, at: Date.now(), id: String(r.Payment?.Id ?? "") }];
  return refreshInvoice(env, inv);
}
var round2 = (v) => Math.round(v * 100) / 100;

// portal/src/qbreports.ts
var num = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : String(v);
};
function flattenReport(r) {
  const h = r?.Header ?? {};
  const columns = (r?.Columns?.Column ?? []).map((c) => String(c.ColTitle || c.ColType || ""));
  const lines = [];
  const walk = (rows, section) => {
    for (const row of rows ?? []) {
      if (row.Header || row.Rows || row.Summary) {
        const title = String(row.Header?.ColData?.[0]?.value ?? row.group ?? "").trim();
        const inner = title ? [...section, title] : section;
        walk(row.Rows?.Row, inner);
        if (row.Summary?.ColData) {
          const cd = row.Summary.ColData;
          lines.push({ section: inner, label: String(cd[0]?.value ?? `Total ${title}`), values: cd.slice(1).map((c) => num(c.value)), total: true });
        }
      } else if (row.ColData) {
        const cd = row.ColData;
        lines.push({ section, label: String(cd[0]?.value ?? ""), ...cd[0]?.id ? { id: String(cd[0].id) } : {}, values: cd.slice(1).map((c) => num(c.value)) });
      }
    }
  };
  walk(r?.Rows?.Row, []);
  return { name: String(h.ReportName ?? ""), period: { start: h.StartPeriod, end: h.EndPeriod }, ...h.ReportBasis ? { basis: String(h.ReportBasis) } : {}, ...h.Currency ? { currency: String(h.Currency) } : {}, columns: columns.slice(1), lines };
}
var SECTION = [[/^other income/i, "otherIncome"], [/^other expense/i, "otherExpense"], [/^income|^revenue|^sales/i, "income"], [/cost of (goods|sales)/i, "cogs"], [/^expense/i, "expense"]];
var plSectionOf = (top) => SECTION.find(([re]) => re.test(top.trim()))?.[1] ?? null;
function plByMonth(f) {
  const keep = f.columns.map((c, i) => ({ c, i })).filter((x) => !/^total$/i.test(x.c.trim()));
  const lines = f.lines.filter((l) => !l.total && l.section.length).map((l) => {
    const section = plSectionOf(l.section[0]);
    return section ? { section, group: l.section.slice(1).join(" / "), account: l.label, values: keep.map((x) => typeof l.values[x.i] === "number" ? l.values[x.i] : 0) } : null;
  }).filter((x) => !!x);
  return { months: keep.map((x) => x.c), lines };
}

// portal/src/fin.ts
var ACC = "finacc:";
var LOG = "finlog";
var PER_HOUR = 240;
var REPORTS = ["ProfitAndLoss", "BalanceSheet", "CashFlow", "AgedReceivables", "AgedPayables", "CustomerSales", "VendorExpenses", "GeneralLedger"];
var ENTITIES = ["Purchase", "Bill", "Account", "Vendor"];
function finAllowed(method, path, query = {}) {
  if (method !== "GET") return false;
  if (path.startsWith("reports/")) return REPORTS.includes(path.slice(8)) && !("query" in query);
  if (path !== "query") return false;
  const q = String(query.query ?? "").trim();
  return new RegExp(`^select \\* from (${ENTITIES.join("|")})\\b`, "i").test(q) && !/[;]/.test(q);
}
async function finGet(env, path, query = {}) {
  if (!finAllowed("GET", path, query)) throw new Error("Not allowed: the financial connector only reads reports.");
  return qb(env, "GET", path, void 0, query);
}
var ymd = (d) => d.toISOString().slice(0, 10);
var day = (v, fallback) => {
  const s = String(v ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
};
var by = (v, dflt = "Month") => ["Month", "Quarter", "Year", "Total"].includes(String(v)) ? String(v) : dflt;
var basis = (v) => String(v).toLowerCase() === "cash" ? "Cash" : "Accrual";
function period(a, months = 12) {
  const end = /* @__PURE__ */ new Date();
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months + 1, 1));
  const s = day(a.start_date, ymd(start)), e = day(a.end_date, ymd(end));
  if (s > e) throw new Error("start_date is after end_date.");
  return { s, e };
}
var report = async (env, name, q) => flattenReport(await finGet(env, `reports/${name}`, q));
async function select2(env, entity, where = "") {
  const out = [];
  for (let start = 1; start <= 2001; start += 1e3) {
    const j = await finGet(env, "query", { query: `select * from ${entity}${where ? ` where ${where}` : ""} startposition ${start} maxresults 1000` });
    const rows = j.QueryResponse?.[entity] ?? [];
    out.push(...rows);
    if (rows.length < 1e3) break;
  }
  return out;
}
var lineAccounts = (t) => [...new Set((t.Line ?? []).map((l) => l.AccountBasedExpenseLineDetail?.AccountRef?.name ?? (l.ItemBasedExpenseLineDetail ? "Items" : null)).filter(Boolean))];
async function distributions(env, s, e) {
  const eq = (await select2(env, "Account", "AccountType = 'Equity'")).filter((a) => /distribution|draw/i.test(String(a.Name)));
  if (!eq.length) return { accounts: [], byMonth: {} };
  const gl = await report(env, "GeneralLedger", { start_date: s, end_date: e, account: eq.map((a) => a.Id).join(","), columns: "tx_date,subt_nat_amount" });
  const byMonth = {};
  for (const l of gl.lines) {
    if (l.total || !/^\d{4}-\d{2}-\d{2}$/.test(l.label)) continue;
    const v = l.values.find((x) => typeof x === "number");
    if (v != null) byMonth[l.label.slice(0, 7)] = (byMonth[l.label.slice(0, 7)] ?? 0) + v;
  }
  return { accounts: eq.map((a) => String(a.Name)), byMonth };
}
var RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
var dates = { start_date: { type: "string", description: "YYYY-MM-DD" }, end_date: { type: "string", description: "YYYY-MM-DD" } };
var FIN_TOOLS = [
  { name: "fin_overview", description: "Which QuickBooks company the books come from, whether it is the sandbox, and what this read-only connector can report.", inputSchema: { type: "object", properties: {} } },
  { name: "profit_and_loss", description: "Profit and loss for a period (default the last 12 months), by Month, Quarter, Year or Total, on an Accrual (default) or Cash basis: each account with its section (Income, Cost of Goods Sold, Expenses, Other) and a number per column.", inputSchema: { type: "object", properties: { ...dates, summarize_by: { type: "string", enum: ["Month", "Quarter", "Year", "Total"] }, basis: { type: "string", enum: ["Accrual", "Cash"] } } } },
  { name: "balance_sheet", description: "Balance sheet as of a date (default today): bank accounts, receivables, assets, liabilities, loans and equity.", inputSchema: { type: "object", properties: { as_of: { type: "string", description: "YYYY-MM-DD" }, summarize_by: { type: "string", enum: ["Month", "Quarter", "Year", "Total"] }, start_date: { type: "string", description: "With summarize_by: the first column." } } } },
  { name: "cash_flow", description: "Statement of cash flows (operating, investing, financing) for a period, by Month, Quarter, Year or Total.", inputSchema: { type: "object", properties: { ...dates, summarize_by: { type: "string", enum: ["Month", "Quarter", "Year", "Total"] } } } },
  { name: "expense_transactions", description: "Expenses, checks and card charges (QuickBooks purchases) in a period (default 3 months): date, payee, amount, accounts, payment type, memo. Up to 3,000.", inputSchema: { type: "object", properties: dates } },
  { name: "vendor_bills", description: "Vendor bills in a period (default 12 months), or only those still open: date, due date, vendor, amount, balance, accounts.", inputSchema: { type: "object", properties: { ...dates, open_only: { type: "boolean" } } } },
  { name: "accounts_receivable", description: "Aged receivables as of a date (default today): what each customer owes, by how overdue.", inputSchema: { type: "object", properties: { as_of: { type: "string", description: "YYYY-MM-DD" } } } },
  { name: "accounts_payable", description: "Aged payables as of a date (default today): what is owed to each vendor, by how overdue.", inputSchema: { type: "object", properties: { as_of: { type: "string", description: "YYYY-MM-DD" } } } },
  { name: "chart_of_accounts", description: "Every account: name, full name, type, detail type, active, current balance.", inputSchema: { type: "object", properties: {} } },
  { name: "sales_by_customer", description: "Sales by customer for a period (default 12 months), optionally by Month, Quarter or Year.", inputSchema: { type: "object", properties: { ...dates, summarize_by: { type: "string", enum: ["Month", "Quarter", "Year", "Total"] } } } },
  { name: "monthly_baseline", description: "The figures for a financial baseline, month by month (default the last 24): every profit and loss account with its section, plus the owner\u2019s distributions and draws from equity accounts named that way. Owner wages are expense accounts; distributions are not expenses.", inputSchema: { type: "object", properties: { ...dates, basis: { type: "string", enum: ["Accrual", "Cash"] } } } },
  { name: "financial_trends", description: "Profit and loss by year for the last few years (default 3, up to 10).", inputSchema: { type: "object", properties: { years: { type: "number" }, basis: { type: "string", enum: ["Accrual", "Cash"] } } } }
].map((t) => ({ ...t, annotations: { title: t.name.replace(/_/g, " "), ...RO } }));
async function finTool(name, a, env) {
  switch (name) {
    case "fin_overview": {
      const c = await getConn(env);
      return { connected: !!c, company: c?.companyName ?? null, sandbox: String(env.QB_ENV).toLowerCase() === "sandbox", readOnly: true, tools: FIN_TOOLS.map((t) => t.name), note: "QuickBooks is the accounting system of record; these are its reports, read as they stand." };
    }
    case "profit_and_loss": {
      const { s, e } = period(a);
      return report(env, "ProfitAndLoss", { start_date: s, end_date: e, summarize_column_by: by(a.summarize_by), accounting_method: basis(a.basis) });
    }
    case "balance_sheet": {
      const e = day(a.as_of, ymd(/* @__PURE__ */ new Date()));
      const q = { end_date: e };
      if (a.summarize_by && a.summarize_by !== "Total") {
        q.summarize_column_by = by(a.summarize_by);
        q.start_date = day(a.start_date, `${e.slice(0, 4)}-01-01`);
      } else q.start_date = e;
      return report(env, "BalanceSheet", q);
    }
    case "cash_flow": {
      const { s, e } = period(a);
      return report(env, "CashFlow", { start_date: s, end_date: e, summarize_column_by: by(a.summarize_by) });
    }
    case "expense_transactions": {
      const { s, e } = period(a, 3);
      const rows = await select2(env, "Purchase", `TxnDate >= '${s}' and TxnDate <= '${e}'`);
      return { start: s, end: e, count: rows.length, total: Math.round(rows.reduce((t, r) => t + (Number(r.TotalAmt) || 0), 0) * 100) / 100, items: rows.map((r) => ({ id: r.Id, date: r.TxnDate, payee: r.EntityRef?.name ?? null, amount: Number(r.TotalAmt) || 0, accounts: lineAccounts(r), paidFrom: r.AccountRef?.name ?? null, type: r.PaymentType ?? null, memo: r.PrivateNote ?? null })) };
    }
    case "vendor_bills": {
      const { s, e } = period(a);
      const rows = await select2(env, "Bill", a.open_only ? "Balance > '0'" : `TxnDate >= '${s}' and TxnDate <= '${e}'`);
      return { count: rows.length, open: Math.round(rows.reduce((t, r) => t + (Number(r.Balance) || 0), 0) * 100) / 100, items: rows.map((r) => ({ id: r.Id, date: r.TxnDate, due: r.DueDate ?? null, vendor: r.VendorRef?.name ?? null, amount: Number(r.TotalAmt) || 0, balance: Number(r.Balance) || 0, accounts: lineAccounts(r) })) };
    }
    case "accounts_receivable":
      return report(env, "AgedReceivables", { report_date: day(a.as_of, ymd(/* @__PURE__ */ new Date())) });
    case "accounts_payable":
      return report(env, "AgedPayables", { report_date: day(a.as_of, ymd(/* @__PURE__ */ new Date())) });
    case "chart_of_accounts":
      return { accounts: (await select2(env, "Account")).map((x) => ({ id: x.Id, name: x.Name, fullName: x.FullyQualifiedName, type: x.AccountType, detail: x.AccountSubType, classification: x.Classification, active: x.Active !== false, balance: Number(x.CurrentBalance) || 0 })) };
    case "sales_by_customer": {
      const { s, e } = period(a);
      return report(env, "CustomerSales", { start_date: s, end_date: e, summarize_column_by: by(a.summarize_by, "Total") });
    }
    case "monthly_baseline": {
      const { s, e } = period(a, 24);
      const pl = plByMonth(await report(env, "ProfitAndLoss", { start_date: s, end_date: e, summarize_column_by: "Month", accounting_method: basis(a.basis) }));
      return { start: s, end: e, basis: basis(a.basis), ...pl, distributions: await distributions(env, s, e) };
    }
    case "financial_trends": {
      const years = Math.min(10, Math.max(1, Math.round(Number(a.years) || 3)));
      const now = /* @__PURE__ */ new Date();
      return report(env, "ProfitAndLoss", { start_date: `${now.getUTCFullYear() - years + 1}-01-01`, end_date: ymd(now), summarize_column_by: "Year", accounting_method: basis(a.basis) });
    }
  }
  throw new Error(`Unknown tool ${name}`);
}
var hashOf = (token) => sha256(`cjc-fin:${token}`);
async function finAccessFor(env, token) {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null;
  const hash = await hashOf(token);
  const acc = await env.PORTAL.get(ACC + hash, "json");
  return acc ? { hash, acc } : null;
}
async function createFinAccess(env, label) {
  const token = randomToken(24);
  await env.PORTAL.put(ACC + await hashOf(token), JSON.stringify({ label: label.slice(0, 60) || "AI", createdAt: Date.now() }));
  return token;
}
async function listFinAccess(env) {
  const { keys } = await env.PORTAL.list({ prefix: ACC });
  return (await Promise.all(keys.map(async (k) => ({ id: k.name.slice(ACC.length, ACC.length + 12), acc: await env.PORTAL.get(k.name, "json") })))).filter((x) => x.acc);
}
async function revokeFinAccess(env, id) {
  const { keys } = await env.PORTAL.list({ prefix: ACC });
  const gone = keys.filter((k) => id === "all" || k.name.slice(ACC.length).startsWith(id));
  for (const k of gone) await env.PORTAL.delete(k.name);
  return gone.length;
}
async function count(env, hash, acc, tool2) {
  const hour = (/* @__PURE__ */ new Date()).toISOString().slice(0, 13);
  const rk = `finrate:${hash.slice(0, 16)}:${hour}`;
  const n = Number(await env.PORTAL.get(rk, "json")) || 0;
  if (n >= PER_HOUR) return false;
  await env.PORTAL.put(rk, JSON.stringify(n + 1), { expirationTtl: 7200 });
  await env.PORTAL.put(ACC + hash, JSON.stringify({ ...acc, lastUsed: Date.now(), calls: (acc.calls ?? 0) + 1 }));
  const log = await env.PORTAL.get(LOG, "json") ?? [];
  await env.PORTAL.put(LOG, JSON.stringify([...log.slice(-199), { at: Date.now(), label: acc.label, tool: tool2 }]));
  return true;
}
var finLog = async (env) => await env.PORTAL.get(LOG, "json") ?? [];
var jsonRes = (b, status2 = 200) => new Response(JSON.stringify(b), { status: status2, headers: { "content-type": "application/json", "cache-control": "no-store" } });
var ok = (id, result) => ({ jsonrpc: "2.0", id, result });
var err = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
async function rpc(raw, env, hash, acc) {
  const { id, method, params } = raw || {};
  if (id === void 0 || id === null) return null;
  try {
    switch (method) {
      case "initialize":
        return ok(id, { protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "cjc-financial-reports", version: "1.0.0" }, instructions: "Read-only financial reports from the shop\u2019s QuickBooks company. QuickBooks is the system of record; nothing here changes it." });
      case "ping":
        return ok(id, {});
      case "tools/list":
        return ok(id, { tools: FIN_TOOLS });
      case "tools/call": {
        const name = String(params?.name);
        if (!FIN_TOOLS.some((t) => t.name === name)) return ok(id, { isError: true, content: [{ type: "text", text: `Unknown tool ${name}` }] });
        if (!await count(env, hash, acc, name)) return ok(id, { isError: true, content: [{ type: "text", text: "Too many requests this hour; try again later." }] });
        const out = await finTool(name, params?.arguments || {}, env);
        return ok(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out });
      }
      default:
        return err(id, -32601, `Unknown method ${method}`);
    }
  } catch (e) {
    return ok(id, { isError: true, content: [{ type: "text", text: String(e?.message || e) }] });
  }
}
async function finConnector(request, env, token) {
  const a = await finAccessFor(env, token);
  if (!a) return new Response("Not found", { status: 404 });
  if (request.method === "GET") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  if (request.method === "DELETE") return new Response(null, { status: 204 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  let msg;
  try {
    msg = await request.json();
  } catch {
    return jsonRes(err(null, -32700, "Parse error"));
  }
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.map((x) => rpc(x, env, a.hash, a.acc)))).filter(Boolean);
    return out.length ? jsonRes(out) : new Response(null, { status: 202 });
  }
  const res = await rpc(msg, env, a.hash, a.acc);
  return res ? jsonRes(res) : new Response(null, { status: 202 });
}
var esc3 = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function finAdmin(request, env, url, keyMatches) {
  const form = (msg = "") => `${msg}<form method="post" action="/fin"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><input name="label" placeholder="Which AI (Claude, ChatGPT)" maxlength="60"><p><button name="action" value="create">Make an address</button> <button name="action" value="list" style="background:#47525e">Show addresses</button> <button name="action" value="revoke_all" style="background:#8a2a1e">Revoke all</button></p></form>`;
  const intro = "<p>A separate, <b>read-only</b> connector for asking Claude or ChatGPT about the books in QuickBooks: profit and loss, balance sheet, cash flow, expenses, bills, receivables, payables, accounts and sales by customer. It can\u2019t make invoices or record payments. Make one address per AI and revoke it here any time.</p>";
  if (request.method !== "POST") return { title: "Financial reports connector", body: intro + form() };
  const f = await request.formData();
  if (!await keyMatches(String(f.get("key") || "").trim())) return { title: "That key doesn\u2019t match", body: "<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>" + form() };
  const action = String(f.get("action") || "");
  if (action === "create") {
    const token = await createFinAccess(env, String(f.get("label") || "").trim());
    return { title: "Address made", body: `<p>Copy it now; it isn\u2019t shown again. Add it as a custom connector (no authentication) in ${esc3(String(f.get("label") || "the AI"))}:</p><input readonly value="${url.origin}/fin/${token}" onclick="this.select()"><p class="note">Anyone with this address can read the reports, so keep it private like a password. Revoke it here if it\u2019s ever shared.</p>` };
  }
  if (action === "revoke_all") return { title: "Revoked", body: `<p>${await revokeFinAccess(env, "all")} address(es) no longer work.</p>` + form() };
  if (action.startsWith("revoke:")) return { title: "Revoked", body: `<p>${await revokeFinAccess(env, action.slice(7).replace(/[^a-f0-9]/g, "").slice(0, 12) || "none")} address(es) no longer work.</p>` + form() };
  const list = await listFinAccess(env);
  const log = (await finLog(env)).slice(-20).reverse();
  const d = (t) => t ? new Date(t).toLocaleString("en-US", { timeZone: "America/New_York" }) : "never";
  return { title: "Financial reports connector", body: `${list.length ? `<form method="post" action="/fin"><input type="hidden" name="key" value="${esc3(String(f.get("key") || ""))}"><ul>${list.map((x) => `<li><b>${esc3(x.acc.label)}</b>: made ${d(x.acc.createdAt)}, last used ${d(x.acc.lastUsed)}, ${x.acc.calls ?? 0} calls <button name="action" value="revoke:${x.id}" style="background:#8a2a1e;padding:3px 10px">Revoke</button></li>`).join("")}</ul></form>` : "<p>No addresses.</p>"}${log.length ? `<p class="note">Recent: ${log.map((l) => `${d(l.at)} ${esc3(l.label)} ${esc3(l.tool)}`).join("; ")}</p>` : ""}` + form() };
}

// portal/src/clockCore.ts
var DEFAULT_ACTIVITIES = [
  { id: "Consultation", label: "Consultation", kind: "selling", project: true },
  { id: "Estimating", label: "Estimating", kind: "selling", project: true },
  { id: "Design & layout", label: "Design", kind: "production", project: true },
  { id: "Engineering", label: "Engineering", kind: "production", project: true },
  { id: "Material run", label: "Purchasing", kind: "support", project: true },
  { id: "Material handling", label: "Material handling", kind: "support", project: true },
  { id: "CNC programming", label: "CNC programming", kind: "production", project: true },
  { id: "CNC setup", label: "CNC setup", kind: "production", project: true },
  { id: "CNC loading", label: "CNC loading and unloading", kind: "production", project: true, say: ["loading", "unloading"] },
  { id: "Milling", label: "Conventional machining", kind: "production", project: true, say: ["milling", "machining"] },
  { id: "Face frames", label: "Face frames", kind: "production", project: true },
  { id: "Casework", label: "Assembly", kind: "production", project: true, say: ["casework", "assembly"] },
  { id: "Doors & drawers", label: "Doors and drawers", kind: "production", project: true },
  { id: "Finish prep", label: "Sanding and prep", kind: "production", project: true, say: ["sanding"] },
  { id: "Finishing", label: "Finishing", kind: "production", project: true },
  { id: "Delivery", label: "Delivery", kind: "support", project: true },
  { id: "Install", label: "Installation", kind: "production", project: true, say: ["install"] },
  { id: "Trim", label: "Trim", kind: "production", project: true },
  { id: "Rework", label: "Rework", kind: "rework", project: true },
  { id: "Marketing", label: "Marketing", kind: "overhead", project: false },
  { id: "Admin", label: "Business administration", kind: "overhead", project: false, say: ["admin", "office"] },
  { id: "Software development", label: "Software development", kind: "overhead", project: false },
  { id: "Shop maintenance", label: "Shop maintenance", kind: "overhead", project: false },
  { id: "Equipment maintenance", label: "Equipment maintenance", kind: "overhead", project: false },
  { id: "Other", label: "Other", kind: "overhead", project: false },
  // The clock's tasks from before, kept so their entries keep their meaning
  { id: "Consult & estimate", label: "Consult and estimate", kind: "selling", project: true, archived: true },
  { id: "CNC run (attended)", label: "CNC run (attended)", kind: "production", project: true, archived: true },
  { id: "CNC runtime", label: "CNC machine runtime", kind: "machine", project: true }
];
var SHOP_JOB = "shop";
var defaultSettings = () => ({
  activities: DEFAULT_ACTIVITIES,
  favorites: ["Casework", "Face frames", "Finishing", "Install", "CNC setup", "Admin"],
  auto: { enabled: true, idleMinutes: 5, minMinutes: 3, map: { clients: "Consultation", quote: "Estimating", design: "Design & layout", drawings: "Engineering", cutlist: "Engineering", faceframe: "Engineering", parts: "Engineering", furniture: "Design & layout", render: "Design & layout", money: "Admin", dash: "Admin", biz: "Admin", job: "Admin" } },
  maxHours: 10,
  dayEnd: "19:00",
  tz: "America/New_York",
  lockScreen: "name",
  places: [],
  periods: {},
  updatedAt: 0
});
var H = 36e5;
var SKEW = 2 * 6e4;
var month = (t) => new Date(t).toISOString().slice(0, 7);
var uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
var ClockError = class extends Error {
  constructor(message, status2 = 400, detail) {
    super(message);
    this.status = status2;
    this.detail = detail;
  }
};
var Clock = class {
  constructor(s, now = Date.now) {
    this.s = s;
    this.now = now;
  }
  /* ---------- reading ---------- */
  async meta() {
    return await this.s.get("meta") ?? { rev: 0, lastChange: 0, transitions: [] };
  }
  async timer() {
    return await this.s.get("timer") ?? null;
  }
  async settings() {
    const v = await this.s.get("settings");
    const d = defaultSettings();
    if (!v) return d;
    const ids = new Set(v.activities.map((a) => a.id));
    return { ...d, ...v, auto: { ...d.auto, ...v.auto, map: { ...d.auto.map, ...v.auto?.map } }, activities: [...v.activities, ...d.activities.filter((a) => !ids.has(a.id))] };
  }
  async jobs() {
    return [...(await this.s.list({ prefix: "j:" })).values()];
  }
  async machine() {
    return await this.s.get("machine") ?? null;
  }
  async entries(from, to) {
    const out = [];
    const d = new Date(from);
    d.setUTCDate(1);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCMonth(d.getUTCMonth() - 1);
    for (; d.getTime() <= to; d.setUTCMonth(d.getUTCMonth() + 1)) for (const e of (await this.s.list({ prefix: `e:${month(d.getTime())}:` })).values()) if (e.end > from && e.start < to) out.push(e);
    return out.sort((a, b) => a.start - b.start);
  }
  async runs(from, to) {
    return [...(await this.s.list({ prefix: "r:" })).values()].filter((r) => r.end > from && r.start < to).sort((a, b) => a.start - b.start);
  }
  async presence(from, to) {
    return [...(await this.s.list({ prefix: "p:" })).values()].filter((p) => p.at >= from && p.at < to).sort((a, b) => a.at - b.at);
  }
  /** Everything an interface shows, cheaply: the timer, last project and activity, jobs, activities, today, alerts. */
  async state(dayFrom) {
    const [m, timer, settings, jobs, machine] = await Promise.all([this.meta(), this.timer(), this.settings(), this.jobs(), this.machine()]);
    const now = this.now();
    const from = dayFrom ?? startOfDay(now, settings.tz);
    const today = await this.entries(from, now + H);
    return { rev: m.rev, now, timer, last: m.last ?? null, machine, jobs: jobs.filter((j) => j.status === "active").sort((a, b) => b.updatedAt - a.updatedAt), activities: settings.activities.filter((a) => !a.archived), favorites: settings.favorites, settings: publicSettings(settings), today, alerts: alerts(timer, settings, now) };
  }
  /* ---------- writing ---------- */
  async bump(m, change) {
    m.rev++;
    m.lastChange = Math.max(m.lastChange, change);
    m.transitions = m.transitions.filter((t) => t.at > this.now() - 72 * H).slice(-400);
    await this.s.put("meta", m);
  }
  async putEntry(e) {
    const old = await this.s.get(`i:${e.id}`);
    const key = `e:${month(e.start)}:${e.id}`;
    if (old && old !== key) await this.s.delete(old);
    await this.s.put(key, e);
    await this.s.put(`i:${e.id}`, key);
  }
  async dropEntry(id) {
    const k = await this.s.get(`i:${id}`);
    if (k) {
      await this.s.delete(k);
      await this.s.delete(`i:${id}`);
    }
  }
  async entry(id) {
    const k = await this.s.get(`i:${id}`);
    return k ? await this.s.get(k) ?? null : null;
  }
  /** Run an operation once: the same opId returns what it returned the first time. */
  async once(opId, run) {
    if (!opId || !/^[A-Za-z0-9_.:-]{6,80}$/.test(opId)) throw new ClockError("Each change needs an opId (6 to 80 letters, digits, - _ . :).");
    const done = await this.s.get(`o:${opId}`);
    if (done) return done.result;
    const result = await run();
    await this.s.put(`o:${opId}`, { at: this.now(), result });
    return result;
  }
  /** Forget answers to operations older than 30 days (the store stays small). */
  async prune() {
    const cut = this.now() - 30 * 864e5;
    for (const [k, v] of await this.s.list({ prefix: "o:" })) if (v.at < cut) await this.s.delete(k);
  }
  async activity(id) {
    const s = await this.settings();
    const a = s.activities.find((x) => x.id === id || x.label.toLowerCase() === String(id ?? "").toLowerCase() || x.say?.includes(String(id ?? "").toLowerCase()));
    if (!a) throw new ClockError(`No activity \u201C${id}\u201D.`);
    if (a.kind === "machine") throw new ClockError("The CNC\u2019s run time is kept on its own (machine start and stop), not on the owner\u2019s clock.");
    return a;
  }
  async job(id, a) {
    const jid = id || (a.project ? "" : SHOP_JOB);
    if (!jid) throw new ClockError("Pick a project for this activity.");
    if (jid === SHOP_JOB) return SHOP_JOB;
    if (!await this.s.get(`j:${jid}`)) throw new ClockError("That project isn\u2019t on the clock.", 404);
    return jid;
  }
  /** Close the running stretch at `at` as an entry (never over anything already there). */
  async close(t, at, by2) {
    if (t.state !== "running" || at - t.since < 1e3) return;
    await this.fill({ id: uid("e"), jobId: t.jobId, phase: t.activity, start: t.since, end: at, source: t.source ?? by2.source, device: t.device ?? by2.device, status: "confirmed", timer: true, createdAt: this.now() });
  }
  /** Add an entry into whatever time is free between start and end (split around anything there). */
  async fill(e, review) {
    const taken = (await this.entries(e.start, e.end)).filter((x) => x.id !== e.id);
    let pieces = [[e.start, e.end]];
    for (const x of taken) pieces = pieces.flatMap(([a, b]) => x.end <= a || x.start >= b ? [[a, b]] : [...x.start > a ? [[a, x.start]] : [], ...x.end < b ? [[x.end, b]] : []]);
    pieces = pieces.filter(([a, b]) => b - a >= 1e3);
    for (let i = 0; i < pieces.length; i++) await this.putEntry({ ...e, id: i ? uid("e") : e.id, start: pieces[i][0], end: pieces[i][1], ...review ? { review } : {}, updatedAt: this.now() });
    return pieces.length;
  }
  /** Start, switch, pause, take a break, resume, stop. */
  async apply(op) {
    return this.once(op.opId, async () => {
      const now = this.now();
      const m = await this.meta();
      let at = Math.min(op.at ?? now, now);
      if (op.at != null && op.at > now + SKEW) at = now;
      if (at < now - 14 * 864e5) throw new ClockError("That change is more than two weeks old: correct the day on the timeline instead.");
      const t = await this.timer();
      const lastT = Math.max(t?.since ?? 0, m.stoppedAt ?? 0, ...m.transitions.map((x) => x.at));
      if (at < lastT) {
        const r = await this.late(op, at, m);
        return { ...r, state: await this.state() };
      }
      const resolved = await this.target(op, t, m);
      if (typeof resolved === "object" && t?.state === "running" && t.jobId === resolved.jobId && t.activity === resolved.activity) return { ok: true, unchanged: true, state: await this.state() };
      if (t) await this.close(t, at, op);
      if (resolved === "stop") {
        await this.s.delete("timer");
        m.stoppedAt = at;
      } else if (resolved === "pause" || resolved === "break") {
        if (!t) throw new ClockError("The clock isn\u2019t running.", 409);
        await this.s.put("timer", { ...t, state: "paused", since: at, paused: resolved === "break" ? "break" : "pause" });
      } else {
        const next = { state: "running", jobId: resolved.jobId, activity: resolved.activity, since: at, day: t?.day ?? at, device: op.device, source: op.source };
        await this.s.put("timer", next);
        m.last = { jobId: next.jobId, activity: next.activity };
      }
      m.transitions.push({ at, op: op.op, jobId: resolved === "stop" || resolved === "pause" || resolved === "break" ? void 0 : resolved.jobId, activity: resolved === "stop" || resolved === "pause" || resolved === "break" ? void 0 : resolved.activity, opId: op.opId });
      await this.bump(m, at);
      return { ok: true, state: await this.state() };
    });
  }
  /** What an operation means now: the job and activity to work on, or a pause or stop. */
  async target(op, t, m) {
    switch (op.op) {
      case "stop":
        if (!t) throw new ClockError("The clock isn\u2019t running.", 409);
        return "stop";
      case "pause":
      case "break":
        if (!t || t.state !== "running") throw new ClockError(t ? "Already paused." : "The clock isn\u2019t running.", 409);
        return op.op;
      case "resume":
        if (!t) return this.target({ ...op, op: "resumeLast" }, t, m);
        return { jobId: t.jobId, activity: t.activity };
      case "resumeLast": {
        const l = t ?? m.last;
        if (!l) throw new ClockError("Nothing to resume yet: pick a project and an activity.", 409);
        return { jobId: l.jobId, activity: l.activity };
      }
      case "switchActivity": {
        const a = await this.activity(op.activity);
        const cur = t?.jobId ?? m.last?.jobId;
        return { jobId: a.project ? await this.job(op.jobId ?? (cur === SHOP_JOB ? void 0 : cur), a) : SHOP_JOB, activity: a.id };
      }
      case "switchJob": {
        const a = await this.activity(op.activity ?? t?.activity ?? m.last?.activity);
        if (!a.project && op.jobId !== SHOP_JOB) throw new ClockError("Pick an activity for this project.");
        return { jobId: a.project ? await this.job(op.jobId, a) : SHOP_JOB, activity: a.id };
      }
      case "start": {
        const a = await this.activity(op.activity ?? t?.activity ?? m.last?.activity);
        return { jobId: a.project ? await this.job(op.jobId ?? t?.jobId ?? m.last?.jobId, a) : SHOP_JOB, activity: a.id };
      }
    }
    throw new ClockError(`Unknown operation ${op.op}.`);
  }
  /** An operation from before the clock's last change: rewrite only the stretch up to the next change it knows of. */
  async late(op, at, m) {
    const next = Math.min(...[...m.transitions.map((x) => x.at), (await this.timer())?.since ?? Infinity, m.stoppedAt ?? Infinity].filter((x) => x > at), this.now());
    const note = `Changed afterwards by ${op.device ?? op.source ?? "a device"} (offline): ${op.op}${op.activity ? ` ${op.activity}` : ""}`;
    const before = (await this.entries(at - 1, at + 1)).find((e) => e.start < at && e.end > at && e.timer) ?? (await this.entries(at - 864e5, at)).filter((e) => e.timer && e.end <= at + 1e3).pop();
    const covered = (await this.entries(at, next)).filter((e) => e.timer);
    for (const e of covered) {
      if (e.start < at) await this.putEntry({ ...e, end: at, review: note, updatedAt: this.now() });
      if (e.end > next) await this.putEntry({ ...e, id: e.start < at ? uid("e") : e.id, start: next, review: note, updatedAt: this.now() });
      else if (e.start >= at) await this.dropEntry(e.id);
    }
    let added = 0;
    if (op.op !== "stop" && op.op !== "pause" && op.op !== "break") {
      const a = await this.activity(op.op === "switchJob" || op.op === "resume" || op.op === "resumeLast" ? op.activity ?? before?.phase ?? m.last?.activity : op.activity ?? before?.phase);
      const jobId = op.op === "switchActivity" || op.op === "resume" || op.op === "resumeLast" ? a.project ? op.jobId ?? before?.jobId ?? m.last?.jobId : SHOP_JOB : a.project ? op.jobId ?? before?.jobId : SHOP_JOB;
      if (!jobId) throw new ClockError("Pick a project for this activity.");
      added = await this.fill({ id: uid("e"), jobId, phase: a.id, start: at, end: next, source: op.source, device: op.device, status: "confirmed", timer: true, createdAt: this.now() }, note);
    }
    m.transitions.push({ at, op: op.op, jobId: op.jobId, activity: op.activity, opId: op.opId });
    m.transitions.sort((a, b) => a.at - b.at);
    await this.bump(m, at);
    return { ok: true, late: true, rewrote: { from: at, to: next, entries: covered.length, added } };
  }
  /** Several operations from a device that was offline, oldest first. Each is applied once (by its opId). */
  async sync(ops) {
    const results = [];
    for (const op of [...ops].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
      try {
        await this.apply(op);
        results.push({ opId: op.opId, ok: true });
      } catch (e) {
        results.push({ opId: op.opId, ok: false, error: e.message });
      }
    }
    return { results, state: await this.state() };
  }
  /**
   * Correct an entry, or add one. `mode`: refuse (the default) an overlap with other owner labor;
   * trim the others to make room; or fit this one into the free time.
   */
  async saveEntry(opId, e, mode = "refuse", by2 = {}) {
    return this.once(opId, async () => {
      if (!(e.end > e.start)) throw new ClockError("An entry has to end after it starts.");
      if (e.end - e.start > 24 * H) throw new ClockError("An entry can\u2019t be longer than a day.");
      const a = (await this.settings()).activities.find((x) => x.id === e.phase);
      if (!a || a.kind === "machine" || a.kind === "break") throw new ClockError(`No owner activity \u201C${e.phase}\u201D.`);
      if (e.jobId !== SHOP_JOB && !await this.s.get(`j:${e.jobId}`)) throw new ClockError("That project isn\u2019t on the clock.", 404);
      const prev = e.id ? await this.entry(e.id) : null;
      const t = await this.timer();
      if (t?.state === "running" && e.end > t.since && e.start < this.now()) throw new ClockError("That overlaps the timer that\u2019s running now. Stop or switch it first.", 409);
      const next = { ...prev, ...e, id: e.id ?? uid("e"), source: e.source ?? prev?.source ?? by2.source ?? "manual", status: e.status ?? (prev?.status === "provisional" ? "confirmed" : prev?.status) ?? "confirmed", device: prev?.device ?? by2.device, createdAt: prev?.createdAt ?? this.now(), updatedAt: this.now() };
      if (next.review && !e.review) delete next.review;
      const others = (await this.entries(next.start, next.end)).filter((x) => x.id !== next.id && x.end > next.start && x.start < next.end);
      if (others.length && mode === "refuse") throw new ClockError("That overlaps other time on the clock.", 409, others);
      if (mode === "fit") {
        await this.dropEntry(next.id);
        await this.fill(next);
      } else {
        for (const x of others) {
          if (x.start < next.start && x.end > next.end) {
            await this.putEntry({ ...x, end: next.start, updatedAt: this.now() });
            await this.putEntry({ ...x, id: uid("e"), start: next.end, updatedAt: this.now() });
          } else if (x.start < next.start) await this.putEntry({ ...x, end: next.start, updatedAt: this.now() });
          else if (x.end > next.end) await this.putEntry({ ...x, start: next.end, updatedAt: this.now() });
          else await this.dropEntry(x.id);
        }
        await this.putEntry(next);
      }
      const m = await this.meta();
      await this.bump(m, this.now());
      return { ok: true, entry: await this.entry(next.id) ?? next };
    });
  }
  async deleteEntry(opId, id) {
    return this.once(opId, async () => {
      await this.dropEntry(id);
      const m = await this.meta();
      await this.bump(m, this.now());
      return { ok: true };
    });
  }
  /** Assign many at once: a project, an activity, or confirm them. */
  async assign(opId, ids, patch) {
    return this.once(opId, async () => {
      if (patch.jobId && patch.jobId !== SHOP_JOB && !await this.s.get(`j:${patch.jobId}`)) throw new ClockError("That project isn\u2019t on the clock.", 404);
      if (patch.phase && !(await this.settings()).activities.some((a) => a.id === patch.phase && a.kind !== "machine" && a.kind !== "break")) throw new ClockError(`No owner activity \u201C${patch.phase}\u201D.`);
      let n = 0;
      for (const id of ids.slice(0, 500)) {
        const e = await this.entry(id);
        if (!e) continue;
        const next = { ...e, ...patch, updatedAt: this.now() };
        if (patch.status === "confirmed") delete next.review;
        await this.putEntry(next);
        n++;
      }
      const m = await this.meta();
      await this.bump(m, this.now());
      return { ok: true, changed: n };
    });
  }
  /** Time detected in Cabinet Studio: provisional, and only where nothing else is on the clock. */
  async provisional(opId, list, device) {
    return this.once(opId, async () => {
      const t = await this.timer();
      let added = 0;
      for (const x of list.slice(0, 200)) {
        if (!(x.end > x.start)) continue;
        const end = t?.state === "running" ? Math.min(x.end, t.since) : x.end;
        if (end - x.start < 6e4) continue;
        const jobId = x.jobId === SHOP_JOB || await this.s.get(`j:${x.jobId}`) ? x.jobId : SHOP_JOB;
        added += await this.fill({ id: uid("e"), jobId, phase: x.phase, start: x.start, end, note: x.note, source: "auto", status: "provisional", device, createdAt: this.now() });
      }
      const m = await this.meta();
      await this.bump(m, this.now());
      return { ok: true, added };
    });
  }
  /** The CNC's run time, apart from the owner's: start and stop (or a run typed in). */
  async machineOp(opId, op, o = {}) {
    return this.once(opId, async () => {
      if (op === "add") {
        if (!(Number(o.end) > Number(o.start))) throw new ClockError("A run has to end after it starts.");
        const id = uid("r");
        await this.s.put(`r:${id}`, { id, ...o.jobId ? { jobId: o.jobId } : {}, start: Number(o.start), end: Number(o.end), attended: !!o.attended, source: o.source, createdAt: this.now() });
        const m2 = await this.meta();
        await this.bump(m2, this.now());
        return { ok: true, id };
      }
      if (op === "delete") {
        await this.s.delete(`r:${o.id}`);
        const m2 = await this.meta();
        await this.bump(m2, this.now());
        return { ok: true };
      }
      const at = Math.min(o.at ?? this.now(), this.now());
      const cur = await this.machine();
      if (op === "start") {
        if (cur) await this.s.put(`r:${uid("r")}`, { id: uid("r"), jobId: cur.jobId, start: cur.since, end: at, attended: cur.attended, source: o.source, createdAt: this.now() });
        await this.s.put("machine", { jobId: o.jobId, since: at, attended: !!o.attended });
      } else {
        if (!cur) throw new ClockError("The CNC isn\u2019t running.", 409);
        const id = uid("r");
        await this.s.put(`r:${id}`, { id, jobId: cur.jobId, start: cur.since, end: at, attended: cur.attended, source: o.source, createdAt: this.now() });
        await this.s.delete("machine");
      }
      const m = await this.meta();
      await this.bump(m, at);
      return { ok: true, machine: await this.machine() };
    });
  }
  /** An arrival or departure (from the iPhone's location reminder): recorded only when the owner confirms it. */
  async presenceOp(opId, p) {
    return this.once(opId, async () => {
      if (!p.confirmed) return { ok: true, recorded: false };
      const id = uid("p");
      await this.s.put(`p:${id}`, { ...p, id });
      const m = await this.meta();
      await this.bump(m, p.at);
      return { ok: true, recorded: true };
    });
  }
  /** Cabinet Studio's shop jobs, for every device to pick from (names, codes; no prices). */
  async syncJobs(list) {
    const have = new Map((await this.jobs()).map((j) => [j.id, j]));
    let n = 0;
    for (const j of list.slice(0, 500)) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(j.id) || j.id === SHOP_JOB) continue;
      const next = { id: j.id, name: String(j.name).slice(0, 80), code: String(j.code || codeOf(j.name, j.id)).slice(0, 12), ...j.client ? { client: String(j.client).slice(0, 60) } : {}, status: j.status === "done" ? "done" : "active", updatedAt: have.get(j.id)?.updatedAt ?? this.now() };
      const old = have.get(j.id);
      if (old && old.name === next.name && old.code === next.code && old.status === next.status && old.client === next.client) continue;
      await this.s.put(`j:${j.id}`, { ...next, updatedAt: this.now() });
      n++;
    }
    if (n) {
      const m = await this.meta();
      await this.bump(m, this.now());
    }
    return { ok: true, changed: n };
  }
  async saveSettings(patch) {
    const cur = await this.settings();
    const next = { ...cur, ...patch, auto: { ...cur.auto, ...patch.auto }, updatedAt: this.now() };
    if (!next.activities.length || next.activities.some((a) => !a.id || !a.label)) throw new ClockError("Every activity needs an id and a label.");
    for (const a of cur.activities) if (!next.activities.some((x) => x.id === a.id)) next.activities.push({ ...a, archived: true });
    await this.s.put("settings", next);
    const m = await this.meta();
    await this.bump(m, this.now());
    return next;
  }
  /** Bring entries in from before (Cabinet Studio's own database, a backup): by id, kept as they were. */
  async importEntries(list, runs = []) {
    let added = 0, replaced = 0;
    for (const e of list) {
      if (!e?.id || !(e.end > e.start)) continue;
      const cur = await this.entry(e.id);
      const next = { source: "import", status: "confirmed", ...e };
      if (cur && JSON.stringify(cur) === JSON.stringify(next)) continue;
      await this.putEntry(next);
      if (cur) replaced++;
      else added++;
    }
    for (const r of runs) if (r?.id && !await this.s.get(`r:${r.id}`)) {
      await this.s.put(`r:${r.id}`, r);
      added++;
    }
    const m = await this.meta();
    await this.bump(m, this.now());
    return { ok: true, added, replaced };
  }
  /** Everything, for a backup. */
  async exportAll() {
    const entries = [...(await this.s.list({ prefix: "e:" })).values()];
    return { kind: "shop-clock", at: this.now(), entries, runs: [...(await this.s.list({ prefix: "r:" })).values()], presence: [...(await this.s.list({ prefix: "p:" })).values()], jobs: await this.jobs(), settings: await this.settings(), timer: await this.timer(), machine: await this.machine() };
  }
  /** Every ending of a change: the revision, for devices to see if they're current. */
  async rev() {
    return (await this.meta()).rev;
  }
};
var publicSettings = (s) => ({ auto: s.auto, maxHours: s.maxHours, dayEnd: s.dayEnd, tz: s.tz, lockScreen: s.lockScreen, remindAt: s.remindAt, places: s.places, periods: s.periods });
function codeOf(name, id) {
  const letters = name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "JOB";
  let h = 0;
  for (const c of id) h = h * 31 + c.charCodeAt(0) >>> 0;
  return `${letters}-${(h % 4096).toString(16).toUpperCase().padStart(3, "0")}`;
}
function startOfDay(t, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(t)).map((p) => [p.type, p.value]));
  const sinceMidnight = ((+parts.hour * 60 + +parts.minute) * 60 + +parts.second) * 1e3 + t % 1e3;
  return t - sinceMidnight;
}
var localMinutes = (t, tz) => Math.round((t - startOfDay(t, tz)) / 6e4);
function alerts(t, s, now) {
  const out = [];
  if (!t) return out;
  const [eh, em] = s.dayEnd.split(":").map(Number);
  const midnight = startOfDay(now, s.tz);
  if (t.state === "running") {
    if (now - t.since > s.maxHours * H) out.push({ kind: "forgotten", text: `Running for ${Math.round((now - t.since) / H)} hours: still working?`, since: t.since });
    else if (t.since < midnight) out.push({ kind: "overnight", text: "Running since yesterday: when did work stop?", since: t.since });
    else if (localMinutes(now, s.tz) > eh * 60 + (em || 0)) out.push({ kind: "past-day-end", text: `Still running after ${s.dayEnd}.`, since: t.since });
  } else if (now - t.since > 2 * H) out.push({ kind: "long-pause", text: `Paused for ${Math.round((now - t.since) / H)} hours: clock out?`, since: t.since });
  return out;
}

// portal/src/apns.ts
var apnsReady = (env) => !!(env.APNS_KEY_P8 && env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_TOPIC);
var b64url = (b) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function apnsJwt(env, now = Date.now()) {
  const cached = await env.PORTAL.get("apnsjwt", "json");
  if (cached && now - cached.at < 50 * 6e4) return cached.jwt;
  const pem = String(env.APNS_KEY_P8).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: env.APNS_KEY_ID }));
  const body = b64url(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: Math.floor(now / 1e3) }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`));
  const jwt = `${head}.${body}.${b64url(sig)}`;
  await env.PORTAL.put("apnsjwt", JSON.stringify({ jwt, at: now }));
  return jwt;
}
var getTokens = async (env) => await env.PORTAL.get("clockapns", "json") ?? [];
async function putToken(env, t) {
  const list = (await getTokens(env)).filter((x) => !(x.device === t.device && x.kind === t.kind && (t.kind === "start" || x.activityId === t.activityId)));
  await env.PORTAL.put("clockapns", JSON.stringify([...list, t].slice(-20)));
}
async function dropTokens(env, pred) {
  await env.PORTAL.put("clockapns", JSON.stringify((await getTokens(env)).filter((t) => !pred(t))));
}
function livePayload(event, st, now = Date.now()) {
  const ts = Math.floor(now / 1e3);
  const content = st ?? { project: "", activity: "", startedAt: ts, running: false, dayStart: ts };
  const aps = { timestamp: ts, event, "content-state": content, "stale-date": ts + 8 * 3600 };
  if (event === "start") {
    aps["attributes-type"] = "ShopClockAttributes";
    aps.attributes = { title: "Shop Clock" };
    aps.alert = { title: "Shop Clock", body: `${content.activity}: ${content.project}` };
  }
  if (event === "end") aps["dismissal-date"] = ts;
  return { aps };
}
async function pushLive(env, st, now = Date.now()) {
  if (!apnsReady(env)) return { sent: 0, skipped: "not set up" };
  const tokens = await getTokens(env);
  const acts = tokens.filter((t) => t.kind === "activity");
  const jobs = acts.length ? acts.map((t) => ({ t, event: st ? "update" : "end" })) : st?.running ? tokens.filter((t) => t.kind === "start").map((t) => ({ t, event: "start" })) : [];
  let sent = 0;
  const jwt = await apnsJwt(env, now);
  for (const { t, event } of jobs) {
    try {
      const res = await fetch(`https://${t.sandbox ? "api.sandbox.push.apple.com" : "api.push.apple.com"}/3/device/${t.token}`, {
        method: "POST",
        headers: { authorization: `bearer ${jwt}`, "apns-push-type": "liveactivity", "apns-topic": `${env.APNS_TOPIC}.push-type.liveactivity`, "apns-priority": "10", "content-type": "application/json" },
        body: JSON.stringify(livePayload(event, st, now))
      });
      if (res.ok) {
        sent++;
        if (event === "end") await dropTokens(env, (x) => x.token === t.token);
      } else if (res.status === 410 || res.status === 400) await dropTokens(env, (x) => x.token === t.token);
      else await logApns(env, `${res.status} ${await res.text().catch(() => "")}`);
    } catch (e) {
      await logApns(env, String(e.message || e));
    }
  }
  return { sent };
}
async function logApns(env, msg) {
  const log = await env.PORTAL.get("apnslog", "json") ?? [];
  await env.PORTAL.put("apnslog", JSON.stringify([...log.slice(-49), { at: Date.now(), msg: msg.slice(0, 300) }]));
}

// portal/src/clockDO.ts
var ShopClock = class {
  constructor(state, _env, now) {
    this.chain = Promise.resolve();
    this.clock = new Clock(state.storage, now);
  }
  async fetch(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Bad request" }, { status: 400 });
    }
    const run = () => this.handle(String(body.method), body.args ?? {}, body.device, body.source);
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => void 0);
    try {
      return Response.json({ ok: true, result: await p });
    } catch (e) {
      const ce = e;
      return Response.json({ ok: false, error: ce.message, detail: ce.detail }, { status: ce.status ?? 500 });
    }
  }
  async handle(method, a, device, source) {
    const c = this.clock;
    const by2 = { device, source };
    switch (method) {
      case "state":
        return c.state();
      case "op":
        return c.apply({ ...a, device: a.device ?? device, source: a.source ?? source });
      case "sync":
        return c.sync((a.ops ?? []).slice(0, 200).map((o) => ({ ...o, device: o.device ?? device, source: o.source ?? source })));
      case "entries":
        return { entries: await c.entries(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5), runs: await c.runs(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5), presence: await c.presence(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5) };
      case "saveEntry":
        return c.saveEntry(String(a.opId), a.entry, a.mode, by2);
      case "deleteEntry":
        return c.deleteEntry(String(a.opId), String(a.id));
      case "assign":
        return c.assign(String(a.opId), a.ids ?? [], a.patch ?? {});
      case "provisional":
        return c.provisional(String(a.opId), a.list ?? [], device);
      case "machine":
        return c.machineOp(String(a.opId), ["stop", "add", "delete"].includes(a.op) ? a.op : "start", { jobId: a.jobId, attended: a.attended, at: a.at, source, start: a.start, end: a.end, id: a.id });
      case "presence":
        return c.presenceOp(String(a.opId), { kind: a.kind === "depart" ? "depart" : "arrive", place: a.place === "jobsite" ? "jobsite" : "shop", ...a.jobId ? { jobId: String(a.jobId) } : {}, at: Number(a.at) || Date.now(), confirmed: !!a.confirmed, source });
      case "syncJobs":
        return c.syncJobs(a.jobs ?? []);
      case "settings":
        return a.patch ? c.saveSettings(a.patch) : c.settings();
      case "import":
        return c.importEntries(a.entries ?? [], a.runs ?? []);
      case "export":
        return c.exportAll();
      case "prune":
        await c.prune();
        return { ok: true };
    }
    throw new ClockError(`Unknown method ${method}`, 404);
  }
};
var DEVICE_METHODS = /* @__PURE__ */ new Set(["state", "op", "sync", "entries", "saveEntry", "deleteEntry", "assign", "machine", "presence", "settings", "apns"]);
var DEVICE_SETTINGS = ["favorites", "lockScreen", "remindAt", "places"];
var MUTATING = /* @__PURE__ */ new Set(["op", "sync", "saveEntry", "deleteEntry", "assign", "provisional", "machine", "syncJobs", "settings", "import"]);
async function clockCall(env, method, args = {}, who = {}, wait) {
  if (!env.CLOCK) throw new ClockError("The Shop Clock isn\u2019t set up on the portal yet (its Durable Object binding, CLOCK, is missing).", 503);
  const stub = env.CLOCK.get(env.CLOCK.idFromName("owner"));
  const res = await stub.fetch("https://clock/rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method, args, ...who }) });
  const j = await res.json();
  if (!j.ok) throw new ClockError(j.error || "The clock refused that.", res.status, j.detail);
  if (MUTATING.has(method) && apnsReady(env)) {
    const p = liveFor(env).then((st) => pushLive(env, st)).catch(() => void 0);
    if (wait) wait(p);
    else await p;
  }
  return j.result;
}
async function liveFor(env) {
  const st = await clockCall(env, "state");
  const t = st.timer;
  if (!t) return null;
  const j = st.jobs.find((x) => x.id === t.jobId);
  const project = t.jobId === SHOP_JOB ? "Shop" : !j ? "Project" : st.settings.lockScreen === "code" ? j.code : j.name;
  return { project, activity: st.activities.find((a) => a.id === t.activity)?.label ?? t.activity, startedAt: Math.floor((t.state === "running" ? t.since : t.since) / 1e3), running: t.state === "running", ...t.state === "paused" ? { pausedAt: Math.floor(t.since / 1e3) } : {}, dayStart: Math.floor(t.day / 1e3) };
}
var DEV = "clockdev:";
var PAIR = "clockpair:";
var hashOf2 = (t) => sha256(`cjc-clock:${t}`);
var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
async function pairCode(env, label) {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const code = [...b].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
  await env.PORTAL.put(PAIR + code, JSON.stringify({ label: label.slice(0, 40) || "Device", at: Date.now() }), { expirationTtl: 900 });
  return { code, expires: Date.now() + 9e5 };
}
async function pair(env, code, kind, label) {
  const c = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (c.length !== 8) return null;
  const p = await env.PORTAL.get(PAIR + c, "json");
  if (!p || Date.now() - p.at > 9e5) return null;
  await env.PORTAL.delete(PAIR + c);
  const token = randomToken(32);
  await env.PORTAL.put(DEV + await hashOf2(token), JSON.stringify({ label: (label || p.label).slice(0, 40), kind: ["kiosk", "ios"].includes(kind) ? kind : "other", createdAt: Date.now() }));
  return token;
}
async function deviceFor(env, token) {
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) return null;
  const h = await hashOf2(token);
  const dev = await env.PORTAL.get(DEV + h, "json");
  return dev ? { id: h.slice(0, 12), dev } : null;
}
async function listDevices(env) {
  const { keys } = await env.PORTAL.list({ prefix: DEV });
  return (await Promise.all(keys.map(async (k) => ({ id: k.name.slice(DEV.length, DEV.length + 12), ...await env.PORTAL.get(k.name, "json") })))).filter((d) => d.label);
}
async function revokeDevice(env, id) {
  const { keys } = await env.PORTAL.list({ prefix: DEV });
  const gone = keys.filter((k) => id === "all" || id.length >= 8 && k.name.slice(DEV.length).startsWith(id));
  for (const k of gone) await env.PORTAL.delete(k.name);
  return gone.length;
}
var cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
var jres = (b, status2 = 200) => new Response(JSON.stringify(b), { status: status2, headers: { "content-type": "application/json", "cache-control": "no-store", ...cors } });
async function clockApi(request, env, method, wait) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  let args = {};
  if (request.method === "POST") {
    try {
      args = await request.json();
    } catch {
      return jres({ ok: false, error: "Bad request" }, 400);
    }
  } else if (request.method === "GET") {
    const q = new URL(request.url).searchParams;
    q.forEach((v, k) => {
      args[k] = v;
    });
  } else return jres({ ok: false, error: "Method not allowed" }, 405);
  if (method === "pair") {
    const token = await pair(env, String(args.code ?? ""), args.kind, args.label ? String(args.label) : void 0);
    return token ? jres({ ok: true, token }) : jres({ ok: false, error: "That code isn\u2019t right or has expired. Make a new one in Cabinet Studio (Job & clock \u2192 Devices)." }, 401);
  }
  const auth = request.headers.get("authorization") ?? "";
  const d = await deviceFor(env, auth.replace(/^Bearer\s+/i, ""));
  if (!d) return jres({ ok: false, error: "This device isn\u2019t paired (or was removed). Pair it again." }, 401);
  if (!DEVICE_METHODS.has(method)) return jres({ ok: false, error: "Not allowed" }, 403);
  const hour = (/* @__PURE__ */ new Date()).toISOString().slice(0, 13);
  const rk = `clockrate:${d.id}:${hour}`;
  const n = Number(await env.PORTAL.get(rk, "json")) || 0;
  if (n >= 600) return jres({ ok: false, error: "Too many requests this hour." }, 429);
  await env.PORTAL.put(rk, JSON.stringify(n + 1), { expirationTtl: 7200 });
  if (!d.dev.lastSeen || Date.now() - d.dev.lastSeen > 36e5) await env.PORTAL.put(DEV + await hashOf2(auth.replace(/^Bearer\s+/i, "")), JSON.stringify({ ...d.dev, lastSeen: Date.now() }));
  const source = d.dev.kind === "ios" ? args.source === "widget" || args.source === "shortcut" ? args.source : "ios" : d.dev.kind === "kiosk" ? "kiosk" : "manual";
  try {
    if (method === "apns") {
      const tok = String(args.token ?? "");
      if (!/^[0-9a-f]{32,200}$/i.test(tok)) return jres({ ok: false, error: "Bad token" }, 400);
      await putToken(env, { kind: args.kind === "activity" ? "activity" : "start", token: tok, ...args.activityId ? { activityId: String(args.activityId).slice(0, 80) } : {}, sandbox: !!args.sandbox, device: d.id, updatedAt: Date.now() });
      return jres({ ok: true, result: { live: apnsReady(env) } });
    }
    if (method === "settings" && args.patch) {
      const patch = Object.fromEntries(Object.entries(args.patch).filter(([k]) => DEVICE_SETTINGS.includes(k)));
      return jres({ ok: true, result: await clockCall(env, "settings", { patch }, { device: d.dev.label, source }, wait) });
    }
    const result = await clockCall(env, method, args, { device: d.dev.label, source }, wait);
    if (method === "state" && d.dev.kind === "ios") {
      const from = new Date(Date.now() - 12 * 36e5).toISOString(), to = new Date(Date.now() + 36 * 36e5).toISOString();
      result.appointments = (await listAppts(env).catch(() => [])).filter((a) => a.start >= from && a.start <= to && !a.cancelled).map((a) => ({ id: a.id, kind: a.kind, start: a.start, ...a.location ? { location: a.location } : {}, who: a.who }));
    }
    return jres({ ok: true, result });
  } catch (e) {
    const ce = e;
    return jres({ ok: false, error: ce.message, detail: ce.detail }, ce.status ?? 500);
  }
}

// portal/src/kioskIcons.ts
var ICON_180 = "iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAIAAACyr5FlAAAENElEQVR42u3du00lQRRF0aaETyD4WHh4RIAIAHKaABBJIGGTDSKB8TBGiOl+n657qta2n6Dq9u5zq/8X1/e3C/ATTQlADpAD5AA5QA6QA+QAOUAOkAMgB8gBcoAcIAfIAXKAHCAHyAGQA+QAOUAOkAPkADlADpAD5AAu55z2x8vrpt/fPD5MWKWLSV7estUGrgwux2mFmFCUAeXYx4kZLBlKjl5ajKrICHJUcGJIS7LlqKnFMIo0ZhjkUMmRWPHECAmTI3pHjFMkSY5eJ7KmPYEWI8fxW+hUW6XOSMhx7MY435YoO7BZ5Dh4A+xZ+ohBjibHYUXvVfGs0WbLcUCtKxQ6dNhJcqTfbzHG/SIV5dhU2SPL+vv/Ousfr+9Hm9mMc7NpeAXP77VQM24eHyLOFmwaZzU/WqgZSxShfjRm8KO0HMObEerH5XiVrT+LlGvL/ZNjTaUGu3d3zXQqCNTqmzEt3YvT6k9+yAdDVk6qrx9tjCKOvT6dTo4Jlxpxi49mxzLNWnJYh0aUq9Wc6lSvPCjbXFposTSXAeXQUIJK1+xDJp53tIK55PhvME4bGyunv3NnkRwoIIfYiAsPyYHycoiNgqXYSQ6nNxKLqa2gthx6Ss2CSA50lcOCI7Sk/ZNDTylbFm0F5AA5kCSH1WhuYTsnh9Vo5eJoKyAHyHESvt6fFYEcv/nx9f789nQ1cxEuefB7bHz7cffnU3LgZ96ermYLEsmxWZF5gmR2Of45l7A+G2awRHLIEnKwhBwn2boscbTiAEdyrOZ7Rz/tFs0Nks5yfLy8FrwwW8SS8d9DGn1R/u7PZ9ndfYfCait7B0lQcyFH/3ZDDpY4lD1oTZq+KFnfKdb/cpavJsxwo+hWSyJK6iTYRAc4kXKM9/jCj0GS1VMsSC1dCySH51NO2Gt2K2bep0OHx6dDoa1sCUPhsRR7W6vkQA05hEdQbEgORMkxbXgUnPjecjjhEVS6Zh8y5UJyFP/Sbk0zuiRun+TQXCLK1aL3Jw1lTDk0l6X895ebHcvUKsqxcp8Y0o+Vk+q7OPMeUuvQwm1lwsVH8aXGN5dZBU1PmizLwz7jFR0h6wfvM15z+RFnRq1D2YH9SDRjWZaL6/vb3K5cfwkSPZ1yJ8E2Fah4hKSLXi45Dtvq1SqbPv7SchyWChVKHDrsMDkO7hq9ap012ng5jllV7Fn0iEEOKMfxq87zbYCyA5tIjlMdmJxqY9QZCTnOdeDa65xb0OWhJDmW/MuzWRcOw+TIVSTxenKkHFmK5N5mEPysbETRo29ACU6O4hEywB2QI8hRypKR7oodSo6+iox3s/SAcuxsycA30I8sx/lEmeSJilnkONKVOZ+vmVQOrME7wUAOkAPkADlADpAD5AA5QA6QAyAHyAFygBwgB8gBcoAcIAfIAZAD5AA5QA6QA+QAOUAOkAPkAJa/OnDwujdqrI8AAAAASUVORK5CYII=";
var ICON_512 = "iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAIAAAB7GkOtAAALsElEQVR42u3dPW5bSRqGUdNganAhzBUxMOCMKxC0AHlN9gIEbUKAY+1G8AYc0GBimvrhLVbV956DCboHg0E3b9X3VF3K9mq7330CIM9nHwGAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACACAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACACAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAcN7aR0BJzw+PC/6/3dzd+kipZ7Xd73wKmPLagACAcS8JCAAY95KAAIChLwYIABj6YoAAgKEvBggAmPtKgACAua8ECADmPkqAAGDuowQIAEY/MoAAYO6jBAgARj8ygABg9CMDCABGPzKAAGDuowQIAEY/MoAAYPQjA3yUPxMY09+jxA0AzAtXAQQAox8ZQAAw+pEBavIdAKa/h44bAKYArgIIAEY/MkB5XgGZ/mBJuAFgn+Mq4CrgBoDpj0WCGwB2Na4CCACmf+QI8wEiAJj+5pTPFgHA6DeSfOYIACaRAeQRIAAYPSaOJ4IAYNAYMZ4RAoDJYqZ4XggApok54tkhAARPELPDc0QAyBoZ5oXHigAQNybMCM8XASBuOhgNHjQCQNZQMA48dASAuEFgCnj6CABx+9/mtwwsAwEgbtvb89aD9SAAxO12W93CsDCm5o+EtMlt8rkN+CD8CXRuAJTdTka/dWKdCABxu3qKLd3uEwv/19eAerwCsplt5lKGekzeBQkA02+em7tb03+uBozzvDRAAJh7+nscrgIaIABkbRgHf1cBDRAAQqe/Z+EqoAECQNYmcfB3FdAAASB0+nsQrgIaIACY/miABlS29hFg9Ac+a1MYNwDHf9Nf8l0CBADTHw3QAAHA9EcDNEAAKLsB/KwnI6wEDRAAHPyxJBAAx39bnbAGuAQIgOlv+qMBCIDpb/qjAQgApj+WCgLg+G9LU3zBuAQIgOlv+qMBCIDpb/qjAQgApj+WEALg+G/rUnwhuQQIgOlv+qMBCACmPxYVAuD4b6MS0gCXAAEw/U1/NAABAEAAHP8d/3EJQAAw/bHYEIDg478NSeEGuAQIgOlv+qMBCAAAAuD47/iPSwACYPuBRYgAZBz/bTzSGuASIAAACIDjP7gEIACmP2gAAgCAADj+g0sAAmCDgSWKADiPgE2HADhbgYUqANhUYLkKAK6iYOsJAM5TYNEKAM4gYAMKAE5SYOkKgNOHLQRdF7BLgAAAIACO/+ASgAAAIADOTWAxIwCunGBLIgBOTGBJCwDOGmBjCgDOSmBhCwAAAoBrJtieAoBrMljeAgCAALhgOh9B/0XuLZAAACAATkZgqSMArpZgqyIAAAiASzFY8AKASyXYsAIAgADgOgyWvQAAIABZvE8E21YAcBEGi18AABAAAASgoKZvEl2BCdd0C/gaQAAAEAAABAAAATjHFwDQmq8BBAAAAQBAAAAQgGp8AQC2gwAAIACD8fMDYCMLAAACwBK88QSbQgAAEAAABAAAAejGTw6A7SwAAAgAS/DTDmBrCAAAAgCAAAAgAAAIAAACAIAAtOKXjcT6/eu7D8GmFgCa8JPOUzTg8B8fhQ1S3tpHACeP/8e//fL1hw8HNwDIvRP4HBAAyM3A0/3m6X7jo6AMr4Dg73x/4//y2IBvP198bggAJFICBACCjv9KQCW+A4Al7wS+JMANAKIz4EKAAMAE2v2IpxIgAOBOoAQIACiBEiAAMIJev8RXCRAAWN67fkOx7j+0c/gHkAEEAPocw8f5J1ECBADSm6QECAAogRIgANBmwioBsfxWEDBNsfw+E7gBgIuLCwECAJeNUSVAAAAlQADA8V8JyOBLYChYAl8XIwDDeX549CFwzQzMVQIbRAD6e9dvJsN0Y1EJbGoOfAcAcfHzJQECQKLj7Es+ESsBAoASKIESRPMdAErwYvz5ksANAFwIXAhcCAQAlEAJlKA6r4CuzU86T1QCb4dsDTcAcCdIvBOInxtAKL9sBHcC21kAgNMl8DkwO6+A4OMZOPxFyVdDCicAQHoJKMwroA78tEPhEtR4O3T9fwWbwg0A3AnADWAAfnKApe4EPgcb2Q0AXAg2E/3T4gZAE954Jl8ITFjbwQ0A3Al8SYAAgBKMUQK3kyheAcEoJTB8ubLVdr/zKZzR9O2kn0/gf7pcCLoUyBbryCsgGPRC0LEECACgBAgAUL0EvoEI5DuA13lHyZiWLYEvAAL5KSCY+E7g2M4lvAKC6TNw+YVASNwA6MAvgmfZC8FEo9ziF4AJeJNI7RKUPP7btm/hFRBULsHhL/wIKW4ALsJE3wkse9wAwIVg8+9/iRsAp3mfSL0LQeHRb8MKwExch+l7J7DgBQAAAcClEmxVAcClGCx1AQBAAFwtnYxgvEXu/Y8AACAAzkdgeSMALphgeyIAAAiAazJY2AKAaybYmAKAsxJY0gKAswbYkgKAExNYzAIAgAC4cjo3Qddl7P2PAAAgAC4B4PiPANhCYOkiAE4fYAMiAE5SYNEiAM4gYOsJAM5TYLkKADYVWKgCgKso2HQCgLMVWKICQL/ziA2G6e/4LwAACIBLADj+IwAaAKY/AgCAALgEgOM/AmDjgUWIAFQ4p9h+hEx/x38BAEAAXAJcAnD8RwA0QAMw/REAGxIsNgQg7BJgW1JymTn+CwAAAuAS4BKA4z8CoAEagOmPAKABWFQIgEuA7cr8y8nxXwA0QAMw/REANABLCAFwCbCBKbx4HP8FQAM0ANMfAdAADcD0RwDQACwVBMAlwMam1CJx/BcADdAATH8EQAM0ANMfAUADsCRoYbXd73wKsRvP4Qsr0A2A0A3g3Gf6m/4CgAZg+pv+AoAGYPqb/hnWPgKO48C2NPpxAyD0TGQ0mP6O/wKABmD6m/71+TFQu9RGtagsKjcA3ANcBUx/098NAJvWvrWKrCI3ANI3jKuA6W/6uwGQPnxtY8vGsnEDIHTzuAqY/qa/GwDpk9eutk6sEwEg+vRte1selsfsvAKaw4DbyRshD8L0dwMgfeba7daD9SAARJ+7bXvLwDIQAHI3v/3v6XtAAkD0FDAIPHQEgOhxYCh40AgA6aPBdPB8EQCiZ4Qx4bEiAKTPCyPDc0QAiJ4dJohnhwCQPkeSp4nnhQBgpmRNFs8IAcCICRo0nggCgIkTNHo8AgQAAyhoEvnMEQCMpIjx5LNFANCA4sPLB4gAoAGY/ggAMoDRz/z8kZA2NlgkbgC4CmD04waArY4lgRsArgIY/QgAMoDRTyFeAWEQeOi4AeAq4Cpg9CMAyABGPwKADGD0U5PvADAyPErcAMBVwOhHAEAGjH4EAJTA3EcAQAaMfgQAZMDoRwCQARkw+hEAlABzHwFABjD6EQCUAHMfAUAJMPcRAJQAcx8BQAkw9xEAxMDQBwFADAx9EADEwNAHAUASjHsQABghCcY9AgCV22DKIwAA1OHPBAYQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQAQAB8BgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAMAr/gBUmG3g2ngUAwAAAABJRU5ErkJggg==";

// portal/src/kiosk.ts
var kioskManifest = () => JSON.stringify({
  name: "Shop Clock",
  short_name: "Shop Clock",
  start_url: "/clock",
  scope: "/clock",
  display: "standalone",
  orientation: "any",
  background_color: "#16201b",
  theme_color: "#2b4a3c",
  icons: [{ src: "/clock/icon-180.png", sizes: "180x180", type: "image/png" }, { src: "/clock/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }]
});
var kioskIcon = (size) => Uint8Array.from(atob(size === 180 ? ICON_180 : ICON_512), (c) => c.charCodeAt(0));
var kioskSw = String.raw`
var C = 'shopclock-v1';
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(['/clock', '/clock/manifest.webmanifest', '/clock/icon-180.png']); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); })); })); self.clients.claim(); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.indexOf('/clock/api/') === 0 || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) { var copy = r.clone(); caches.open(C).then(function (c) { c.put(e.request, copy); }); return r; }).catch(function () { return caches.match(e.request).then(function (m) { return m || caches.match('/clock'); }); }));
});`;
function kioskPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Shop Clock">
<meta name="theme-color" content="#2b4a3c">
<link rel="manifest" href="/clock/manifest.webmanifest"><link rel="apple-touch-icon" href="/clock/icon-180.png">
<title>Shop Clock</title>
<style>
:root{--bg:#f4f1ea;--card:#fff;--ink:#16201b;--muted:#5d6a63;--line:#d9d4c8;--accent:#2b4a3c;--accent-ink:#fff;--warn:#b5541b;--warn-bg:#fde9da;--ok:#2f7a4f;--pause:#8a6d1c;--btn:#e9e4d8}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#121815;--card:#1c2420;--ink:#eef2ee;--muted:#9aa8a0;--line:#2d3833;--accent:#5fa37e;--accent-ink:#0d1410;--warn:#f0995e;--warn-bg:#3a2417;--ok:#6cc08f;--pause:#e1c062;--btn:#26302b}}
:root[data-theme=dark]{--bg:#121815;--card:#1c2420;--ink:#eef2ee;--muted:#9aa8a0;--line:#2d3833;--accent:#5fa37e;--accent-ink:#0d1410;--warn:#f0995e;--warn-bg:#3a2417;--ok:#6cc08f;--pause:#e1c062;--btn:#26302b}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--ink);font:18px/1.35 -apple-system,system-ui,"Segoe UI",sans-serif;-webkit-user-select:none;user-select:none}
body{padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
button{font:inherit;color:inherit;border:0;border-radius:14px;background:var(--btn);padding:14px;min-height:64px;cursor:pointer;touch-action:manipulation}
button:active{transform:scale(.98);filter:brightness(.95)}
.wrap{max-width:1100px;margin:0 auto;display:grid;gap:12px}
.now{background:var(--card);border-radius:18px;padding:16px 18px;display:grid;gap:4px;border:2px solid var(--line)}
.now.running{border-color:var(--ok)}.now.paused{border-color:var(--pause)}
.status{font-size:15px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.now.running .status{color:var(--ok)}.now.paused .status{color:var(--pause)}
.proj{font-size:clamp(24px,5vw,40px);font-weight:700;line-height:1.1;word-break:break-word}
.act{font-size:clamp(22px,4.4vw,34px);color:var(--accent);font-weight:600}
.elapsed{font-size:clamp(56px,14vw,120px);font-weight:700;font-variant-numeric:tabular-nums;line-height:1;letter-spacing:-.02em}
.sub{color:var(--muted);font-size:16px}
.row{display:flex;gap:10px;flex-wrap:wrap}.row>button{flex:1 1 140px}
.big{font-size:22px;font-weight:700;min-height:84px}
.go{background:var(--accent);color:var(--accent-ink)}
.stop{background:var(--warn);color:#fff}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
.grid button{min-height:92px;font-size:20px;font-weight:650;text-align:left;display:flex;align-items:flex-end}
.grid button.on{background:var(--accent);color:var(--accent-ink)}
.alert{background:var(--warn-bg);color:var(--ink);border:2px solid var(--warn);border-radius:16px;padding:14px;display:grid;gap:10px}
.alert b{font-size:20px}
.bar{display:flex;justify-content:space-between;align-items:center;gap:8px;color:var(--muted);font-size:15px}
.bar button{min-height:44px;padding:8px 14px;font-size:15px}
.net{padding:4px 10px;border-radius:99px;background:var(--btn)}.net.off{background:var(--warn);color:#fff}
.today{background:var(--card);border-radius:16px;padding:12px 16px}
.today h3{margin:0 0 6px;font-size:16px;color:var(--muted);font-weight:600}
.today ul{list-style:none;margin:0;padding:0}.today li{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--line);font-size:16px}
.tag{font-size:12px;padding:1px 6px;border-radius:6px;background:var(--btn);color:var(--muted);margin-left:6px}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;z-index:5}
.sheet{background:var(--bg);width:100%;max-width:760px;max-height:88vh;overflow:auto;border-radius:20px 20px 0 0;padding:16px 16px max(20px,env(safe-area-inset-bottom));display:grid;gap:10px}
.sheet h2{margin:0;font-size:22px}
.sheet input[type=search],.sheet input[type=text],.sheet input[type=time]{font:inherit;font-size:22px;padding:14px;border-radius:12px;border:2px solid var(--line);background:var(--card);color:var(--ink);width:100%}
.list{display:grid;gap:8px}.list button{text-align:left;min-height:68px;font-size:20px}
.list button small{display:block;color:var(--muted);font-size:14px}
.star{float:right;font-size:24px;opacity:.35}.star.on{opacity:1;color:var(--pause)}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:12px 18px;border-radius:12px;z-index:9;font-size:17px;max-width:90vw}
.pairbox{max-width:520px;margin:10vh auto;background:var(--card);border-radius:18px;padding:22px;display:grid;gap:12px}
.pairbox input{font:inherit;font-size:30px;letter-spacing:.2em;text-transform:uppercase;text-align:center;padding:14px;border-radius:12px;border:2px solid var(--line);background:var(--bg);color:var(--ink)}
.machine{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:var(--card);border-radius:16px;padding:10px 14px}
.machine b{flex:1 1 auto}.machine button{min-height:56px}
label.chk{display:flex;gap:8px;align-items:center;font-size:16px}
label.chk input{width:26px;height:26px}
@media (min-width:900px){.wrap{grid-template-columns:1.1fr 1fr;align-items:start}.now,.alert,.ctl{grid-column:1}.acts{grid-column:2;grid-row:1/span 4}.today,.machine,.bar{grid-column:1/-1}}
</style></head><body><div id="app"></div>
<script>
(function () {
  var API = '/clock/api/';
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } return null; }
  function jget(k, d) { try { var v = ls(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  var token = ls('shopclock.token');
  var queue = jget('shopclock.queue', []);
  var st = jget('shopclock.state', null);
  var prefs = jget('shopclock.prefs', {});
  var offset = 0, online = true, busy = false, modal = null, toastT = 0, lastErr = '';
  var app = document.getElementById('app');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function save() { ls('shopclock.queue', JSON.stringify(queue)); ls('shopclock.state', JSON.stringify(st)); ls('shopclock.prefs', JSON.stringify(prefs)); }
  function oid() { return 'k-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
  function now() { return Date.now() + offset; }
  function toast(t) { var d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); clearTimeout(toastT); toastT = setTimeout(function () { d.remove(); }, 4000); }
  function api(m, body) {
    return fetch(API + m, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: 'The portal didn\u2019t answer properly.' }; }).then(function (j) {
        if (r.status === 401 && m !== 'pair') { token = null; ls('shopclock.token', null); render(); }
        if (!j.ok) { var e = new Error(j.error || 'Refused'); e.status = r.status; e.refused = true; throw e; }
        return m === 'pair' ? j : j.result;
      });
    });
  }
  function act(id) { var a = st && (st.activities || []).filter(function (x) { return x.id === id; })[0]; return a || { id: id, label: id, project: true }; }
  function job(id) { if (id === 'shop') return { id: 'shop', name: 'Shop and business', code: 'SHOP' }; var j = st && (st.jobs || []).filter(function (x) { return x.id === id; })[0]; return j || { id: id, name: 'Project', code: '' }; }
  function hms(ms) { var s = Math.max(0, Math.floor(ms / 1000)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function hm(t) { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function dur(ms) { var m = Math.round(ms / 60000); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + 'm'; }

  /* What a change does, here and now, before the portal confirms it (it decides, when it answers) */
  function local(op) {
    var t = st.timer, last = st.last || (t ? { jobId: t.jobId, activity: t.activity } : null), at = op.at;
    function close() { if (t && t.state === 'running' && at > t.since) st.today.push({ id: 'local-' + op.opId, jobId: t.jobId, phase: t.activity, start: t.since, end: at, status: 'confirmed', local: true }); }
    function run(j, a) { if (t && t.state === 'running' && t.jobId === j && t.activity === a) return; close(); st.timer = { state: 'running', jobId: j, activity: a, since: at, day: t ? t.day : at }; st.last = { jobId: j, activity: a }; }
    if (op.op === 'stop') { close(); st.timer = null; }
    else if (op.op === 'pause' || op.op === 'break') { close(); st.timer = { state: 'paused', jobId: t.jobId, activity: t.activity, since: at, day: t.day, paused: op.op }; }
    else if (op.op === 'resume' || op.op === 'resumeLast') { var l = t || last; run(l.jobId, l.activity); }
    else if (op.op === 'switchActivity') { var a = act(op.activity); run(a.project ? (op.jobId || (t ? t.jobId : last && last.jobId)) : 'shop', a.id); }
    else if (op.op === 'switchJob') { run(op.jobId, op.activity || (t ? t.activity : last.activity)); }
    else if (op.op === 'start') { run(op.jobId, op.activity); }
  }
  function send(op) {
    op.opId = oid(); op.at = now();
    try { local(op); } catch (e) { /* the portal decides */ }
    queue.push({ m: 'op', body: op }); save(); render(); flush();
  }
  function sendMachine(body) { body.opId = oid(); body.at = now(); queue.push({ m: 'machine', body: body }); if (body.op === 'start') st.machine = { jobId: body.jobId, since: body.at, attended: body.attended }; else st.machine = null; save(); render(); flush(); }
  function flush() {
    if (busy || !token) return;
    if (!queue.length) return refresh();
    busy = true;
    var ops = []; while (queue.length && queue[0].m === 'op' && ops.length < 50) ops.push(queue[0].body), queue.shift();
    var p = ops.length ? api('sync', { ops: ops }).then(function (r) { r.results.forEach(function (x) { if (!x.ok) toast(x.error); }); took(r.state); })
      : api(queue[0].m, queue[0].body).then(function () { queue.shift(); }, function (e) { if (e.refused) { toast(e.message); queue.shift(); } else throw e; });
    p.then(function () { online = true; busy = false; save(); if (queue.length) flush(); else refresh(); }, function (e) {
      busy = false;
      if (e.refused) { toast(e.message); save(); refresh(); return; }
      // Offline: put them back, in order, and try again shortly
      queue = ops.map(function (o) { return { m: 'op', body: o }; }).concat(queue); online = false; save(); render();
    });
  }
  function took(s) { if (!s) return; offset = s.now - Date.now(); st = s; online = true; save(); render(); }
  function refresh() { if (!token || busy) return; api('state').then(took, function (e) { if (!e.refused) { online = false; render(); } }); }

  /* ---------- Screens ---------- */
  function pairScreen() {
    app.innerHTML = '<div class="pairbox"><h1 style="margin:0">Shop Clock</h1><p class="sub">In Cabinet Studio, open Job &amp; clock \u2192 Devices \u2192 Pair a device, and type the code here.</p>' +
      '<input id="code" maxlength="9" autocomplete="off" autocapitalize="characters" placeholder="CODE"><input id="name" type="text" placeholder="This device (e.g. Shop tablet)" style="font-size:20px;letter-spacing:0;text-transform:none">' +
      '<button class="big go" id="pair">Pair</button><p class="sub" id="perr">' + esc(lastErr) + '</p></div>';
    document.getElementById('pair').onclick = function () {
      var code = document.getElementById('code').value, name = document.getElementById('name').value || 'Shop tablet';
      fetch(API + 'pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code, kind: 'kiosk', label: name }) }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok) { lastErr = j.error; return pairScreen(); }
        token = j.token; ls('shopclock.token', token); lastErr = ''; refresh();
      }, function () { lastErr = 'No connection. Pairing needs the internet once.'; pairScreen(); });
    };
  }
  function render() {
    var old = document.querySelectorAll('.modal'); for (var i = 0; i < old.length; i++) old[i].remove();
    if (!token) return pairScreen();
    if (!st) { app.innerHTML = '<div class="pairbox"><p>Loading the clock\u2026</p></div>'; return; }
    var t = st.timer, n = now();
    var cls = t ? t.state : 'idle';
    var head = t ? '<div class="status">' + (t.state === 'running' ? 'Working' : t.paused === 'break' ? 'On a break' : 'Paused') + '</div><div class="proj">' + esc(job(t.jobId).name) + '</div><div class="act">' + esc(act(t.activity).label) + '</div><div class="elapsed" id="el">' + hms(n - t.since) + '</div><div class="sub">' + (t.state === 'running' ? 'since ' + hm(t.since) : 'paused at ' + hm(t.since)) + ' \xB7 clocked in ' + hm(t.day) + '</div>'
      : '<div class="status">Not clocked in</div><div class="proj">' + (st.last ? esc(job(st.last.jobId).name) : 'Pick a project') + '</div><div class="act">' + (st.last ? esc(act(st.last.activity).label) : '') + '</div><div class="elapsed">0:00:00</div>';
    var al = (st.alerts || []).filter(function (a) { return !(prefs.ack && prefs.ack.since === a.since && n - prefs.ack.at < 2 * 3600e3); })[0];
    var alert = al ? '<div class="alert"><b>' + esc(al.text) + '</b><div class="row"><button class="big" data-a="still">Still working</button><button class="big stop" data-a="stopat">It stopped at\u2026</button></div></div>' : '';
    var ctl = t ? (t.state === 'running' ? '<div class="row ctl"><button class="big" data-a="break">Break</button><button class="big" data-a="pause">Pause</button><button class="big stop" data-a="out">Clock out</button></div>'
      : '<div class="row ctl"><button class="big go" data-a="resume">Resume</button><button class="big stop" data-a="out">Clock out</button></div>')
      : '<div class="row ctl"><button class="big go" data-a="startlast"' + (st.last ? '' : ' disabled') + '>' + (st.last ? 'Start: ' + esc(act(st.last.activity).label) : 'Start') + '</button><button class="big" data-a="proj">Pick project</button></div>';
    var favs = (st.favorites || []).map(act).filter(function (a) { return a && a.label; });
    var grid = '<div class="acts"><div class="bar"><span>' + (t ? 'Switch to' : 'Start') + (t || st.last ? ' (' + esc(job(t ? t.jobId : st.last.jobId).name) + ')' : '') + '</span><button data-a="proj">Change project</button></div><div class="grid">' +
      favs.map(function (a) { return '<button data-act="' + esc(a.id) + '" class="' + (t && t.state === 'running' && t.activity === a.id ? 'on' : '') + '">' + esc(a.label) + '</button>'; }).join('') + '<button data-a="more">More\u2026</button></div></div>';
    var m = st.machine;
    var mach = '<div class="machine"><b>CNC ' + (m ? 'running ' + hms(n - m.since) + (m.attended ? ' (attended)' : '') : 'idle') + '</b>' + (m ? '<button data-a="cncstop">CNC stop</button>' : '<button data-a="cncstart">CNC start</button><label class="chk"><input type="checkbox" id="att"' + (prefs.attended ? ' checked' : '') + '> I\u2019ll stand at it</label>') + '</div>';
    var today = (st.today || []).slice().sort(function (a, b) { return b.start - a.start; });
    var total = today.reduce(function (s, e) { return s + (e.end - e.start); }, 0) + (t && t.state === 'running' ? n - t.since : 0);
    var tl = '<div class="today"><h3>Today \xB7 ' + dur(total) + '</h3><ul>' + today.slice(0, 12).map(function (e) { return '<li><span>' + hm(e.start) + '\u2013' + hm(e.end) + ' ' + esc(act(e.phase).label) + (e.status === 'provisional' ? '<span class="tag">detected</span>' : '') + (e.review ? '<span class="tag">check</span>' : '') + '</span><span>' + esc(job(e.jobId).name) + ' \xB7 ' + dur(e.end - e.start) + '</span></li>'; }).join('') + '</ul></div>';
    var bar = '<div class="bar"><span class="net' + (online ? '' : ' off') + '">' + (online ? 'Up to date' : 'Offline') + (queue.length ? ' \xB7 ' + queue.length + ' waiting' : '') + '</span><span><button data-a="wake">' + (prefs.wake ? 'Screen stays on' : 'Keep screen on') + '</button> <button data-a="settings">Settings</button></span></div>';
    app.innerHTML = '<div class="wrap"><div class="now ' + cls + '">' + head + '</div>' + alert + ctl + grid + mach + tl + bar + '</div>';
    if (modal) modal();
  }
  function sheet(title, inner, wire) {
    modal = function () {
      var d = document.createElement('div'); d.className = 'modal'; d.innerHTML = '<div class="sheet"><div class="bar"><h2>' + esc(title) + '</h2><button data-x="1">Close</button></div>' + inner + '</div>';
      d.onclick = function (e) { if (e.target === d || e.target.getAttribute('data-x')) { modal = null; render(); } };
      document.body.appendChild(d); wire(d);
    };
    render();
  }
  function closeSheet() { modal = null; render(); }
  function projects(then) {
    var jobs = (st.jobs || []).slice();
    var recent = (st.today || []).map(function (e) { return e.jobId; });
    jobs.sort(function (a, b) { return (recent.indexOf(b.id) >= 0) - (recent.indexOf(a.id) >= 0); });
    var list = function (q) { return jobs.filter(function (j) { return !q || (j.name + ' ' + (j.client || '') + ' ' + j.code).toLowerCase().indexOf(q.toLowerCase()) >= 0; }).map(function (j) { return '<button data-j="' + esc(j.id) + '">' + esc(j.name) + '<small>' + esc(j.client || '') + ' ' + esc(j.code) + '</small></button>'; }).join('') + '<button data-j="shop">Shop and business<small>marketing, the books, maintenance</small></button>'; };
    sheet('Project', '<input type="search" id="q" placeholder="Search"><div class="list" id="pl">' + list('') + '</div>', function (d) {
      var q = d.querySelector('#q'); q.oninput = function () { d.querySelector('#pl').innerHTML = list(q.value); };
      d.querySelector('#pl').onclick = function (e) { var b = e.target.closest('[data-j]'); if (!b) return; closeSheet(); then(b.getAttribute('data-j')); };
    });
  }
  function needsProject(a, then) { var t = st.timer, l = st.last; var cur = t ? t.jobId : l && l.jobId; if (a.project && (!cur || cur === 'shop')) projects(function (j) { then(j); }); else then(null); }
  function choose(id) {
    var a = act(id);
    needsProject(a, function (j) {
      if (st.timer) send(j ? { op: 'start', jobId: j, activity: a.id } : { op: 'switchActivity', activity: a.id });
      else send({ op: 'start', jobId: j || (a.project ? st.last && st.last.jobId : 'shop'), activity: a.id });
    });
  }
  function more() {
    var favs = st.favorites || [];
    var items = function () { return (st.activities || []).filter(function (a) { return a.kind !== 'machine' && a.kind !== 'break'; }).map(function (a) { return '<button data-act="' + esc(a.id) + '">' + esc(a.label) + '<span class="star' + (favs.indexOf(a.id) >= 0 ? ' on' : '') + '" data-star="' + esc(a.id) + '">\u2605</span><small>' + (a.project ? 'on a project' : 'the shop\u2019s own time') + '</small></button>'; }).join(''); };
    sheet('Activities', '<p class="sub">Tap to switch. Tap \u2605 to put it on the main screen.</p><div class="list" id="al">' + items() + '</div>', function (d) {
      d.querySelector('#al').onclick = function (e) {
        var s = e.target.closest('[data-star]');
        if (s) { e.stopPropagation(); var id = s.getAttribute('data-star'); favs = favs.indexOf(id) >= 0 ? favs.filter(function (x) { return x !== id; }) : favs.concat([id]); st.favorites = favs; save(); d.querySelector('#al').innerHTML = items(); api('settings', { patch: { favorites: favs } }).then(function () { refresh(); }, function (er) { toast(er.message); }); return; }
        var b = e.target.closest('[data-act]'); if (b) { closeSheet(); choose(b.getAttribute('data-act')); }
      };
    });
  }
  function stopAt() {
    var t = st.timer; var def = new Date(Math.min(now(), t.since + 8 * 3600e3));
    var v = (def.getHours() < 10 ? '0' : '') + def.getHours() + ':' + (def.getMinutes() < 10 ? '0' : '') + def.getMinutes();
    sheet('When did work stop?', '<p class="sub">Started ' + hm(t.since) + ' on ' + new Date(t.since).toLocaleDateString() + '.</p><input type="time" id="tm" value="' + v + '"><button class="big stop" id="ok">Clock out at that time</button>', function (d) {
      d.querySelector('#ok').onclick = function () {
        var p = d.querySelector('#tm').value.split(':'); var at = new Date(t.since); at.setHours(+p[0], +p[1], 0, 0); if (at.getTime() < t.since) at.setDate(at.getDate() + 1);
        closeSheet(); var op = { op: 'stop' }; op.opId = oid(); op.at = Math.min(at.getTime(), now()); try { local(op); } catch (e) {} queue.push({ m: 'op', body: op }); save(); render(); flush();
      };
    });
  }
  function settings() {
    sheet('Settings', '<div class="list"><button id="lk">Lock Screen shows: ' + ((st.settings && st.settings.lockScreen) === 'code' ? 'project codes' : 'project names') + '<small>On the iPhone\u2019s Lock Screen and Live Activity</small></button><button id="th">Theme: ' + (prefs.theme || 'automatic') + '</button><button id="sy">Sync now<small>' + queue.length + ' changes waiting</small></button><button id="up" class="stop">Unpair this device</button></div>', function (d) {
      d.querySelector('#lk').onclick = function () { var v = (st.settings && st.settings.lockScreen) === 'code' ? 'name' : 'code'; api('settings', { patch: { lockScreen: v } }).then(function () { closeSheet(); refresh(); }, function (e) { toast(e.message); }); };
      d.querySelector('#th').onclick = function () { prefs.theme = prefs.theme === 'dark' ? 'light' : prefs.theme === 'light' ? '' : 'dark'; theme(); save(); closeSheet(); };
      d.querySelector('#sy').onclick = function () { closeSheet(); flush(); };
      d.querySelector('#up').onclick = function () { if (queue.length && !confirm(queue.length + ' changes haven\u2019t reached the portal yet. Unpair anyway?')) return; token = null; ls('shopclock.token', null); queue = []; save(); closeSheet(); };
    });
  }
  function theme() { if (prefs.theme) document.documentElement.setAttribute('data-theme', prefs.theme); else document.documentElement.removeAttribute('data-theme'); }
  var wl = null;
  function wake() { if (!prefs.wake || !navigator.wakeLock || document.visibilityState !== 'visible') return; navigator.wakeLock.request('screen').then(function (l) { wl = l; }, function () {}); }

  app.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var a = b.getAttribute('data-a'), id = b.getAttribute('data-act');
    if (id) return choose(id);
    if (a === 'break') send({ op: 'break' });
    else if (a === 'pause') send({ op: 'pause' });
    else if (a === 'resume') send({ op: 'resume' });
    else if (a === 'startlast') send({ op: 'resumeLast' });
    else if (a === 'out') sheet('Clock out?', '<button class="big stop" id="ok">Clock out now</button><button class="big" id="at">It stopped earlier\u2026</button>', function (d) { d.querySelector('#ok').onclick = function () { closeSheet(); send({ op: 'stop' }); }; d.querySelector('#at').onclick = function () { closeSheet(); stopAt(); }; });
    else if (a === 'proj') projects(function (j) { var t = st.timer, l = st.last; var actId = t ? t.activity : l && l.activity; var ac = actId && act(actId); if (ac && (ac.project || j === 'shop')) send({ op: t ? 'switchJob' : 'start', jobId: j, activity: ac.id }); else { st.last = { jobId: j, activity: actId || '' }; save(); more(); } });
    else if (a === 'more') more();
    else if (a === 'still') { prefs.ack = { since: st.alerts[0].since, at: now() }; save(); render(); }
    else if (a === 'stopat') stopAt();
    else if (a === 'cncstart') { prefs.attended = document.getElementById('att').checked; sendMachine({ op: 'start', jobId: st.timer ? st.timer.jobId : st.last && st.last.jobId, attended: prefs.attended }); }
    else if (a === 'cncstop') sendMachine({ op: 'stop' });
    else if (a === 'wake') { prefs.wake = !prefs.wake; save(); if (prefs.wake) wake(); else if (wl) { wl.release(); wl = null; } render(); }
    else if (a === 'settings') settings();
  });
  setInterval(function () { var el = document.getElementById('el'); if (el && st && st.timer) el.textContent = hms(now() - st.timer.since); }, 1000);
  setInterval(function () { if (document.visibilityState === 'visible') flush(); }, 10000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { flush(); wake(); } });
  window.addEventListener('online', flush);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/clock/sw.js', { scope: '/clock' }).catch(function () {});
  theme(); render(); flush(); wake();
})();
</script></body></html>`;
}

// portal/src/worker.ts
var html = (body, status2 = 200) => new Response(body, { status: status2, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer", "content-security-policy": "frame-ancestors 'none'", "x-content-type-options": "nosniff", "x-frame-options": "DENY" } });
var json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
var worker_default = {
  async fetch(request, env0, ctx) {
    const env = Object.fromEntries(Object.entries(env0).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
    if (env.PORTAL && !(env.DBX_APP_KEY && env.DBX_APP_SECRET)) {
      const a = await env.PORTAL.get("dbxapp", "json");
      if (a?.key && a.secret) {
        env.DBX_APP_KEY = a.key;
        env.DBX_APP_SECRET = a.secret;
      }
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (!env.PORTAL) return setupPage("Almost there", "<p>The portal is running, but its storage isn\u2019t connected. In Cloudflare open this worker\u2019s <b>Settings \u2192 Bindings</b>, add a <b>KV namespace</b> binding named <code>PORTAL</code> (create a namespace called <b>cjc-portal</b> if you don\u2019t have one), then reload this page.</p>");
    const m = path.match(/^\/p\/([A-Za-z0-9_-]+)(?:\/(img|doc|visit)\/([A-Za-z0-9_-]+)(?:\.ics)?|\/(agreement|sign|cancel|drawings|comment|model|model\.glb|approve|select))?$/);
    if (m) return client(request, env, m[1], m[2] ?? m[4] ?? "", m[3] ?? "");
    const rc = path.match(/^\/p\/([A-Za-z0-9_-]+)\/receipt\/([A-Za-z0-9_-]+)$/);
    if (rc) {
      const job = await jobByToken(env, rc[1]);
      const inv = job?.invoices?.find((i) => i.id === rc[2] && i.balance < i.amount);
      if (!job || !inv) return html(simplePage("Receipt not found", "There\u2019s no payment on record here yet. Contact CJC Custom Carpentry if you have questions.", await getShop(env)), 404);
      return html(receiptPage(job, inv, await getShop(env)));
    }
    const co = path.match(/^\/p\/([A-Za-z0-9_-]+)\/change\/([A-Za-z0-9_-]+)(?:\/(sign|decline))?$/);
    if (co) return changeOrder(request, env, co[1], co[2], co[3] ?? "");
    const key = String(env.SHOP_KEY || "").trim();
    const cal = path.match(/^\/cal\/([a-f0-9]{32})\.ics$/);
    const next = String(env.SHOP_KEY_NEXT || "").trim();
    const keys = [key, next].filter(Boolean);
    if (cal) {
      if (!keys.length || !(await Promise.all(keys.map(feedCode))).includes(cal[1])) return new Response("Not found", { status: 404 });
      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      const appts = (await listAppts(env)).filter((a) => a.start >= since && !a.cancelled);
      return new Response(calendar(appts, "CJC Jobs"), { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store" } });
    }
    if (path === "/" || path === "/setup") return setup(request, url, key, next);
    if (path === "/qb/start" || path === "/dropbox/start") {
      const t = url.searchParams.get("t") || "";
      const which = path.startsWith("/qb") ? "qb" : "dbx";
      const exp = t ? Number(await env.PORTAL.get(`${which}link:${t}`, "json")) : 0;
      if (!exp || exp < Date.now()) return setupPage("That link has expired", "<p>Ask Claude (or Cabinet Studio) for a new connect link; each one works once, for 15 minutes.</p>");
      if (which === "dbx" && !dbxReady(env)) {
        if (request.method === "POST") {
          const f = await request.formData();
          const k = String(f.get("app_key") || "").trim(), sec = String(f.get("app_secret") || "").trim();
          if (!/^[a-z0-9]{10,20}$/i.test(k) || !/^[a-z0-9]{10,20}$/i.test(sec)) return setupPage("Those don\u2019t look right", "<p>Copy the <b>App key</b> and <b>App secret</b> from your Dropbox app\u2019s Settings page (the secret appears after you click <b>Show</b>).</p>" + dbxKeysForm(t, url));
          await env.PORTAL.put("dbxapp", JSON.stringify({ key: k, secret: sec }));
          env.DBX_APP_KEY = k;
          env.DBX_APP_SECRET = sec;
        } else return setupPage("Connect Dropbox for photos", dbxKeysForm(t, url));
      }
      await env.PORTAL.delete(`${which}link:${t}`);
      if (which === "qb") {
        if (!qbReady(env)) return setupPage("QuickBooks isn\u2019t set up", "<p>The QuickBooks keys aren\u2019t in the portal yet.</p>");
        return Response.redirect(await connectUrl(env, url.origin), 302);
      }
      if (!dbxReady(env)) return setupPage("Dropbox isn\u2019t set up", "<p>The Dropbox keys aren\u2019t in the portal yet.</p>");
      return Response.redirect(await dbxConnectUrl(env, url.origin), 302);
    }
    if (path === "/clock") return new Response(kioskPage(), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-robots-tag": "noindex", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'", "x-content-type-options": "nosniff" } });
    if (path === "/clock/manifest.webmanifest") return new Response(kioskManifest(), { headers: { "content-type": "application/manifest+json", "cache-control": "max-age=3600" } });
    if (path === "/clock/sw.js") return new Response(kioskSw, { headers: { "content-type": "text/javascript", "cache-control": "no-cache", "service-worker-allowed": "/clock" } });
    if (path === "/clock/icon-180.png" || path === "/clock/icon-512.png") return new Response(kioskIcon(path.includes("512") ? 512 : 180), { headers: { "content-type": "image/png", "cache-control": "max-age=86400" } });
    const ck = path.match(/^\/clock\/api\/([a-zA-Z]+)$/);
    if (ck) return clockApi(request, env, ck[1], ctx ? (p2) => ctx.waitUntil(p2) : void 0);
    const fin = path.match(/^\/fin\/([A-Za-z0-9_-]+)$/);
    if (fin) return finConnector(request, env, fin[1]);
    if (path === "/fin") {
      const pg = await finAdmin(request, env, url, async (pasted) => !!pasted && keys.length > 0 && (await Promise.all(keys.map(shopCode))).includes(await shopCode(pasted)));
      return setupPage(pg.title, pg.body);
    }
    if (path === "/qb" || path === "/qb/connect" || path === "/qb/callback") return qbPage(request, env, url, key, path);
    if (path === "/dropbox" || path === "/dropbox/callback") return dbxPage(request, env, url, key, path);
    if (path === "/legal/eula" || path === "/legal/privacy") return html(legalPage(path.endsWith("eula")));
    if (path === "/studio") return html(studioPage());
    const codes = await Promise.all(keys.map(shopCode));
    let p = path;
    try {
      p = decodeURIComponent(p);
    } catch {
    }
    if (!codes.length || !codes.some((c) => p === `/${c}`)) return new Response("Not found", { status: 404 });
    if (request.method === "GET") return new Response("CJC client portal connector is running.\n", { headers: { "content-type": "text/plain" } });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    let msg;
    try {
      msg = await request.json();
    } catch {
      return json(rpcErr(null, -32700, "Parse error"));
    }
    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map((x) => rpc2(x, env, url)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const res = await rpc2(msg, env, url);
    return res ? json(res) : new Response(null, { status: 202 });
  }
};
async function client(request, env, token, what, id) {
  const job = await jobByToken(env, token);
  const shop = await getShop(env);
  if (!job) return html(simplePage("Link not found", "This project link isn\u2019t active. Contact CJC Custom Carpentry for a new one.", shop), 404);
  if (what === "img" || what === "doc") {
    const key = what === "img" ? `img:${job.jobId}:${id}` : `doc:${id}`;
    const known = what === "img" ? job.renderings.some((r) => r.id === id) : shop.docs.some((d) => d.id === id);
    const got = known ? await env.PORTAL.getWithMetadata(key, "arrayBuffer") : { value: null, metadata: null };
    if (!got.value) return new Response("Not found", { status: 404 });
    const meta = got.metadata ?? {};
    return new Response(got.value, { headers: { "content-type": meta.mimeType || "application/octet-stream", "cache-control": "private, max-age=3600", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" } });
  }
  if (what === "visit") {
    const a = (await listAppts(env)).find((x) => x.id === id && x.jobId === job.jobId && x.share && !x.cancelled);
    if (!a) return new Response("Not found", { status: 404 });
    return new Response(calendar([a], shop.company[0] || "CJC Custom Carpentry", true, shop.company[0] || "CJC Custom Carpentry"), { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${apptLabel[a.kind]}.ics"`, "cache-control": "no-store" } });
  }
  if (what === "agreement") {
    await freshInvoices(env, job, 5 * 6e4);
    return html(agreementPage(job, shop));
  }
  if (what === "drawings") {
    const set = canSeeDesign(job) && job.drawings ? await env.PORTAL.get(`dwg:${job.jobId}`, "arrayBuffer") : null;
    if (!set) return html(simplePage("Drawings aren\u2019t ready yet", "Your drawings will appear here once they\u2019re ready for your review.", shop), 404);
    const doc = new TextDecoder().decode(set);
    if (new URL(request.url).searchParams.has("print")) return html(isDraft(job) ? doc.replace(/<body([^>]*)>/i, `<body$1><div style="position:fixed;top:0;left:0;right:0;z-index:9;text-align:center;font:600 13px system-ui,sans-serif;color:#9a3412;background:#fff7ed;border-bottom:1px solid #fdba74;padding:4px">DRAFT for discussion \xB7 not for construction \xB7 no price yet</div>`) : doc);
    const split = await env.PORTAL.get(`dwgs:${job.jobId}`, "json");
    return html(drawingsPage(job, shop, token, doc, new URL(request.url).searchParams.has("sent"), split, new URL(request.url).searchParams.get("why") ?? ""));
  }
  if (what === "model" || what === "model.glb") {
    const ok2 = canSeeDesign(job) && job.model;
    if (what === "model.glb") {
      const glb = ok2 ? await env.PORTAL.get(`glb:${job.jobId}`, "arrayBuffer") : null;
      if (!glb) return new Response("Not found", { status: 404 });
      return new Response(glb, { headers: { "content-type": "model/gltf-binary", "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
    }
    if (!ok2) return html(simplePage("The 3D model isn\u2019t ready yet", "It will appear here with your drawings.", shop), 404);
    return html(modelPage(job, shop, token, new URL(request.url).searchParams.has("sent")));
  }
  if (what === "comment" && request.method === "POST") {
    const f = await request.formData();
    const text2 = String(f.get("text") || "").trim().slice(0, 2e3);
    const about = String(f.get("about") || "proposal").trim().slice(0, 80) || "proposal";
    const back = about.startsWith("model") ? `/p/${token}/model?sent#comments` : about.startsWith("drawings") ? `/p/${token}/drawings?sent#comments` : `/p/${token}?sent#comments`;
    if (text2 && (job.comments?.length ?? 0) < 300) {
      const num2 = (k) => {
        const raw = String(f.get(k) ?? "").trim();
        const v = raw ? Number(raw) : NaN;
        return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : NaN;
      };
      const sheet = String(f.get("sheet_i") ?? "").trim() ? Number(f.get("sheet_i")) : NaN;
      const mark = Number.isInteger(sheet) && sheet >= 0 && [num2("mx"), num2("my"), num2("mw"), num2("mh")].every((v) => !Number.isNaN(v)) ? { sheet, x: num2("mx"), y: num2("my"), w: num2("mw"), h: num2("mh") } : void 0;
      const p3 = ["px", "py", "pz"].map((k) => Number(String(f.get(k) ?? "").trim() || NaN));
      const pin = about.startsWith("model") && p3.every((v) => Number.isFinite(v) && Math.abs(v) < 1e5) ? p3 : void 0;
      let picks;
      try {
        const raw = JSON.parse(String(f.get("picks") || "null"));
        const str = (v, n = 80) => typeof v === "string" ? v.slice(0, n) : "";
        if (raw && typeof raw === "object" && about.startsWith("model")) {
          const k = {};
          if (raw.door && str(raw.door.id)) k.door = { id: str(raw.door.id, 40), name: str(raw.door.name) };
          if (raw.paint && str(raw.paint.code)) k.paint = { code: str(raw.paint.code, 20), name: str(raw.paint.name), hex: /^#[0-9a-f]{6}$/i.test(str(raw.paint.hex)) ? str(raw.paint.hex) : "#ffffff" };
          if (raw.hardware && str(raw.hardware.v)) k.hardware = { v: str(raw.hardware.v, 20), label: str(raw.hardware.label) };
          if (k.door || k.paint || k.hardware) picks = k;
        }
      } catch {
      }
      const c = { id: randomToken(8), at: Date.now(), from: "client", name: String(f.get("name") || "").trim().slice(0, 80) || clientName(job), text: text2, about, ...mark ? { mark } : {}, ...pin ? { pin } : {}, ...picks ? { picks } : {} };
      job.comments = [...job.comments ?? [], c];
      await putJob(env, job);
      try {
        await notify(env, shop, job, c, new URL(request.url));
      } catch {
      }
    }
    return Response.redirect(new URL(back, request.url).href, 303);
  }
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (what === "approve" && request.method === "POST") {
    const f = await request.formData();
    if (!f.get("agree")) return Response.redirect(new URL(`/p/${token}/drawings#approve`, request.url).href, 303);
    const r = approveDrawings(job, { version: Number(f.get("version")), name: String(f.get("name") || ""), ip, ua: request.headers.get("user-agent") || "" });
    if (r.ok) await putJob(env, job);
    return Response.redirect(new URL(`/p/${token}/drawings${r.ok ? "" : `?why=${encodeURIComponent(r.why ?? "")}`}#approve`, request.url).href, 303);
  }
  if (what === "select" && request.method === "POST") {
    const f = await request.formData();
    const sel = String(f.get("selection") || "");
    const r = choose(job, { selectionId: sel, optionId: String(f.get("option") || ""), rev: String(f.get("rev") || ""), name: String(f.get("name") || ""), ip });
    if (r.ok) {
      await putJob(env, job);
      try {
        await notify(env, shop, job, { id: randomToken(8), at: Date.now(), from: "client", name: String(f.get("name") || "").slice(0, 80) || clientName(job), text: `Made a choice: ${sr(job).selections?.find((x) => x.id === sel)?.title ?? ""}${r.awaitingChangeOrder ? " (changes the price: needs a change order)" : ""}`, about: "selection" }, new URL(request.url));
      } catch {
      }
    }
    return Response.redirect(new URL(`/p/${token}${r.ok ? "" : `?sel=${encodeURIComponent(sel)}&why=${encodeURIComponent(r.why ?? "")}`}#sel-${encodeURIComponent(sel)}`, request.url).href, 303);
  }
  if (what === "sign" && request.method === "POST") {
    if (job.signature || job.cancelled || !hasProposal(job)) return Response.redirect(new URL(`/p/${token}`, request.url).href, 303);
    const f = await request.formData();
    const name = String(f.get("name") || "").trim().slice(0, 120);
    const image = String(f.get("image") || "");
    if (!name || f.get("consent") !== "on" || f.get("agree") !== "on" || !/^data:image\/png;base64,/.test(image) || image.length > 4e5) {
      return html(projectPage(job, shop, token, "Please check both boxes, type your name and sign in the box."), 400);
    }
    const notIn = choicesNotInProposal(job);
    if (notIn.length) return html(projectPage(job, shop, token, `Your ${notIn.length === 1 ? `choice for ${notIn[0].title} isn\u2019t` : `choices for ${notIn.map((x) => x.title).join(", ")} aren\u2019t`} in this proposal yet. We\u2019ll send an updated proposal that includes ${notIn.length === 1 ? "it" : "them"}; please sign that one.`), 409);
    const pay = job.proposal.pay;
    const payBy = pay ? f.get("pay_by") === "check" ? "check" : f.get("pay_by") === "card" ? "card" : null : null;
    if (pay && !payBy) return html(projectPage(job, shop, token, "Please choose how you\u2019ll pay: by check or bank transfer, or by card."), 400);
    const picked = (job.proposal.options ?? []).filter((o) => f.get(`opt_${o.id}`) === "on");
    if (job.proposal.pick && !picked.length) return html(projectPage(job, shop, token, "Please tick at least one item you\u2019d like before signing."), 400);
    const byCheck = !!pay && payBy === "check";
    const base = byCheck ? pay.checkTotal : job.proposal.total;
    const baseDep = byCheck ? pay.checkDeposit : job.proposal.deposit;
    const combo = picked.length > 1 ? (byCheck ? job.proposal.pick?.checkCombos : job.proposal.pick?.combos)?.[picked.map((o) => o.id).sort().join("+")] : void 0;
    const total = combo ?? base + picked.reduce((t, o) => t + (byCheck ? pay.optionCheck?.[o.id] ?? Math.round(o.price * (1 - pay.discount)) : o.price), 0);
    const share = job.proposal.pick ? job.proposal.pick.share : base ? baseDep / base : 0.3;
    job.signature = {
      name,
      image,
      at: Date.now(),
      ip,
      ua: (request.headers.get("user-agent") || "").slice(0, 200),
      hash: job.proposal.hash,
      version: job.proposal.version,
      consent: true,
      ...job.proposal.options?.length || pay ? { options: picked.map((o) => o.id), total, deposit: picked.length ? depositFor(picked, total, share, job.proposal.pick ? 0 : base) : baseDep } : {},
      ...payBy ? { payBy } : {},
      ...sr(job).proposalDesign ? { design: sr(job).proposalDesign } : {}
    };
    settleAtSigning(job, job.proposal.version);
    await putJob(env, job);
    await autoDeposit(env, job);
    await saveSignedCopy(env, job, shop);
    return Response.redirect(new URL(`/p/${token}/agreement`, request.url).href, 303);
  }
  if (what === "cancel" && request.method === "POST") {
    const s = job.signature;
    if (s && !job.cancelled && canCancel(s.at)) {
      const f = await request.formData();
      if (String(f.get("name") || "").trim()) {
        job.cancelled = { at: Date.now(), ip };
        await putJob(env, job);
      }
    }
    return Response.redirect(new URL(`/p/${token}`, request.url).href, 303);
  }
  job.views = [...job.views ?? [], Date.now()].slice(-50);
  await freshInvoices(env, job, 5 * 6e4);
  await putJob(env, job);
  const q = new URL(request.url).searchParams;
  return html(projectPage(job, shop, token, "", await visitsFor(env, job.jobId), q.has("sent"), q.get("sel") && q.get("why") ? { id: q.get("sel"), why: q.get("why").slice(0, 300) } : void 0));
}
async function changeOrder(request, env, token, id, what) {
  const job = await jobByToken(env, token);
  const shop = await getShop(env);
  const c = job?.changeOrders?.find((x) => x.id === id && !x.voided);
  if (!job || !c || !job.signature || job.cancelled) return html(simplePage("Change order not found", "This change order isn\u2019t available. Contact CJC Custom Carpentry if you have questions.", shop), 404);
  const here = new URL(`/p/${token}/change/${c.id}`, request.url).href;
  const open = !c.signature && !c.declined;
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (what === "sign" && request.method === "POST") {
    if (!open) return Response.redirect(here, 303);
    const f = await request.formData();
    const name = String(f.get("name") || "").trim().slice(0, 120);
    const image = String(f.get("image") || "");
    if (!name || f.get("consent") !== "on" || f.get("agree") !== "on" || !/^data:image\/png;base64,/.test(image) || image.length > 4e5) {
      return html(changeOrderPage(job, c, shop, token, "Please check both boxes, type your name and sign in the box."), 400);
    }
    const outdated = changeOrderOutdated(job, c.id);
    if (outdated) return html(changeOrderPage(job, c, shop, token, `Your choice for ${outdated.title} has changed since this change order was made. We\u2019ll send an updated one for the choice you made.`), 409);
    c.signature = { name, image, at: Date.now(), ip, ua: (request.headers.get("user-agent") || "").slice(0, 200) };
    settleChangeOrder(job, c.id);
    await putJob(env, job);
    await autoChangeInvoice(env, job, c);
    await saveSignedChange(env, job, c, shop, token);
    try {
      await mail(env, shop, `${name} approved change order ${c.number} on ${job.project}`, `Change order ${c.number}: ${c.title}
${c.amount >= 0 ? "Adds" : "Credits"} $${Math.abs(c.amount).toLocaleString("en-US")}. Contract total now $${adjustedTotal(job).toLocaleString("en-US")}.

${here}`);
    } catch {
    }
    return Response.redirect(here, 303);
  }
  if (what === "decline" && request.method === "POST") {
    if (!open) return Response.redirect(here, 303);
    const f = await request.formData();
    const reason = String(f.get("reason") || "").trim().slice(0, 1e3);
    c.declined = { at: Date.now(), ...reason ? { reason } : {} };
    await putJob(env, job);
    try {
      await mail(env, shop, `Change order ${c.number} on ${job.project} was declined`, `Change order ${c.number}: ${c.title}${reason ? `

Their note: ${reason}` : ""}

${here}`);
    } catch {
    }
    return Response.redirect(here, 303);
  }
  return html(changeOrderPage(job, c, shop, token));
}
async function autoChangeInvoice(env, job, c) {
  if (c.billing !== "now" || !(c.amount > 0) || c.invoiceId || !qbReady(env)) return;
  const [conn, s] = [await getConn(env), await getQbSettings(env)];
  if (!conn || !s.autoDeposit) return;
  try {
    await billChange(env, job, c);
  } catch (e) {
    job.invoiceError = `Change order ${c.number}: ${String(e.message || e).slice(0, 280)}`;
  }
  await putJob(env, job);
}
async function billChange(env, job, c) {
  const inv = await makeInvoice(env, job, "change", c.amount, `Change order ${c.number} on ${job.project}: ${c.title}. Approved ${new Date(c.signature.at).toLocaleDateString("en-US", { timeZone: "America/New_York" })}.`, `${job.jobId}:co:${c.id}`);
  job.invoices = [...job.invoices ?? [], inv];
  c.invoiceId = inv.id;
}
async function mail(env, shop, subject, text2) {
  const key = String(env.RESEND_API_KEY || "").trim();
  const to = shop.contactEmail?.trim();
  if (!key || !to) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM?.trim() || "CJC Portal <onboarding@resend.dev>", to: [to], subject, text: text2 })
  });
}
var visitsFor = async (env, jobId) => {
  const now = new Date(Date.now() - 2 * 36e5).toISOString();
  return (await listAppts(env)).filter((a) => a.jobId === jobId && a.share && !a.cancelled && a.start >= now);
};
async function notify(env, shop, job, c, url) {
  const key = String(env.RESEND_API_KEY || "").trim();
  const to = shop.contactEmail?.trim();
  if (!key || !to) return;
  const link = `${url.origin}/p/${job.token}${c.about.startsWith("model") ? "/model" : c.about.startsWith("drawings") ? "/drawings" : ""}`;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM?.trim() || "CJC Portal <onboarding@resend.dev>", to: [to], subject: `${c.name} commented on ${job.project}`, text: `${c.name} wrote about the ${c.about}:

${c.text}

Their page: ${link}
Answer from Cabinet Studio (Clients \u2192 Client portal).` })
  });
}
async function jobFolder(env, job, folder) {
  if (folder) return folder;
  if (job.dropbox?.id) {
    const here = await dbxWhere(env, job.dropbox.id);
    if (here) return here;
  }
  if (job.dropbox?.path) return job.dropbox.path;
  const { last: last2, first } = job.client;
  if (!last2 || !first) return null;
  const found = (await dbxFindFolders(env, "/CJC/Jobs", `${last2.trim()}, ${first.trim()}`)).filter((f) => !/\/Completed\//i.test(f.path));
  if (found.length !== 1) return null;
  job.dropbox = found[0];
  return found[0].path;
}
async function catchUpSignedCopy(env, job) {
  if (!job.signature || job.cancelled) return;
  const s = job.signedSaved;
  if (s?.path && s.version === job.signature.version) return;
  if (s?.error && s.version === job.signature.version && Date.now() - s.at < 36e5) return;
  if (!await getDbx(env)) return;
  await saveSignedCopy(env, job, await getShop(env));
}
var fileSafe = (s) => s.replace(/[\\/:*?"<>|]/g, "-").trim();
async function saveSignedCopy(env, job, shop, folder) {
  const s = job.signature;
  if (!s) throw new Error("This agreement isn\u2019t signed.");
  let result;
  try {
    const where = await jobFolder(env, job, folder);
    if (!where) throw new Error("No Dropbox folder for this job yet (publish it again from Cabinet Studio, or give a folder).");
    const name = `Signed agreement v${s.version} - ${fileSafe(s.name)} ${easternYmd(s.at)}.html`;
    const up = await dbxUpload(env, where, name, new TextEncoder().encode(agreementPage(job, shop)));
    result = { at: Date.now(), version: s.version, path: up.path };
  } catch (e) {
    result = { at: Date.now(), version: s.version, error: e.message.slice(0, 300) };
  }
  job.signedSaved = result;
  await putJob(env, job);
  return result;
}
async function saveSignedChange(env, job, c, shop, token, folder) {
  try {
    const where = await jobFolder(env, job, folder);
    if (!where || !c.signature) return "";
    const up = await dbxUpload(env, where, `Change order ${c.number} signed - ${fileSafe(c.signature.name)} ${easternYmd(c.signature.at)}.html`, new TextEncoder().encode(changeOrderPage(job, c, shop, token)));
    return up.path;
  } catch {
    return "";
  }
}
async function autoDeposit(env, job) {
  if (!qbReady(env) || !(signedTotals(job).deposit > 0) || job.invoices?.some((i) => i.kind === "deposit")) return;
  const [conn, s] = [await getConn(env), await getQbSettings(env)];
  if (!conn || !s.autoDeposit) return;
  try {
    const inv = await makeInvoice(env, job, "deposit", signedTotals(job).deposit, depositLine(job), `${job.jobId}:dep:v${job.proposal.version}`);
    job.invoices = [...job.invoices ?? [], inv];
    job.invoiceError = void 0;
  } catch (e) {
    job.invoiceError = String(e.message || e).slice(0, 300);
  }
  await putJob(env, job);
}
var depositLine = (j) => {
  const t = signedTotals(j);
  const opts = (j.proposal.options ?? []).filter((o) => j.signature?.options?.includes(o.id)).map((o) => o.label);
  return `Deposit (${Math.round(t.deposit / (t.total || 1) * 100)}%) on ${j.project}, per the signed agreement (version ${j.proposal.version})${opts.length ? ` with ${opts.join(", ")}` : ""}. Project total $${t.total.toLocaleString("en-US")}.`;
};
async function freshInvoices(env, job, age) {
  const open = (job.invoices ?? []).filter((i) => i.balance > 0 && Date.now() - i.checkedAt > age);
  if (!open.length || !await getConn(env)) return;
  for (const inv of open) await refreshInvoice(env, inv).catch(() => void 0);
  await putJob(env, job);
}
async function qbPage(request, env, url, key, path) {
  if (!qbReady(env)) {
    return setupPage("Connect QuickBooks", `<p>First make an app at <b>developer.intuit.com</b> (it\u2019s free), then add its keys to this worker as <b>Secrets</b> in <b>Settings \u2192 Variables and Secrets</b>: <code>QB_CLIENT_ID</code> and <code>QB_CLIENT_SECRET</code>. In the Intuit app, add this Redirect URI:</p><input readonly value="${url.origin}/qb/callback" onclick="this.select()"><p>Then reload this page.</p>`);
  }
  if (path === "/qb/callback") {
    try {
      const name = await finishConnect(env, url);
      return setupPage("QuickBooks connected", `<p>The portal is connected to <b>${esc2(name)}</b>${String(env.QB_ENV).toLowerCase() === "sandbox" ? " (Intuit\u2019s test company)" : ""}. Go back to Cabinet Studio and pick the product/service for invoices under <b>Portal settings \u2192 QuickBooks</b>.</p>`);
    } catch (e) {
      return setupPage("QuickBooks didn\u2019t connect", `<p>${esc2(e.message)}</p><p><a href="/qb">Try again</a></p>`);
    }
  }
  if (request.method === "POST") {
    const f = await request.formData();
    const pasted = String(f.get("key") || "").trim();
    if (!key || !pasted || await shopCode(pasted) !== await shopCode(key)) return setupPage("That key doesn\u2019t match", "<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>" + qbForm());
    if (f.get("action") === "disconnect") {
      await disconnect(env);
      return setupPage("QuickBooks disconnected", '<p>The portal no longer has access to QuickBooks. Invoices already made stay in QuickBooks.</p><p><a href="/qb">Connect again</a></p>');
    }
    return Response.redirect(await connectUrl(env, url.origin), 302);
  }
  const conn = await getConn(env);
  return setupPage("QuickBooks", `<p>${conn ? `Connected to <b>${esc2(conn.companyName || "your company")}</b> since ${esc2(new Date(conn.connectedAt).toLocaleDateString("en-US"))}.` : "Not connected yet."}${String(env.QB_ENV).toLowerCase() === "sandbox" ? " <b>Test mode</b> (QB_ENV is sandbox)." : ""}</p><p>Paste your SHOP_KEY to ${conn ? "reconnect or disconnect" : "connect"}. QuickBooks then asks you to sign in and pick the company.</p>${qbForm(!!conn)}`);
}
var qbForm = (connected = false) => `<form method="post" action="/qb"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><p><button name="action" value="connect">${connected ? "Reconnect" : "Connect to QuickBooks"}</button>${connected ? ' <button name="action" value="disconnect" style="background:#8a2a1e">Disconnect</button>' : ""}</p></form>`;
async function dbxPage(request, env, url, key, path) {
  if (!dbxReady(env)) {
    return setupPage("Connect Dropbox", `<p>First make an app at <b>dropbox.com/developers</b> (Create app \u2192 Scoped access \u2192 Full Dropbox), give it the <b>files.content.write</b> permission, then add its keys to this worker as <b>Secrets</b> in <b>Settings \u2192 Variables and Secrets</b>: <code>DBX_APP_KEY</code> and <code>DBX_APP_SECRET</code>. In the Dropbox app's Settings, add this Redirect URI:</p><input readonly value="${dbxRedirect(url.origin)}" onclick="this.select()"><p>Then reload this page.</p>`);
  }
  if (path === "/dropbox/callback") {
    try {
      const c = await dbxFinish(env, url);
      return setupPage("Dropbox connected", `<p>The portal can now save photos into <b>${esc2(c.name || "your")}</b>${c.name ? "\u2019s" : ""} Dropbox${c.email ? ` (${esc2(c.email)})` : ""}. Go back to Cabinet Studio and take a photo from a client's page.</p>`);
    } catch (e) {
      return setupPage("Dropbox didn\u2019t connect", `<p>${esc2(e.message)}</p><p><a href="/dropbox">Try again</a></p>`);
    }
  }
  if (request.method === "POST") {
    const f = await request.formData();
    const pasted = String(f.get("key") || "").trim();
    if (!key || !pasted || await shopCode(pasted) !== await shopCode(key)) return setupPage("That key doesn\u2019t match", "<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>" + dbxForm());
    if (f.get("action") === "disconnect") {
      await dbxDisconnect(env);
      return setupPage("Dropbox disconnected", '<p>The portal can no longer save to Dropbox. Photos already saved stay where they are.</p><p><a href="/dropbox">Connect again</a></p>');
    }
    return Response.redirect(await dbxConnectUrl(env, url.origin), 302);
  }
  const conn = await getDbx(env);
  return setupPage("Dropbox", `<p>${conn ? `Connected to <b>${esc2(conn.name || "your Dropbox")}</b>${conn.email ? ` (${esc2(conn.email)})` : ""} since ${esc2(new Date(conn.connectedAt).toLocaleDateString("en-US"))}.` : "Not connected yet."}</p><p>The portal uses it only to save photos you take in Cabinet Studio into the client's folder. Paste your SHOP_KEY to ${conn ? "reconnect or disconnect" : "connect"}; Dropbox then asks you to sign in and allow it.</p>${dbxForm(!!conn)}`);
}
var dbxKeysForm = (t, url) => `<ol>
<li>Open <a href="https://www.dropbox.com/developers/apps/create" target="_blank" rel="noopener">dropbox.com/developers/apps/create</a> and sign in.</li>
<li>Choose <b>Scoped access</b>, then <b>Full Dropbox</b>, name it <b>CJC Portal</b> (or any name), and click <b>Create app</b>.</li>
<li>Open the <b>Permissions</b> tab, tick <b>files.content.write</b>, and click <b>Submit</b> at the bottom.</li>
<li>Back on the <b>Settings</b> tab, under <b>OAuth 2 \u2192 Redirect URIs</b>, paste this and click <b>Add</b>:<br><input readonly value="${dbxRedirect(url.origin)}" onclick="this.select()"></li>
<li>On the same page, copy the <b>App key</b> and the <b>App secret</b> (click <b>Show</b>) into the boxes below.</li>
</ol>
<form method="post" action="/dropbox/start?t=${t}"><input name="app_key" placeholder="App key" autocomplete="off" required><input name="app_secret" type="password" placeholder="App secret" autocomplete="off" required><p><button>Save and connect Dropbox</button></p></form>
<p style="color:#666;font-size:14px">Dropbox then asks you to sign in and allow it. This page works for 15 minutes.</p>`;
var dbxForm = (connected = false) => `<form method="post" action="/dropbox"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><p><button name="action" value="connect">${connected ? "Reconnect" : "Connect to Dropbox"}</button>${connected ? ' <button name="action" value="disconnect" style="background:#8a2a1e">Disconnect</button>' : ""}</p></form>`;
var STUDIO = "https://claude.ai/artifact/R7gZ2f9VoeAAY4SNccn7KD";
function studioPage() {
  const icon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" fill="#2b4a3c"/><rect x="40" y="38" width="100" height="104" rx="6" fill="none" stroke="#fff" stroke-width="10"/><line x1="90" y1="38" x2="90" y2="142" stroke="#fff" stroke-width="8"/><line x1="40" y1="78" x2="140" y2="78" stroke="#fff" stroke-width="8"/></svg>')}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Cabinet Studio</title><meta name="apple-mobile-web-app-title" content="Cabinet Studio"><link rel="apple-touch-icon" href="${icon}"><link rel="icon" href="${icon}">
<style>body{font:17px/1.5 -apple-system,system-ui,sans-serif;max-width:520px;margin:20vh auto;padding:0 16px;color:#1d2127;text-align:center}a{display:inline-block;margin-top:12px;padding:12px 22px;background:#2b4a3c;color:#fff;border-radius:8px;text-decoration:none}</style></head>
<body><h1>Cabinet Studio</h1><div id="add"><p>To put Cabinet Studio on the Home Screen: tap <b>Share</b>, then <b>Add to Home Screen</b>, then <b>Add</b>.</p><p style="color:#646d78;font-size:15px">The icon opens Cabinet Studio in Safari. Sign in to claude.ai in Safari once if it asks.</p></div><p id="go" style="display:none">Opening Cabinet Studio\u2026</p>
<script>if(/[?&]go/.test(location.search)){document.getElementById('add').style.display='none';document.getElementById('go').style.display='';location.replace(${JSON.stringify(STUDIO)})}else{history.replaceState(null,'',location.pathname+'?go')}</script></body></html>`;
}
function legalPage(eula) {
  const body = eula ? "<p>This portal is used only by CJC Custom Carpentry LLC to share proposals, agreements and invoices with its own clients. It is provided as is. Clients use it to view and sign their own project documents and to reach QuickBooks\u2019 payment page for their invoices.</p>" : "<p>The portal keeps what CJC Custom Carpentry LLC publishes for each client (proposal, renderings, documents), the client\u2019s signature with its time, IP address and browser, and page view times. QuickBooks is used only to make and track the shop\u2019s own invoices; no QuickBooks data is shared with anyone else. Data is stored with Cloudflare. Contact the shop to have a record removed where the law allows.</p>";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${eula ? "End-user agreement" : "Privacy"}</title><style>body{font:16px/1.55 system-ui,sans-serif;max-width:640px;margin:8vh auto;padding:0 16px}</style></head><body><h1>${eula ? "End-user license agreement" : "Privacy policy"}</h1>${body}</body></html>`;
}
async function setup(request, url, key, next = "") {
  if (!key) {
    const suggestion = randomToken(24);
    return setupPage("Almost there", `<p>Storage is connected. Now add a <b>Secret</b> named <code>SHOP_KEY</code> in this worker\u2019s <b>Settings \u2192 Variables and Secrets</b>. Make up a long password, or use this one (copy it somewhere safe first):</p><input readonly value="${suggestion}" onclick="this.select()"><p>Save and deploy, then reload this page.</p>`);
  }
  if (request.method === "POST") {
    const pasted = String((await request.formData()).get("key") || "").trim();
    const match = [key, next].filter(Boolean).find((k) => k === pasted);
    if (match) {
      const address = `${url.origin}/${await shopCode(match)}`;
      return setupPage("Your connector address", `<p>In claude.ai go to <b>Settings \u2192 Connectors \u2192 Add custom connector</b>, name it <b>CJC Portal</b> and paste this address:</p><input readonly value="${address}" onclick="this.select()"><p><button onclick="navigator.clipboard.writeText('${address}');this.textContent='Copied'">Copy</button></p><p class="note">Keep it private: it can publish and read your client pages.</p>`);
    }
    return setupPage("That key doesn\u2019t match", "<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>" + keyForm());
  }
  return setupPage("CJC client portal is running", "<p>Storage: <b>connected</b>. SHOP_KEY: <b>saved</b>. Paste the same SHOP_KEY below to get the connector address for Cabinet Studio.</p>" + keyForm());
}
var keyForm = () => '<form method="post" action="/setup"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><button>Get the connector address</button></form>';
async function shopCode(key) {
  return (await sha256(`cjc-portal-connector:${key}`)).slice(0, 40);
}
function setupPage(title, body) {
  return html(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:560px;margin:10vh auto;padding:0 16px;color:#1d2127;background:#fbfbfc}input{width:100%;box-sizing:border-box;padding:10px;font:inherit;border:1px solid #c9ced6;border-radius:6px;margin:6px 0}button{padding:9px 16px;font:inherit;border:0;border-radius:6px;background:#2b4a3c;color:#fff;cursor:pointer}.note{color:#646d78;font-size:14px}code{background:#eef0f2;padding:1px 4px;border-radius:4px}</style>
</head><body><h1>${title}</h1>${body}</body></html>`);
}
var TOOLS = [
  { name: "get_shop", description: "The portal\u2019s shop profile: company lines, about blurb, terms, and the documents (licenses, insurance) with their expiration dates.", inputSchema: { type: "object", properties: {} } },
  {
    name: "update_shop",
    description: "Change the shop profile shown on every client page. Only the fields sent change.",
    inputSchema: { type: "object", properties: { company: { type: "array", items: { type: "string" } }, about: { type: "string" }, terms: { type: "string" }, contactEmail: { type: "string" } } }
  },
  {
    name: "upload_shop_doc",
    description: "Add or replace a shop document shown to every client (license, insurance certificate, terms PDF). Send base64 bytes, or a Dropbox temporary link; up to about 20 MB.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Replace this document; omit for a new one." }, title: { type: "string" }, kind: { type: "string", enum: ["license", "insurance", "terms", "other"] }, mimeType: { type: "string" }, expires: { type: "string", description: "YYYY-MM-DD, for reminders." }, data: { type: "string", description: "Base64 bytes." }, source_url: { type: "string", description: "Or: a Dropbox temporary download link for the portal to fetch." } }, required: ["title", "kind"] }
  },
  { name: "delete_shop_doc", description: "Remove a shop document.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  {
    name: "publish_proposal",
    description: "Create or update a client\u2019s project page with the proposal: the scope and purchase agreement (HTML), price, and renderings. Returns the private link. A signed proposal is not replaced unless replace_signed is true. selections_included lists the client\u2019s choices the price includes (selection id to option id); a choice made but not included holds up signing.",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string" },
        project: { type: "string" },
        client: { type: "object", properties: { first: { type: "string" }, last: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, address: { type: "string" } } },
        agreement_html: { type: "string" },
        total: { type: "number" },
        deposit: { type: "number" },
        dropbox_folder: { type: "object", description: "The client's Dropbox folder (id and path): the signed agreement is saved there when they sign.", properties: { id: { type: "string" }, path: { type: "string" } } },
        summary: { type: "object", description: "The plain-language page: areas (title, items) and materials (label, value)." },
        sections: { type: "array", description: "The base price in sections (label, price).", items: { type: "object" } },
        options: { type: "array", description: "Options the client can tick when signing (id, label, price, items).", items: { type: "object" } },
        renderings: { type: "array", items: { type: "object", properties: { name: { type: "string" }, mimeType: { type: "string" }, data: { type: "string" }, ai: { type: "boolean", description: "An AI-enhanced picture: labelled on the page as possibly differing from the engineered design." } }, required: ["data"] } },
        keep_renderings: { type: "boolean", description: "Leave the renderings already published as they are." },
        design: { type: "object", description: "The design this proposal prices: its revision fingerprint and alternative (kept with the signature)", properties: { fingerprint: { type: "string" }, alt_id: { type: "string" }, alt_name: { type: "string" } } },
        selections_included: { type: "object", description: "The client\u2019s choices this proposal\u2019s price includes: selection id to option id", additionalProperties: { type: "string" } },
        replace_signed: { type: "boolean" }
      },
      required: ["job_id", "project", "agreement_html", "total", "deposit"]
    }
  },
  { name: "job_status", description: "Where a client\u2019s page stands: link, views, signature (who, when), cancellation and its deadline.", inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"] } },
  {
    name: "delete_job",
    description: "Take a job off the portal for good: its page, link and renderings. Send confirm equal to the job_id. A signed or invoiced job is refused unless even_signed is true, since the signature is the record of the contract.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, confirm: { type: "string" }, even_signed: { type: "boolean" } }, required: ["job_id", "confirm"] }
  },
  {
    name: "publish_model",
    description: "Share the 3D model (a .glb, base64) on a signed job\u2019s page, for the client to look around and pin comments on. Sent in pieces under about 900 KB: part 0..parts-1; the last part puts it together.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, part: { type: "number" }, parts: { type: "number" }, data: { type: "string" } }, required: ["job_id", "part", "parts", "data"] }
  },
  {
    name: "publish_drawings",
    description: "Share the drawing set (one HTML document) on a signed job\u2019s page, for the client to review and comment on. Refused before the agreement is signed.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, html: { type: "string" }, title: { type: "string" }, css: { type: "string", description: "Styles for the sheets" }, fingerprint: { type: "string", description: "The design revision these drawings were made from" }, alt_id: { type: "string" }, alt_name: { type: "string", description: "The design alternative drawn" }, sheets: { type: "array", description: "The sheets one by one (number, title, svg) so the client can mark changes on them", items: { type: "object", properties: { number: { type: "string" }, title: { type: "string" }, svg: { type: "string" } } } } }, required: ["job_id", "html"] }
  },
  {
    name: "publish_change_order",
    description: "Put a change order on a signed job\u2019s page for the client to approve (sign) or decline: what changes, a price for each line (negative for a credit), the working days it adds (or hours of work, for a small change), and whether it\u2019s invoiced when approved or added to the final payment.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, title: { type: "string" }, lines: { type: "array", items: { type: "object", properties: { label: { type: "string" }, amount: { type: "number" } }, required: ["label", "amount"] } }, days: { type: "number" }, hours: { type: "number" }, note: { type: "string" }, billing: { type: "string", enum: ["now", "final"] }, selections: { type: "array", description: "The client\u2019s choices this change order settles (each waiting for one): selection id and the option chosen.", items: { type: "object", properties: { id: { type: "string" }, option_id: { type: "string" } }, required: ["id", "option_id"] } } }, required: ["job_id", "title", "lines"] }
  },
  { name: "void_change_order", description: "Take back a change order the client hasn\u2019t answered yet.", inputSchema: { type: "object", properties: { job_id: { type: "string" }, id: { type: "string" } }, required: ["job_id", "id"] } },
  { name: "save_signed_agreement", description: "Save the signed agreement (and any approved change orders) into the client's Dropbox folder as files to print or keep. Uses the job's folder from publishing, or the folder given. Never replaces a file.", inputSchema: { type: "object", properties: { job_id: { type: "string" }, folder: { type: "string", description: "Dropbox folder path, when the job doesn't know its folder yet." } }, required: ["job_id"] } },
  { name: "restore_signed", description: "Undo replacing a signed agreement: put the signed version and its signature back on the client\u2019s page, while the new version is unsigned.", inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"] } },
  { name: "reply_comment", description: "Answer the client on their page. Marks their comments read.", inputSchema: { type: "object", properties: { job_id: { type: "string" }, text: { type: "string" }, about: { type: "string" } }, required: ["job_id", "text"] } },
  { name: "mark_comments_read", description: "Mark the client\u2019s comments on a job as read.", inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"] } },
  { name: "list_jobs", description: "Every job on the portal with its status.", inputSchema: { type: "object", properties: {} } },
  { name: "list_appointments", description: "Appointments on the portal calendar, soonest first. By default from yesterday on; pass from (ISO date) for older.", inputSchema: { type: "object", properties: { from: { type: "string" }, job_id: { type: "string" } } } },
  {
    name: "save_appointment",
    description: "Add an appointment, or change one (pass its id). Times are ISO with an offset or Z.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, job_id: { type: "string" }, who: { type: "string" }, kind: { type: "string", enum: ["measure", "design", "review", "install", "delivery", "other"] }, start: { type: "string" }, minutes: { type: "number" }, location: { type: "string" }, phone: { type: "string" }, notes: { type: "string", description: "Private to Cody." }, client_note: { type: "string", description: "Shown to the client." }, remind: { type: "array", items: { type: "number" }, description: "Alerts, minutes before." }, share: { type: "boolean", description: "Show on the client\u2019s project page." }, folder: { type: "object", properties: { id: { type: "string" }, stage: { type: "string" } } }, cancelled: { type: "boolean" } }, required: ["start"] }
  },
  { name: "delete_appointment", description: "Remove an appointment from the calendar.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "calendar_feed", description: "The private calendar address for Cody\u2019s phone to subscribe to.", inputSchema: { type: "object", properties: {} } },
  { name: "publish_selections", description: "Put choices for the client to make on their page (finishes, hardware, options): each with a title, options and what each does to the price, a deadline, and what it holds up. Choices already made stay. On a signed job, a choice that changes the price waits for a change order.", inputSchema: { type: "object", properties: { job_id: { type: "string" }, selections: { type: "array", items: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, required: { type: "boolean" }, deadline: { type: "string" }, affects: { type: "array", items: { type: "string" } }, options: { type: "array", items: { type: "object", properties: { id: { type: "string" }, label: { type: "string" }, price_delta: { type: "number" }, note: { type: "string" } }, required: ["id", "label"] } } }, required: ["id", "title", "options"] } } }, required: ["job_id", "selections"] } },
  { name: "update_project_info", description: "The client page\u2019s timeline milestones (label, date YYYY-MM-DD, done), care instructions and warranty (shown once signed), and the design alternatives priced (name, total, highlights; current marks the one proposed).", inputSchema: { type: "object", properties: { job_id: { type: "string" }, milestones: { type: "array", items: { type: "object" } }, care: { type: "string" }, warranty: { type: "string" }, alternatives: { type: "array", items: { type: "object" } } }, required: ["job_id"] } },
  { name: "clock_state", description: "The Shop Clock now: the timer (project, activity, since when, running or paused), the last project and activity, active projects, activities, favorites, today\u2019s entries, the CNC, and alerts (a forgotten timer).", inputSchema: { type: "object", properties: {} } },
  { name: "clock_op", description: "Change the Shop Clock: start (job_id, activity), switchActivity (activity; the project carries on), switchJob (job_id), pause, break, resume, resumeLast, stop. op_id makes it happen once; at (ms) is when it happened, for a change made offline.", inputSchema: { type: "object", properties: { op: { type: "string", enum: ["start", "switchActivity", "switchJob", "pause", "break", "resume", "resumeLast", "stop"] }, op_id: { type: "string" }, job_id: { type: "string" }, activity: { type: "string" }, at: { type: "number" }, device: { type: "string" } }, required: ["op", "op_id"] } },
  { name: "clock_entries", description: "Labor entries, CNC runs and arrival/departure events between two times (ms).", inputSchema: { type: "object", properties: { from: { type: "number" }, to: { type: "number" } } } },
  { name: "clock_save_entry", description: "Correct an entry or add one (entry: id to change, job_id, activity, start, end ms, note, status). mode: refuse (default) an overlap with other owner labor, trim the others, or fit this one into free time.", inputSchema: { type: "object", properties: { op_id: { type: "string" }, entry: { type: "object" }, mode: { type: "string", enum: ["refuse", "trim", "fit"] } }, required: ["op_id", "entry"] } },
  { name: "clock_delete_entry", description: "Remove a labor entry.", inputSchema: { type: "object", properties: { op_id: { type: "string" }, id: { type: "string" } }, required: ["op_id", "id"] } },
  { name: "clock_assign", description: "Assign entries to a project or activity, or confirm them, in one go.", inputSchema: { type: "object", properties: { op_id: { type: "string" }, ids: { type: "array", items: { type: "string" } }, job_id: { type: "string" }, activity: { type: "string" }, status: { type: "string", enum: ["confirmed", "estimated", "provisional"] } }, required: ["op_id", "ids"] } },
  { name: "clock_provisional", description: "Time detected in Cabinet Studio, as provisional entries in time nothing else covers (list of job_id, activity, start, end).", inputSchema: { type: "object", properties: { op_id: { type: "string" }, list: { type: "array", items: { type: "object" } }, device: { type: "string" } }, required: ["op_id", "list"] } },
  { name: "clock_machine", description: "The CNC\u2019s run time, apart from the owner\u2019s: start (job_id, attended) or stop; add a run typed in (start, end ms); delete one (id).", inputSchema: { type: "object", properties: { op_id: { type: "string" }, op: { type: "string", enum: ["start", "stop", "add", "delete"] }, job_id: { type: "string" }, attended: { type: "boolean" }, at: { type: "number" }, start: { type: "number" }, end: { type: "number" }, id: { type: "string" } }, required: ["op_id", "op"] } },
  { name: "clock_sync_jobs", description: "The shop\u2019s jobs for the clock\u2019s project lists (id, name, code, client, status). No prices.", inputSchema: { type: "object", properties: { jobs: { type: "array", items: { type: "object" } } }, required: ["jobs"] } },
  { name: "clock_settings", description: "The clock\u2019s settings (activities, favorites, activity detection, forgotten-timer limits, Lock Screen privacy, places, comparison periods); with patch, change them.", inputSchema: { type: "object", properties: { patch: { type: "object" } } } },
  { name: "clock_import", description: "Bring labor entries and CNC runs onto the clock (from Cabinet Studio\u2019s own records, or a backup), by id, kept as they were.", inputSchema: { type: "object", properties: { entries: { type: "array", items: { type: "object" } }, runs: { type: "array", items: { type: "object" } } }, required: ["entries"] } },
  { name: "clock_export", description: "Everything on the clock, for a backup.", inputSchema: { type: "object", properties: {} } },
  { name: "clock_devices", description: "Paired clock devices (kiosk, iPhone): list them; pair: true makes a one-time pairing code (15 minutes) for a new one; revoke: an id, or all.", inputSchema: { type: "object", properties: { pair: { type: "boolean" }, label: { type: "string" }, revoke: { type: "string" } } } },
  { name: "qb_connect_link", description: "A one-time link (15 minutes) that starts connecting QuickBooks: open it, sign in to Intuit and pick the company. No SHOP_KEY needed.", inputSchema: { type: "object", properties: {} } },
  { name: "dropbox_connect_link", description: "A one-time link (15 minutes) that starts connecting Dropbox for photos. No SHOP_KEY needed.", inputSchema: { type: "object", properties: {} } },
  { name: "qb_status", description: "Whether QuickBooks Online is set up and connected, to which company, the invoice settings, and the address of the page for connecting it.", inputSchema: { type: "object", properties: {} } },
  { name: "dropbox_status", description: "Whether the portal can save photos to Dropbox, whose Dropbox it is, and the address of the page for connecting it.", inputSchema: { type: "object", properties: {} } },
  {
    name: "save_photo",
    description: "Save one photo (base64 JPEG/PNG/HEIC) into a Dropbox folder, e.g. a client's folder plus /Photos. Never replaces a file: a taken name gets a number added. Up to about 15 MB.",
    inputSchema: { type: "object", properties: { folder: { type: "string", description: "Dropbox path of the folder, like /CJC/Jobs/To quote/Smith, Jane/Photos. Made if missing." }, name: { type: "string", description: "File name, like 2026-10-27 0915 Kitchen.jpg" }, data: { type: "string", description: "Base64 bytes." } }, required: ["folder", "name", "data"] }
  },
  {
    name: "save_video_chunk",
    description: "Save a video into a Dropbox folder in pieces of a few MB: send the first piece with offset 0 (no session) to start; send each next piece with the session and the offset so far; send the last piece with folder and name to finish (a video that fits in one piece can go with folder and name straight away). Never replaces a file.",
    inputSchema: { type: "object", properties: { session: { type: "string", description: "From the first piece." }, offset: { type: "number", description: "Bytes sent before this piece." }, data: { type: "string", description: "This piece, base64." }, folder: { type: "string", description: "With the last piece: the Dropbox folder, like /CJC/Jobs/To quote/Smith, Jane/Videos." }, name: { type: "string", description: "With the last piece: the file name, like 2026-11-09 1015 walkthrough.mov" } }, required: ["offset", "data"] }
  },
  {
    name: "save_text_file",
    description: "Save one of a job's text files (the design json, client sheet md, quote html) in Dropbox over itself, so Dropbox keeps every version in the file's history. With rev: only if the file is still that revision, else an error starting CONFLICT and nothing written. Returns the new rev.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "Dropbox path of the file, like /CJC/Jobs/To quote/Smith, Jane/Cabinet Studio design.json" }, content: { type: "string" }, rev: { type: "string", description: "The revision this copy last read or wrote; leave out to write over whatever is there." } }, required: ["path", "content"] }
  },
  {
    name: "file_revisions",
    description: "A job text file's saved versions in Dropbox, newest first: rev, server_modified, size.",
    inputSchema: { type: "object", properties: { path: { type: "string" }, limit: { type: "number" } }, required: ["path"] }
  },
  {
    name: "read_file_revision",
    description: "The contents of one saved version of a job text file, by its rev from file_revisions.",
    inputSchema: { type: "object", properties: { path: { type: "string" }, rev: { type: "string" } }, required: ["path", "rev"] }
  },
  { name: "qb_items", description: "The QuickBooks products/services (type Service) an invoice line can use.", inputSchema: { type: "object", properties: {} } },
  {
    name: "qb_settings",
    description: "Change the invoice settings. Only the fields sent change.",
    inputSchema: { type: "object", properties: { item_id: { type: "string" }, item_name: { type: "string" }, auto_deposit: { type: "boolean", description: "Make and send the deposit invoice when the client signs." }, email: { type: "boolean", description: "Have QuickBooks email invoices to the client." } } }
  },
  {
    name: "create_invoice",
    description: "Make a QuickBooks invoice for a job (with card/ACH payment on), and email it when that is on. Deposit defaults to the proposal deposit; final defaults to the total with approved change orders, less what was invoiced before. For an approved change order billed on its own, send kind change with change_order_id.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, kind: { type: "string", enum: ["deposit", "final", "change"] }, amount: { type: "number" }, description: { type: "string" }, change_order_id: { type: "string" } }, required: ["job_id", "kind"] }
  },
  {
    name: "record_payment",
    description: "Record a check or cash payment against one of the job\u2019s invoices in QuickBooks.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, invoice_id: { type: "string" }, method: { type: "string", enum: ["check", "cash", "other"] }, amount: { type: "number" }, ref: { type: "string", description: "Check number." } }, required: ["job_id", "invoice_id", "method", "amount"] }
  }
];
var rpcOk = (id, result) => ({ jsonrpc: "2.0", id, result });
var rpcErr = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
async function rpc2(raw, env, url) {
  const { id, method, params } = raw || {};
  if (id === void 0 || id === null) return null;
  try {
    switch (method) {
      case "initialize":
        return rpcOk(id, { protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "cjc-portal", version: "1.0.0" } });
      case "ping":
        return rpcOk(id, {});
      case "tools/list":
        return rpcOk(id, { tools: TOOLS });
      case "tools/call": {
        const out = await tool(String(params?.name), params?.arguments || {}, env, url);
        return rpcOk(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out });
      }
      default:
        return rpcErr(id, -32601, `Unknown method ${method}`);
    }
  } catch (e) {
    return rpcOk(id, { isError: true, content: [{ type: "text", text: String(e?.message || e) }] });
  }
}
var status = (j, url) => ({
  job_id: j.jobId,
  project: j.project,
  url: `${url.origin}/p/${j.token}`,
  version: j.proposal.version,
  publishedAt: j.proposal.publishedAt,
  views: (j.views ?? []).length,
  lastViewed: j.views?.length ? j.views[j.views.length - 1] : null,
  signed: j.signature ? { name: j.signature.name, at: j.signature.at, version: j.signature.version, current: j.signature.hash === j.proposal.hash, total: signedTotals(j).total, deposit: signedTotals(j).deposit, ...j.signature.total != null ? { options: (j.proposal.options ?? []).filter((o) => j.signature.options?.includes(o.id)).map((o) => o.label) } : {}, ...j.signature.payBy ? { payBy: j.signature.payBy } : {} } : null,
  signed_saved: j.signedSaved ?? null,
  cancelDeadline: j.signature ? cancelDeadline(easternYmd(j.signature.at)) : null,
  cancelled: j.cancelled ? { at: j.cancelled.at } : null,
  invoices: (j.invoices ?? []).map((i) => ({ id: i.id, kind: i.kind, number: i.docNumber ?? null, amount: i.amount, balance: i.balance, paid: i.balance <= 0, emailed: !!i.emailed, payLink: !!i.link, createdAt: i.createdAt, payments: i.payments ?? [] })),
  invoiceError: j.invoiceError ?? null,
  drawings: j.drawings ?? null,
  model: j.model ?? null,
  comments: j.comments ?? [],
  unread: (j.comments ?? []).filter((c) => c.from === "client" && !c.read).length,
  change_orders: (j.changeOrders ?? []).map((c) => ({ id: c.id, number: c.number, title: c.title, lines: c.lines, amount: c.amount, days: c.days ?? null, hours: c.hours ?? null, note: c.note ?? null, billing: c.billing, publishedAt: c.publishedAt, url: `${url.origin}/p/${j.token}/change/${c.id}`, approved: c.signature ? { name: c.signature.name, at: c.signature.at } : null, declined: c.declined ?? null, voided: c.voided ?? null, invoiceId: c.invoiceId ?? null })),
  adjusted_total: j.signature ? adjustedTotal(j) : null,
  replaced_signed: !j.signature && j.replacedSigned ? j.replacedSigned : null,
  design_shared: j.designShared ? { at: j.designShared.at } : null,
  drawing_approvals: (sr(j).approvals ?? []).filter((a) => a.kind === "drawings").map((a) => ({ version: a.version, fingerprint: a.design?.fingerprint, altId: a.design?.altId, altName: a.design?.altName, name: a.name, at: a.at })),
  decisions_made: (sr(j).selections ?? []).filter((x) => x.chosen && x.chosen.by !== "The proposal").map((x) => ({ id: x.id, optionId: x.chosen.optionId, label: x.chosen.label, priceDelta: x.chosen.priceDelta, name: x.chosen.by, at: x.chosen.at, state: x.chosen.state, awaitingChangeOrder: x.chosen.state === "awaiting-change-order", ...x.chosen.changeOrderId ? { changeOrder: { id: x.chosen.changeOrderId, number: x.chosen.changeOrderNumber } } : {}, ...x.settled ? { inForce: { optionId: x.settled.optionId, label: x.settled.label, priceDelta: x.settled.priceDelta, state: x.settled.state } } : {} })),
  selections_reconciliation: reconcile(j),
  proposal_needs_update: j.signature ? [] : choicesNotInProposal(j).map((x) => ({ id: x.id, title: x.title, optionId: x.chosen.optionId, label: x.chosen.label, priceDelta: x.chosen.priceDelta })),
  outstanding: outstanding(j).map((o) => o.text),
  signed_design: j.signature?.design ?? null
});
async function fetchDropbox(src) {
  const u = new URL(src);
  if (u.protocol !== "https:" || !/(^|\.)dropboxusercontent\.com$/.test(u.hostname)) throw new Error("Only Dropbox download links can be fetched.");
  const res = await fetch(u.href, { redirect: "follow" });
  if (!res.ok) throw new Error(`Dropbox answered ${res.status}; the link may have expired.`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > 24e6) throw new Error("That file is over the portal\u2019s 24 MB limit.");
  return buf;
}
async function tool(name, a, env, url) {
  const str = (k) => typeof a[k] === "string" ? a[k] : void 0;
  switch (name) {
    case "get_shop":
      return { shop: await getShop(env) };
    case "update_shop": {
      const s = await getShop(env);
      if (Array.isArray(a.company)) s.company = a.company.map(String);
      for (const k of ["about", "terms", "contactEmail"]) if (str(k) !== void 0) s[k] = str(k);
      await putShop(env, s);
      return { shop: s };
    }
    case "upload_shop_doc": {
      const s = await getShop(env);
      const bytes = str("source_url") ? await fetchDropbox(str("source_url")) : b64ToBytes(String(a.data || ""));
      if (!bytes.byteLength) throw new Error("The document is empty.");
      const id = str("id") && s.docs.some((d) => d.id === str("id")) ? str("id") : randomToken(9);
      const doc = { id, title: str("title") || "Document", kind: str("kind") || "other", mimeType: str("mimeType") || "application/pdf", size: bytes.byteLength, expires: str("expires") || void 0, uploadedAt: Date.now() };
      await env.PORTAL.put(`doc:${id}`, bytes, { metadata: { mimeType: doc.mimeType } });
      s.docs = [...s.docs.filter((d) => d.id !== id), doc];
      await putShop(env, s);
      return { doc };
    }
    case "delete_shop_doc": {
      const s = await getShop(env);
      s.docs = s.docs.filter((d) => d.id !== str("id"));
      await env.PORTAL.delete(`doc:${str("id")}`);
      await putShop(env, s);
      return { ok: true };
    }
    case "publish_proposal": {
      const jobId = String(a.job_id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
      if (!jobId) throw new Error("job_id is needed.");
      const old = await getJob(env, jobId);
      if (old?.signature && !old.cancelled && !a.replace_signed) throw new Error("This proposal is already signed. Publish with replace_signed to put up a new version for signing.");
      const shop = await getShop(env);
      const carried = readCarried(String(a.agreement_html || ""));
      if (carried.data) {
        for (const k of ["summary", "sections", "options", "pay", "ways", "pick", "dropbox_folder"]) if (a[k] == null && carried.data[k] != null) a[k] = carried.data[k];
      }
      const dbxIn = a.dropbox_folder;
      const dropbox = dbxIn && typeof dbxIn.path === "string" && dbxIn.path.startsWith("/") ? { path: dbxIn.path.slice(0, 500), ...typeof dbxIn.id === "string" && /^id:[A-Za-z0-9_-]+$/.test(dbxIn.id) ? { id: dbxIn.id } : {} } : void 0;
      const agreementHtml = carried.html;
      const version = (old?.proposal.version ?? 0) + 1;
      const hash = await sha256(`${agreementHtml}
--terms--
${shop.terms}`);
      let renderings = old?.renderings ?? [];
      if (!a.keep_renderings && Array.isArray(a.renderings)) {
        for (const r of renderings) await env.PORTAL.delete(`img:${jobId}:${r.id}`);
        renderings = [];
        for (const r of a.renderings.slice(0, 12)) {
          const rid = randomToken(9);
          await env.PORTAL.put(`img:${jobId}:${rid}`, b64ToBytes(r.data), { metadata: { mimeType: r.mimeType || "image/jpeg" } });
          renderings.push({ id: rid, name: r.name || "Rendering", mimeType: r.mimeType || "image/jpeg", ...r.ai ? { ai: true } : {} });
        }
      }
      const token = old?.token ?? randomToken(18);
      const job = {
        jobId,
        token,
        client: a.client ?? old?.client ?? {},
        project: String(a.project || old?.project || "Your project"),
        stage: "proposal",
        proposal: { agreementHtml, total: Number(a.total) || 0, deposit: Number(a.deposit) || 0, publishedAt: Date.now(), version, hash, terms: shop.terms, ...cleanSummary(a) },
        renderings,
        views: old?.views ?? [],
        history: old?.history ?? [],
        invoices: old?.invoices ?? [],
        comments: old?.comments ?? [],
        ...old?.drawings ? { drawings: old.drawings } : {},
        ...old?.model ? { model: old.model } : {},
        ...old?.changeOrders ? { changeOrders: old.changeOrders } : {},
        ...old?.replacedSigned && !old.signature ? { replacedSigned: old.replacedSigned } : {},
        ...old?.designShared ? { designShared: old.designShared } : {},
        ...dropbox ?? old?.dropbox ? { dropbox: dropbox ?? old.dropbox } : {}
      };
      if (old?.signature) job.history.push({ ...old.signature, ...old.cancelled ? { cancelled: old.cancelled } : {} });
      if (old?.signature && !old.cancelled) {
        await env.PORTAL.put(`prev:${jobId}`, JSON.stringify({ proposal: old.proposal, signature: old.signature }));
        job.replacedSigned = { version: old.signature.version, name: old.signature.name, at: Date.now() };
      }
      if (old) {
        for (const k of ["approvals", "selections", "info", "drawingsDesign", "retiredSelections", "coChoices"]) if (sr(old)[k] !== void 0) sr(job)[k] = sr(old)[k];
      }
      const dz = a.design;
      if (dz && typeof dz === "object") sr(job).proposalDesign = { ...dz.fingerprint ? { fingerprint: String(dz.fingerprint).slice(0, 80) } : {}, ...dz.alt_id ? { altId: String(dz.alt_id).slice(0, 60) } : {}, ...dz.alt_name ? { altName: String(dz.alt_name).slice(0, 80) } : {} };
      if (a.selections_included && typeof a.selections_included === "object") sr(job).proposalChoices = Object.fromEntries(Object.entries(a.selections_included).slice(0, 40).map(([k, v]) => [k.slice(0, 60), String(v).slice(0, 60)]));
      if (old?.signature && !old.cancelled) {
        for (const x of sr(job).selections ?? []) if (x.chosen?.state === "awaiting-change-order") x.chosen = { ...x.chosen, state: "pending-proposal" };
      }
      await putJob(env, job);
      await env.PORTAL.put(`tok:${token}`, JSON.stringify(jobId));
      return status(job, url);
    }
    case "save_signed_agreement": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job yet.");
      if (!j.signature) throw new Error("This agreement isn\u2019t signed yet.");
      const folder = str("folder");
      if (folder && !folder.startsWith("/")) throw new Error("The folder is a Dropbox path starting with /.");
      if (folder) j.dropbox = { ...j.dropbox?.id && j.dropbox.path === folder ? { id: j.dropbox.id } : {}, path: folder };
      const shop = await getShop(env);
      const saved = await saveSignedCopy(env, j, shop, folder);
      if (saved?.error) throw new Error(`Not saved: ${saved.error}`);
      const changes = [];
      for (const c of j.changeOrders ?? []) if (c.signature && !c.voided) {
        const p = await saveSignedChange(env, j, c, shop, j.token, folder);
        if (p) changes.push(p);
      }
      return { saved: saved?.path, change_orders: changes };
    }
    case "restore_signed": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job.");
      if (j.signature) throw new Error("The version on the page is signed; there\u2019s nothing to put back.");
      const prev = await env.PORTAL.get(`prev:${j.jobId}`, "json");
      if (!prev || !j.replacedSigned) throw new Error("No replaced signed agreement is kept for this job.");
      j.proposal = prev.proposal;
      j.signature = prev.signature;
      j.history = (j.history ?? []).filter((h) => !(h.at === prev.signature.at && h.hash === prev.signature.hash));
      delete j.replacedSigned;
      await putJob(env, j);
      await env.PORTAL.delete(`prev:${j.jobId}`);
      return status(j, url);
    }
    case "job_status": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job yet.");
      await catchUpSignedCopy(env, j);
      if (j.signature && !j.cancelled && !j.invoiceError && !(j.invoices ?? []).some((i) => i.kind === "deposit")) await autoDeposit(env, j);
      await freshInvoices(env, j, 0);
      return status(j, url);
    }
    case "list_appointments": {
      const from = str("from") ?? new Date(Date.now() - 864e5).toISOString();
      return { appointments: (await listAppts(env)).filter((a2) => a2.start >= from && (!str("job_id") || a2.jobId === str("job_id"))) };
    }
    case "save_appointment": {
      const { job_id, client_note, ...rest } = a;
      return { appointment: await saveAppt(env, { ...rest, ...job_id !== void 0 ? { jobId: String(job_id) || void 0 } : {}, ...client_note !== void 0 ? { clientNote: String(client_note) } : {}, start: String(a.start) }) };
    }
    case "delete_appointment": {
      await deleteAppt(env, String(a.id || ""));
      return { ok: true };
    }
    case "calendar_feed": {
      const key = String(env.SHOP_KEY || "").trim();
      if (!key) throw new Error("SHOP_KEY isn\u2019t set.");
      const url2 = `${url.origin}/cal/${await feedCode(key)}.ics`;
      return { url: url2, webcal: url2.replace(/^https:/, "webcal:") };
    }
    case "qb_connect_link":
    case "dropbox_connect_link": {
      const which = name === "qb_connect_link" ? "qb" : "dbx";
      if (which === "qb" && !qbReady(env)) throw new Error(`The ${which === "qb" ? "QuickBooks" : "Dropbox"} keys aren\u2019t in the portal yet.`);
      const t = randomToken(24);
      await env.PORTAL.put(`${which}link:${t}`, JSON.stringify(Date.now() + 15 * 6e4));
      return { url: `${url.origin}/${which === "qb" ? "qb" : "dropbox"}/start?t=${t}`, expiresInMinutes: 15 };
    }
    case "publish_selections": {
      const job = await getJob(env, String(a.job_id));
      if (!job) throw new Error("No such job.");
      const s1 = (v, n) => String(v ?? "").slice(0, n);
      putSelections(job, (a.selections ?? []).slice(0, 40).map((x) => ({
        id: s1(x.id, 60),
        title: s1(x.title, 160),
        required: x.required !== false,
        options: (x.options ?? []).slice(0, 20).map((o) => ({ id: s1(o.id, 60), label: s1(o.label, 160), priceDelta: Math.round((Number(o.price_delta ?? o.priceDelta) || 0) * 100) / 100, ...o.note ? { note: s1(o.note, 300) } : {} })),
        .../^\d{4}-\d{2}-\d{2}$/.test(String(x.deadline ?? "")) ? { deadline: String(x.deadline) } : {},
        ...Array.isArray(x.affects) ? { affects: x.affects.map((v) => s1(v, 40)) } : {}
      })));
      await putJob(env, job);
      return status(job, url);
    }
    case "update_project_info": {
      const job = await getJob(env, String(a.job_id));
      if (!job) throw new Error("No such job.");
      const cur = sr(job).info ?? {};
      const s1 = (v, n) => String(v ?? "").slice(0, n);
      sr(job).info = {
        ...cur,
        ...Array.isArray(a.milestones) ? { milestones: a.milestones.slice(0, 30).map((m) => ({ label: s1(m.label, 160), .../^\d{4}-\d{2}-\d{2}$/.test(String(m.date ?? "")) ? { date: String(m.date) } : {}, ...m.done ? { done: true } : {} })) } : {},
        ...a.care !== void 0 ? { care: s1(a.care, 8e3) } : {},
        ...a.warranty !== void 0 ? { warranty: s1(a.warranty, 8e3) } : {},
        ...Array.isArray(a.alternatives) ? { alternatives: a.alternatives.slice(0, 6).map((x) => ({ id: s1(x.id, 60), name: s1(x.name, 80), total: Number(x.total) || 0, highlights: (x.highlights ?? []).slice(0, 8).map((h) => s1(h, 160)), ...x.current ? { current: true } : {} })) } : {}
      };
      await putJob(env, job);
      return status(job, url);
    }
    case "clock_state":
      return clockCall(env, "state", {}, { source: "desktop" });
    case "clock_op":
      return clockCall(env, "op", { opId: a.op_id, op: a.op, jobId: a.job_id, activity: a.activity, at: a.at, device: a.device ?? "Cabinet Studio" }, { source: "desktop", device: "Cabinet Studio" });
    case "clock_entries":
      return clockCall(env, "entries", { from: a.from, to: a.to });
    case "clock_save_entry": {
      const e = a.entry ?? {};
      return clockCall(env, "saveEntry", { opId: a.op_id, mode: a.mode, entry: { ...e, jobId: e.job_id ?? e.jobId, phase: e.activity ?? e.phase } }, { source: "desktop", device: "Cabinet Studio" });
    }
    case "clock_delete_entry":
      return clockCall(env, "deleteEntry", { opId: a.op_id, id: a.id });
    case "clock_assign":
      return clockCall(env, "assign", { opId: a.op_id, ids: a.ids, patch: { ...a.job_id ? { jobId: a.job_id } : {}, ...a.activity ? { phase: a.activity } : {}, ...a.status ? { status: a.status } : {} } });
    case "clock_provisional":
      return clockCall(env, "provisional", { opId: a.op_id, list: (a.list ?? []).map((x) => ({ jobId: x.job_id ?? x.jobId, phase: x.activity ?? x.phase, start: x.start, end: x.end, note: x.note })) }, { device: String(a.device ?? "Cabinet Studio"), source: "auto" });
    case "clock_machine":
      return clockCall(env, "machine", { opId: a.op_id, op: a.op, jobId: a.job_id, attended: a.attended, at: a.at, start: a.start, end: a.end, id: a.id }, { source: "desktop" });
    case "clock_sync_jobs":
      return clockCall(env, "syncJobs", { jobs: a.jobs });
    case "clock_settings":
      return { settings: await clockCall(env, "settings", a.patch ? { patch: a.patch } : {}) };
    case "clock_import":
      return clockCall(env, "import", { entries: a.entries, runs: a.runs });
    case "clock_export":
      return clockCall(env, "export");
    case "clock_devices": {
      if (a.revoke) return { revoked: await revokeDevice(env, String(a.revoke) === "all" ? "all" : String(a.revoke)) };
      const out = { devices: await listDevices(env), kiosk: `${url.origin}/clock`, live_activity_push: apnsReady(env) };
      if (a.pair) out.pairing = await pairCode(env, String(a.label ?? "Device"));
      return out;
    }
    case "qb_status": {
      const conn = qbReady(env) ? await getConn(env) : null;
      return { configured: qbReady(env), connected: !!conn, company: conn?.companyName ?? null, sandbox: String(env.QB_ENV || "").toLowerCase() === "sandbox", connectPage: `${url.origin}/qb`, redirectUri: `${url.origin}/qb/callback`, settings: await getQbSettings(env), expiresAt: conn?.refreshExp ?? null };
    }
    case "dropbox_status": {
      const conn = dbxReady(env) ? await getDbx(env) : null;
      return { configured: dbxReady(env), connected: !!conn, name: conn?.name ?? null, email: conn?.email ?? null, connectPage: `${url.origin}/dropbox`, redirectUri: dbxRedirect(url.origin) };
    }
    case "save_photo": {
      const folder = str("folder") || "", name2 = str("name") || "";
      if (!folder.startsWith("/") || !name2) throw new Error("A photo needs a Dropbox folder (starting with /) and a file name.");
      if (!/\.(jpe?g|png|heic|heif|webp)$/i.test(name2)) throw new Error("Only photos (jpg, png, heic, webp) can be saved this way.");
      const bytes = new Uint8Array(b64ToBytes(str("data") || ""));
      if (!bytes.length) throw new Error("The photo came through empty.");
      if (bytes.length > 15e6) throw new Error("That photo is over 15 MB.");
      return await dbxUpload(env, folder, name2, bytes);
    }
    case "save_video_chunk": {
      const bytes = new Uint8Array(b64ToBytes(str("data") || ""));
      if (bytes.length > 12e6) throw new Error("Send the video in pieces of a few MB.");
      const folder = str("folder"), fname = str("name");
      if (fname !== void 0 && !/\.(mov|mp4|m4v|3gp|webm|jpe?g|png|heic|heif|webp)$/i.test(fname)) throw new Error("Only videos and photos can be saved this way.");
      if (folder !== void 0 && !folder.startsWith("/")) throw new Error("The folder has to start with /.");
      return await dbxChunk(env, { session: str("session") || void 0, offset: Number(a.offset) || 0, bytes, finish: folder && fname ? { folder, name: fname } : void 0 });
    }
    case "save_text_file": {
      const content = typeof a.content === "string" ? a.content : "";
      if (content.length > 4e6) throw new Error("That file is over 4 MB.");
      return await dbxSaveText(env, str("path") || "", content, str("rev") || void 0);
    }
    case "file_revisions":
      return { revisions: await dbxRevisions(env, str("path") || "", Number(a.limit) || 25) };
    case "read_file_revision":
      return await dbxReadRevision(env, str("path") || "", str("rev") || "");
    case "qb_items":
      return { items: await listItems(env) };
    case "qb_settings": {
      const st = await getQbSettings(env);
      if (str("item_id") !== void 0) {
        st.itemId = str("item_id");
        st.itemName = str("item_name");
      }
      if (typeof a.auto_deposit === "boolean") st.autoDeposit = a.auto_deposit;
      if (typeof a.email === "boolean") st.email = a.email;
      await putQbSettings(env, st);
      return { settings: st };
    }
    case "create_invoice": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job yet.");
      const kind = str("kind") || "deposit";
      if (!j.signature && kind !== "deposit" && !a.amount) throw new Error("This job isn\u2019t signed yet.");
      if (kind === "change" && str("change_order_id")) {
        const c = (j.changeOrders ?? []).find((x) => x.id === str("change_order_id") && !x.voided);
        if (!c?.signature) throw new Error("That change order isn\u2019t approved yet.");
        if (c.invoiceId) throw new Error("That change order is already invoiced.");
        if (!(c.amount > 0)) throw new Error("A credit comes off the final payment; there\u2019s nothing to invoice.");
        await billChange(env, j, c);
        await putJob(env, j);
        return status(j, url);
      }
      const coInv = new Set((j.changeOrders ?? []).map((c) => c.invoiceId).filter(Boolean));
      const before = (j.invoices ?? []).filter((i) => i.kind !== "change" || coInv.has(i.id)).reduce((t2, i) => t2 + i.amount, 0);
      const t = signedTotals(j), total = adjustedTotal(j), changes = approvedChanges(j);
      const amount = typeof a.amount === "number" ? a.amount : kind === "deposit" ? t.deposit : kind === "final" ? total - before : 0;
      const fm = (n) => `$${n.toLocaleString("en-US")}`;
      const description = str("description") || (kind === "deposit" ? depositLine(j) : kind === "final" ? `Final payment on ${j.project}: project total ${fm(total)}${changes ? ` (${fm(t.total)} signed, ${changes > 0 ? "+" : "\u2212"}${fm(Math.abs(changes))} in approved change orders)` : ""} less ${fm(before)} invoiced before.` : `Change order on ${j.project}.`);
      if (kind === "deposit" && (j.invoices ?? []).some((i) => i.kind === "deposit")) {
        if (typeof a.amount === "number") throw new Error("This job already has a deposit invoice.");
        return status(j, url);
      }
      const nth2 = (j.invoices ?? []).filter((i) => i.kind === kind).length + 1;
      const key = kind === "deposit" ? `${j.jobId}:dep:v${j.proposal.version}` : `${j.jobId}:${kind}:${nth2}:${Math.round(amount * 100)}`;
      const inv = await makeInvoice(env, j, kind, amount, description, key);
      if ((j.invoices ?? []).some((i) => i.id === inv.id)) return status(j, url);
      j.invoices = [...j.invoices ?? [], inv];
      if (kind === "deposit") j.invoiceError = void 0;
      await putJob(env, j);
      return status(j, url);
    }
    case "record_payment": {
      const j = await getJob(env, String(a.job_id || ""));
      const inv = j?.invoices?.find((i) => i.id === str("invoice_id"));
      if (!j || !inv) throw new Error("That invoice isn\u2019t on this job.");
      await recordPayment(env, j, inv, str("method") || "check", Number(a.amount), str("ref"), `${inv.id}:pay:${(inv.payments ?? []).length + 1}:${Math.round(Number(a.amount) * 100)}`);
      await putJob(env, j);
      return status(j, url);
    }
    case "delete_job": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job.");
      if (a.confirm !== j.jobId) throw new Error("confirm must be the job_id.");
      if ((j.signature || j.history?.length || j.invoices?.length) && a.even_signed !== true) throw new Error("This job has a signature or invoices on record. Send even_signed: true to delete it anyway.");
      for (const r of j.renderings) await env.PORTAL.delete(`img:${j.jobId}:${r.id}`);
      await env.PORTAL.delete(`dwg:${j.jobId}`);
      await env.PORTAL.delete(`dwgs:${j.jobId}`);
      await env.PORTAL.delete(`tok:${j.token}`);
      await env.PORTAL.delete(`job:${j.jobId}`);
      const appts = (await listAppts(env)).filter((x) => x.jobId === j.jobId);
      for (const x of appts) await deleteAppt(env, x.id);
      return { ok: true, deleted: j.jobId, appointments: appts.length };
    }
    case "publish_drawings": {
      let d = a;
      const pm = String(a.html || "").match(/^<!--CJC-PART (\d+)\/(\d+) ([A-Za-z0-9]{4,40})-->/);
      if (pm) {
        const i = Number(pm[1]), n = Number(pm[2]), id = pm[3];
        if (!(n >= 1 && n <= 200 && i >= 0 && i < n)) throw new Error("Send the drawings as part 0 to n-1 of n (at most 200).");
        const key = (k) => `dwgp:${id}:${k}`;
        await env.PORTAL.put(key(i), JSON.stringify(String(a.html).slice(pm[0].length)), { expirationTtl: 3600 });
        if (i < n - 1) return { received: i + 1, of: n };
        let text2 = "";
        for (let k = 0; k < n; k++) {
          const piece = await env.PORTAL.get(key(k), "json");
          if (piece == null) throw new Error(`Piece ${k + 1} of the drawings is missing; send them again.`);
          text2 += piece;
        }
        for (let k = 0; k < n; k++) await env.PORTAL.delete(key(k));
        try {
          d = { ...JSON.parse(text2), job_id: a.job_id };
        } catch {
          throw new Error("The drawings came through incomplete; send them again.");
        }
      }
      let doc = String(d.html || "");
      const dm = doc.match(/<!--CJC-DESIGN ([A-Za-z0-9+/=]+) -->/);
      let design = null;
      if (dm) {
        doc = doc.replace(dm[0], "");
        try {
          design = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(dm[1]), (c) => c.charCodeAt(0))));
        } catch {
          design = {};
        }
      }
      const jobId = String(d.job_id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
      let j = await getJob(env, jobId);
      if (design && !j) {
        if (!jobId) throw new Error("job_id is needed.");
        j = {
          jobId,
          token: randomToken(18),
          client: design.client ?? {},
          project: String(design.project || "Your project").slice(0, 160),
          stage: "proposal",
          proposal: { agreementHtml: "", total: 0, deposit: 0, publishedAt: 0, version: 0, hash: "" },
          renderings: [],
          views: [],
          history: [],
          invoices: [],
          comments: [],
          designShared: { at: Date.now() }
        };
        await env.PORTAL.put(`tok:${j.token}`, JSON.stringify(jobId));
      } else if (design && j && !j.signature) {
        j.designShared = j.designShared ?? { at: Date.now() };
        if (design.client && !hasProposal(j)) j.client = design.client;
        if (design.project && !hasProposal(j)) j.project = String(design.project).slice(0, 160);
      }
      if (!j) throw new Error("No portal page for that job.");
      if (!canSeeDesign(j)) throw new Error("Drawings go to the client after the agreement is signed. For a returning client, share the design draft from Cabinet Studio instead.");
      if (!doc || doc.length > 2e7) throw new Error("The drawing set is empty or over 20 MB.");
      await env.PORTAL.put(`dwg:${j.jobId}`, new TextEncoder().encode(doc).buffer);
      const sheets = Array.isArray(d.sheets) ? d.sheets.filter((x) => typeof x.svg === "string" && x.svg.startsWith("<svg")).slice(0, 80).map((x) => ({ number: String(x.number || "").slice(0, 12), title: String(x.title || "").slice(0, 120), svg: x.svg })) : [];
      if (sheets.length) await env.PORTAL.put(`dwgs:${j.jobId}`, JSON.stringify({ css: String(d.css || ""), sheets }));
      else await env.PORTAL.delete(`dwgs:${j.jobId}`);
      j.drawings = { publishedAt: Date.now(), version: (j.drawings?.version ?? 0) + 1, title: String(d.title || "Drawings").slice(0, 120) };
      sr(j).drawingsDesign = { ...d.fingerprint ? { fingerprint: String(d.fingerprint).slice(0, 80) } : {}, ...d.alt_id ? { altId: String(d.alt_id).slice(0, 60) } : {}, ...d.alt_name ? { altName: String(d.alt_name).slice(0, 80) } : {} };
      await putJob(env, j);
      return status(j, url);
    }
    case "publish_model": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job.");
      if (!canSeeDesign(j)) throw new Error("The 3D model goes to the client with the drawings, after the agreement is signed (or with a design draft).");
      const part = Number(a.part), parts = Number(a.parts);
      if (!Number.isInteger(part) || !Number.isInteger(parts) || parts < 1 || parts > 200 || part < 0 || part >= parts) throw new Error("Send the model as part 0 to n-1 of n (at most 200).");
      const bytes = new Uint8Array(b64ToBytes(String(a.data || "")));
      if (!bytes.length || bytes.length > 9e5) throw new Error("Each piece of the model has to be under about 900 KB.");
      await env.PORTAL.put(`glbp:${j.jobId}:${part}`, bytes.buffer, { expirationTtl: 3600 });
      if (part < parts - 1) return { received: part + 1, of: parts };
      const pieces = [];
      for (let i = 0; i < parts; i++) {
        const b = await env.PORTAL.get(`glbp:${j.jobId}:${i}`, "arrayBuffer");
        if (!b) throw new Error(`Piece ${i + 1} of the model is missing; send it again.`);
        pieces.push(new Uint8Array(b));
      }
      const all = new Uint8Array(pieces.reduce((t, b) => t + b.length, 0));
      let at = 0;
      for (const b of pieces) {
        all.set(b, at);
        at += b.length;
      }
      if (new TextDecoder().decode(all.slice(0, 4)) !== "glTF") throw new Error("That isn\u2019t a 3D model (glb).");
      await env.PORTAL.put(`glb:${j.jobId}`, all.buffer);
      for (let i = 0; i < parts; i++) await env.PORTAL.delete(`glbp:${j.jobId}:${i}`);
      j.model = { publishedAt: Date.now(), version: (j.model?.version ?? 0) + 1 };
      await putJob(env, j);
      return { ...status(j, url), modelBytes: all.length };
    }
    case "publish_change_order": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job.");
      if (!j.signature || j.cancelled) throw new Error("Change orders are for signed jobs. Before signing, publish a new version of the proposal instead.");
      const title = String(a.title || "").trim().slice(0, 160);
      const lines = (Array.isArray(a.lines) ? a.lines : []).map((l) => ({ label: String(l.label ?? "").trim().slice(0, 300), amount: Math.round(Number(l.amount) * 100) / 100 })).filter((l) => l.label && Number.isFinite(l.amount)).slice(0, 40);
      if (!title || !lines.length) throw new Error("A change order needs a title and at least one line with a price.");
      if ((j.changeOrders?.length ?? 0) >= 60) throw new Error("This job has too many change orders.");
      const amount = Math.round(lines.reduce((t, l) => t + l.amount, 0) * 100) / 100;
      const days = typeof a.days === "number" && Number.isFinite(a.days) ? Math.max(-60, Math.min(120, Math.round(a.days))) : void 0;
      const hours = days == null && typeof a.hours === "number" && Number.isFinite(a.hours) && a.hours > 0 ? Math.min(200, Math.round(a.hours * 2) / 2) : void 0;
      const note = String(a.note || "").trim().slice(0, 2e3) || void 0;
      const billing = a.billing === "now" && amount > 0 ? "now" : "final";
      const number = (j.changeOrders ?? []).reduce((n, c2) => Math.max(n, c2.number), 0) + 1;
      const refs = (Array.isArray(a.selections) ? a.selections : []).slice(0, 20).map((r) => ({ id: String(r.id ?? ""), optionId: String(r.option_id ?? r.optionId ?? "") }));
      const coId = randomToken(9);
      if (refs.length) {
        const why = linkChangeOrder(j, coId, number, refs);
        if (why) throw new Error(why);
      }
      const c = { id: coId, number, title, lines, amount, ...days != null ? { days } : {}, ...hours != null ? { hours } : {}, ...note ? { note } : {}, billing, publishedAt: Date.now(), hash: await sha256(JSON.stringify({ title, lines, days, hours, note, billing })) };
      j.changeOrders = [...j.changeOrders ?? [], c];
      await putJob(env, j);
      return { ...status(j, url), change_order_url: `${url.origin}/p/${j.token}/change/${c.id}` };
    }
    case "void_change_order": {
      const j = await getJob(env, String(a.job_id || ""));
      const c = j?.changeOrders?.find((x) => x.id === str("id"));
      if (!j || !c) throw new Error("That change order isn\u2019t on this job.");
      if (c.signature) throw new Error("The client already approved it. Make a new change order to undo it.");
      c.voided = Date.now();
      await putJob(env, j);
      return status(j, url);
    }
    case "reply_comment": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job.");
      const text2 = String(a.text || "").trim().slice(0, 4e3);
      if (!text2) throw new Error("The reply is empty.");
      const shop = await getShop(env);
      j.comments = [...(j.comments ?? []).map((c) => ({ ...c, read: true })), { id: randomToken(8), at: Date.now(), from: "shop", name: shop.company[0] || "CJC Custom Carpentry", text: text2, about: String(a.about || "proposal").slice(0, 80) }];
      await putJob(env, j);
      return status(j, url);
    }
    case "mark_comments_read": {
      const j = await getJob(env, String(a.job_id || ""));
      if (!j) throw new Error("No portal page for that job.");
      j.comments = (j.comments ?? []).map((c) => ({ ...c, read: true }));
      await putJob(env, j);
      return status(j, url);
    }
    case "list_jobs": {
      const out = [];
      let cursor;
      do {
        const page = await env.PORTAL.list({ prefix: "job:", cursor });
        for (const k of page.keys) {
          const j = await env.PORTAL.get(k.name, "json");
          if (j) out.push(status(j, url));
        }
        cursor = page.list_complete ? void 0 : page.cursor;
      } while (cursor);
      return { jobs: out };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}
function cleanSummary(a) {
  const str = (v, n = 400) => String(v ?? "").slice(0, n);
  const num2 = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
  const arr = (v) => Array.isArray(v) ? v : [];
  const sm = a.summary ?? null;
  const out = {};
  const pk = a.pick ?? null;
  const combos = (v) => Object.fromEntries(Object.entries(v ?? {}).slice(0, 63).map(([k, x]) => [k.replace(/[^a-z0-9+-]/g, ""), num2(x)]).filter(([k, x]) => k && x > 0));
  if (pk && num2(pk.share) > 0 && num2(pk.share) < 1) out.pick = { share: num2(pk.share), combos: combos(pk.combos), checkCombos: combos(pk.checkCombos) };
  if (a.ways != null && String(a.ways).trim()) out.ways = str(a.ways, 160).trim();
  const py = a.pay ?? null;
  if (py && num2(py.discount) > 0 && num2(py.discount) < 0.2 && (num2(py.checkTotal) > 0 || out.pick)) {
    const oc = py.optionCheck ?? {};
    out.pay = { discount: num2(py.discount), checkTotal: num2(py.checkTotal), checkDeposit: num2(py.checkDeposit), optionCheck: Object.fromEntries(Object.entries(oc).slice(0, 12).map(([k, v]) => [k.replace(/[^a-z0-9-]/g, ""), num2(v)])) };
  }
  if (sm) out.summary = {
    areas: arr(sm.areas).slice(0, 30).map((x) => ({ title: str(x.title, 80), items: arr(x.items).slice(0, 60).map((i) => str(i)) })),
    materials: arr(sm.materials).slice(0, 20).map((x) => ({ label: str(x.label, 60), value: str(x.value, 200) }))
  };
  if (Array.isArray(a.sections)) out.sections = arr(a.sections).slice(0, 20).map((x) => ({ label: str(x.label, 80), price: num2(x.price) }));
  if (Array.isArray(a.options)) out.options = arr(a.options).slice(0, 12).map((x) => ({ id: str(x.id, 40).replace(/[^a-z0-9-]/g, "") || "option", label: str(x.label, 80), price: num2(x.price), items: arr(x.items).slice(0, 30).map((i) => str(i)), ...num2(x.share) > 0 && num2(x.share) <= 1 ? { share: num2(x.share) } : {} }));
  return out;
}
function readCarried(html2) {
  const m = html2.match(/<!--CJC-PROPOSAL ([A-Za-z0-9+/=]+) -->/);
  if (!m) return { html: html2, data: null };
  try {
    const bytes = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
    return { html: html2.replace(m[0], ""), data: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { html: html2.replace(m[0], ""), data: null };
  }
}
function depositFor(picked, total, share, base) {
  if (!picked.some((o) => o.share != null)) return Math.round(total * share);
  const sum = picked.reduce((t, o) => t + o.price, 0);
  const dep = picked.reduce((t, o) => t + o.price * (o.share ?? share), 0);
  const items = total - base;
  return Math.round(base * share + (sum > 0 ? dep * items / sum : 0));
}
export {
  ShopClock,
  worker_default as default
};
