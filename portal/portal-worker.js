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
var fixed = (y, m, day) => {
  const d = new Date(Date.UTC(y, m, day));
  const wd = d.getUTCDay();
  return wd === 0 ? [new Date(Date.UTC(y, m, day + 1))] : wd === 6 ? [d, new Date(Date.UTC(y, m, day - 1))] : [d];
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
  const day = new Date(Date.UTC(y, m - 1, d));
  let count = 0;
  while (count < 3) {
    day.setUTCDate(day.getUTCDate() + 1);
    const ymd = day.toISOString().slice(0, 10);
    if (day.getUTCDay() !== 0 && !holidays(day.getUTCFullYear()).includes(ymd)) count++;
  }
  return day.toISOString().slice(0, 10);
}
var easternYmd = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
var longDate = (ymd) => (/* @__PURE__ */ new Date(`${ymd}T12:00:00Z`)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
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
var esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var money = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
var paras = (text2) => text2.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
var termsOf = (j, shop) => j.proposal.terms ?? shop.terms;
function termsHtml(text2, signedAt, seller = "CJC Custom Carpentry LLC", address = "") {
  const ymd = signedAt ? easternYmd(signedAt) : "";
  const filled = text2.replace(/\[DATE OF TRANSACTION\]/gi, ymd ? longDate(ymd) : "(the date you sign)").replace(/\[CANCELLATION DEADLINE\]/gi, ymd ? longDate(cancelDeadline(ymd)).toUpperCase() : "(THE THIRD BUSINESS DAY AFTER YOU SIGN)");
  const at = filled.search(/^\s*NOTICE OF CANCELLATION\s*$/m);
  if (at < 0) return paras(filled) + (ymd ? noticeOfCancellation(ymd, seller, address) : "");
  const notice = filled.slice(at).replace(/^\s*NOTICE OF CANCELLATION\s*/, "");
  return `${paras(filled.slice(0, at))}<section class="notice"><h3>NOTICE OF CANCELLATION</h3>${paras(notice)}</section>`;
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
<title>${esc(title)}</title><style>${css}</style></head><body>
<header class="top"><div class="in"><img src="${LOGO}" alt="CJC Custom Carpentry"><div class="who">${who}</div></div></header>
<main>${body}<footer>${shop.company.map(esc).join(" \xB7 ")}</footer></main></body></html>`;
}
function payBlock(j, shop) {
  const invs = (j.invoices ?? []).filter((i) => i.amount > 0);
  if (!invs.length) return "";
  const payee = shop.company[0] || "CJC Custom Carpentry LLC";
  const label = { deposit: "Deposit", final: "Final payment", change: "Change order" };
  const receipt = (i) => i.balance < i.amount ? ` <a href="/p/${j.token}/receipt/${esc(i.id)}" target="_blank" rel="noopener">Receipt</a>` : "";
  return `<div class="pay">${invs.map((i) => i.balance <= 0 ? `<p class="ok">${label[i.kind]} of ${money(i.amount)} received. Thank you!${receipt(i)}</p>` : `<p><b>${label[i.kind]} due: ${money(i.balance)}</b>${i.docNumber ? ` <span class="muted">(invoice ${esc(i.docNumber)})</span>` : ""}</p>
${i.link ? `<div class="row"><a class="btn" href="${esc(i.link)}" target="_blank" rel="noopener">Pay by card or bank transfer</a></div>` : ""}
${i.balance < i.amount ? `<p class="muted">${money(i.amount - i.balance)} received so far.${receipt(i)}</p>` : ""}<p class="muted">${i.link ? "Or pay" : "Pay"} by check to <b>${esc(payee)}</b>${shop.company[1] ? `, ${esc(shop.company[1])}` : ""}, or in person.</p>`).join("")}</div>`;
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
var signedMoney = (n) => `${n < 0 ? "\u2212" : ""}${money(Math.abs(n))}`;
var coState = (c) => c.signature ? `Approved ${longDate(easternYmd(c.signature.at))}` : c.declined ? `Declined ${longDate(easternYmd(c.declined.at))}` : "Waiting for your approval";
function changeOrderPage(j, c, shop, token, flash = "") {
  const base = `/p/${token}/change/${c.id}`;
  const signedAt = j.signature.at;
  const earlier = (j.changeOrders ?? []).filter((x) => x.id !== c.id && x.signature && !x.voided && (!c.signature || x.signature.at < c.signature.at)).reduce((t, x) => t + x.amount, 0);
  const before = signedTotals(j).total + earlier;
  const sched = c.hours ? `Adds about ${c.hours} hour${c.hours === 1 ? "" : "s"} of work.` : c.days == null ? "" : c.days === 0 ? "No change to the schedule." : c.days > 0 ? `Adds about ${c.days} working day${c.days === 1 ? "" : "s"} to the schedule.` : `Takes about ${-c.days} working day${c.days === -1 ? "" : "s"} off the schedule.`;
  const bill = c.amount <= 0 ? c.amount < 0 ? "The credit comes off your final payment." : "" : c.billing === "now" ? "Invoiced once you approve it." : "Added to your final payment.";
  const payBy = j.signature?.payBy === "check" && j.proposal.pay ? `<p class="muted">Prices are at your check or bank transfer rate, as in your agreement.</p>` : "";
  const doc = `<section class="card"><h2>Change order ${c.number}: ${esc(c.title)}</h2>
<p class="muted">A change to the agreement for ${esc(j.project)} signed ${esc(longDate(easternYmd(signedAt)))}. Issued ${esc(longDate(easternYmd(c.publishedAt)))}.</p>
<table class="lines">${c.lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="num">${signedMoney(l.amount)}</td></tr>`).join("")}
<tr class="sub"><td>${c.amount < 0 ? "Credit" : "This change"}</td><td class="num">${signedMoney(c.amount)}</td></tr></table>
${payBy}
<div class="price"><div><span class="muted">Contract total before this change</span><b>${money(before)}</b></div><div><span class="muted">New contract total</span><b>${money(before + c.amount)}</b></div></div>
${sched ? `<p>${esc(sched)}</p>` : ""}${bill ? `<p>${esc(bill)}</p>` : ""}${c.note ? paras(c.note) : ""}
<p class="muted">Everything else in your agreement, including the Terms and Conditions, stays the same.</p></section>`;
  const open = !c.signature && !c.declined;
  const s = c.signature;
  const answer = s ? `<section class="card"><h2>Approved</h2><div class="ok">Approved by <b>${esc(s.name)}</b> on ${esc(new Date(s.at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "long", timeStyle: "short" }))} (Eastern). Thank you!</div>
<p><img src="${esc(s.image)}" alt="Signature of ${esc(s.name)}" style="max-width:320px;border-bottom:1px solid #111"></p>
<p class="muted" style="font-size:12px">Signed electronically from ${esc(s.ip)}. Change order fingerprint (SHA-256) ${esc(c.hash.slice(0, 32))}.</p>
<div class="row noprint"><button class="btn ghost" onclick="print()">Print or save</button><a class="btn ghost" href="/p/${token}">Back to your project</a></div></section>` : c.declined ? `<section class="card"><h2>Declined</h2><p class="warn">You declined this change on ${esc(longDate(easternYmd(c.declined.at)))}. The work goes ahead as in your agreement.</p>${c.declined.reason ? `<p class="muted">Your note: ${esc(c.declined.reason)}</p>` : ""}<p class="row"><a class="btn ghost" href="/p/${token}">Back to your project</a></p></section>` : `<section class="card" id="signing"><h2>Approve this change</h2>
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
  const body = `${flash ? `<p class="warn">${esc(flash)}</p>` : ""}<h1>${esc(j.project)}</h1><p class="muted">For ${esc(clientName(j))}${j.client.address ? ` \xB7 ${esc(j.client.address)}` : ""}${open ? "" : ` \xB7 ${esc(coState(c))}`}</p>${doc}${answer}`;
  return shell(`Change order ${c.number} \xB7 ${j.project}`, body, shop, esc(clientName(j)));
}
function changeOrdersBlock(j, base) {
  const list = (j.changeOrders ?? []).filter((c) => !c.voided);
  if (!list.length || !j.signature || j.cancelled) return "";
  const approved = list.filter((c) => c.signature).reduce((t, c) => t + c.amount, 0);
  const waiting = list.filter((c) => !c.signature && !c.declined).length;
  return `<section class="card" id="changes"><h2>Change orders</h2>${waiting ? `<p class="warn"><b>${waiting === 1 ? "A change is" : `${waiting} changes are`} waiting for your approval.</b></p>` : ""}
<table class="lines">${list.map((c) => `<tr><td><a href="${base}/change/${esc(c.id)}">${c.number}. ${esc(c.title)}</a><br><span class="muted">${esc(coState(c))}</span></td><td class="num">${signedMoney(c.amount)}</td></tr>`).join("")}</table>
<div class="price"><div><span class="muted">Signed contract</span><b>${money(signedTotals(j).total)}</b></div><div><span class="muted">With approved changes</span><b>${money(signedTotals(j).total + approved)}</b></div></div>
${list.filter((c) => !c.signature && !c.declined).map((c) => `<p class="row"><a class="btn" href="${base}/change/${esc(c.id)}">Review change order ${c.number}</a></p>`).join("")}</section>`;
}
function receiptPage(j, inv, shop) {
  const label = { deposit: "Deposit", final: "Final payment", change: "Change order" };
  const day = (t) => new Date(t).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });
  const recorded = inv.payments ?? [];
  const paidHere = recorded.reduce((t, x) => t + x.amount, 0);
  const received = Math.max(0, inv.amount - inv.balance);
  const online = Math.round((received - paidHere) * 100) / 100;
  const how = (x) => x.method === "check" ? `Check${x.ref ? ` #${esc(x.ref)}` : ""}` : x.method === "cash" ? "Cash" : `Payment${x.ref ? ` (${esc(x.ref)})` : ""}`;
  const rows = [
    ...recorded.map((x) => `<tr><td>${esc(day(x.at))}</td><td>${how(x)}</td><td class="num">${money(x.amount)}</td></tr>`),
    ...online > 4e-3 ? [`<tr><td>${esc(day(inv.checkedAt))}</td><td>Paid online (card or bank transfer)</td><td class="num">${money(online)}</td></tr>`] : []
  ].join("");
  const no = `${inv.docNumber ? `${esc(inv.docNumber)}-` : ""}${recorded.length + (online > 4e-3 ? 1 : 0)}`;
  const company = shop.company.length ? shop.company : ["CJC Custom Carpentry LLC"];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Receipt \xB7 ${esc(j.project)}</title><style>body{font:15px/1.5 system-ui,-apple-system,sans-serif;color:#1f2328;max-width:640px;margin:24px auto;padding:0 16px}h1{font-size:22px;margin:16px 0 4px}.muted{color:#646b73}table{width:100%;border-collapse:collapse;margin:14px 0}td,th{padding:8px 4px;border-bottom:1px solid #e3e0da;text-align:left}.num{text-align:right;white-space:nowrap}.tot td{font-weight:700;border-bottom:0}.head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.head img{height:56px}.btn{display:inline-block;padding:10px 16px;border-radius:8px;background:#2b4a3c;color:#fff;border:0;font:inherit;cursor:pointer}@media print{.noprint{display:none}body{margin:0}}</style></head><body>
<div class="head"><div><b>${esc(company[0])}</b>${company.slice(1).map((l) => `<br><span class="muted">${esc(l)}</span>`).join("")}</div><img src="${LOGO}" alt=""></div>
<h1>Payment receipt</h1><p class="muted">Receipt ${no} \xB7 ${esc(day(Date.now()))}</p>
<p><b>Received from</b> ${esc(clientName(j))}${j.client.address ? `<br>${esc(j.client.address)}` : ""}<br><b>For</b> ${esc(j.project)}: ${esc(label[inv.kind].toLowerCase())}${inv.docNumber ? ` (invoice ${esc(inv.docNumber)})` : ""}</p>
<table><thead><tr><th>Date</th><th>Paid by</th><th class="num">Amount</th></tr></thead><tbody>${rows}
<tr class="tot"><td></td><td>Total received</td><td class="num">${money(received)}</td></tr></tbody></table>
<p>Invoice amount ${money(inv.amount)} \xB7 ${inv.balance <= 0 ? "<b>paid in full</b>" : `balance due ${money(inv.balance)}`}</p>
<p>Thank you!</p>
<p class="noprint"><button class="btn" onclick="print()">Print or save as PDF</button></p></body></html>`;
}
function projectPage(j, shop, token, flash = "", visits = [], sent = false) {
  const base = `/p/${token}`;
  const s = j.signature;
  const [hero, ...more] = j.renderings;
  const img = (r, cls = "") => `<a href="${base}/img/${esc(r.id)}" target="_blank" rel="noopener"${cls ? ` class="${cls}"` : ""}><img src="${base}/img/${esc(r.id)}" alt="${esc(r.name)}"${cls ? "" : ' loading="lazy"'}></a>`;
  const shots = hero ? `<section class="design">${img(hero, "hero")}${more.length ? `<div class="gallery">${more.map((r) => img(r)).join("")}</div>` : ""}<p class="muted">${isDraft(j) ? "Renderings show the look of the work; the design draft below has the sizes." : "Renderings show the look of the work. Exact sizes come with the shop drawings you approve after signing."}</p></section>` : "";
  const draftCard = isDraft(j) ? `<section class="card"><h2>Your design draft</h2><p>A working draft of the design for us to talk through. Nothing is final${hasProposal(j) ? "" : ", and there\u2019s no price yet: that comes once the layout is settled"}.</p>${j.drawings ? `<p>Version ${j.drawings.version}, ${esc(longDate(easternYmd(j.drawings.publishedAt)))}.</p><p class="row"><a class="btn" href="${base}/drawings">Look over the drawings</a>${j.model ? ` <a class="btn ghost" href="${base}/model">Look around in 3D</a>` : ""}</p><p class="muted">Tap a spot on a drawing or the 3D model to tell Cody what you\u2019d change.</p>` : '<p class="muted">The drawings will appear here shortly.</p>'}</section>` : "";
  if (!hasProposal(j)) {
    const body2 = `${flash ? `<p class="ok">${esc(flash)}</p>` : ""}
<h1>${esc(j.project)}</h1><p class="muted">Prepared for ${esc(clientName(j))}${j.client.address ? ` \xB7 ${esc(j.client.address)}` : ""}</p>
${visits.length ? `<section class="card"><h2>Coming up</h2>${visits.map((v) => `<p><b>${esc(apptLabel[v.kind])}</b> \xB7 ${esc(whenEastern(v.start))}${v.location ? `<br><span class="muted">${esc(v.location)}</span>` : ""}${v.clientNote ? `<br>${esc(v.clientNote)}` : ""}</p><p><a class="btn ghost" href="${base}/visit/${esc(v.id)}.ics">Add to my calendar</a></p>`).join("")}</section>` : ""}
${shots}${draftCard}
${shop.about ? `<section class="card"><h2>About CJC Custom Carpentry</h2>${paras(shop.about)}</section>` : ""}
${commentsBlock(j, base, "proposal", "Questions about the design, or something you\u2019d like changed? Write here and Cody will answer on this page.", sent)}`;
    return shell(`${j.project} \xB7 CJC Custom Carpentry`, body2, shop, esc(clientName(j)));
  }
  const pr = j.proposal;
  const build = pr.summary?.areas.length ? `<section class="card"><h2>What we\u2019ll build</h2>${pr.summary.areas.map((a) => `<h3>${esc(a.title)}</h3><ul class="items">${a.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`).join("")}</section>` : "";
  const mats = pr.summary?.materials.length ? `<section class="card"><h2>Materials &amp; finishes</h2><dl class="mat">${pr.summary.materials.map((m) => `<div><dt>${esc(m.label)}</dt><dd>${esc(m.value)}</dd></div>`).join("")}</dl></section>` : "";
  const share = pr.pick ? pr.pick.share : pr.total ? pr.deposit / pr.total : 0.3;
  const pick = !!pr.pick && !!pr.options?.length;
  const chosen = (pr.options ?? []).filter((o) => s?.options?.includes(o.id));
  const signedFor = s?.total != null ? { total: s.total, deposit: s.deposit ?? pr.deposit } : { total: pr.total, deposit: pr.deposit };
  const open = !s && !j.cancelled;
  const optionsBlock = pr.options?.length ? open ? `<h3>${pick ? "Choose the items you\u2019d like" : "Options"}</h3><p class="muted" style="margin-top:0">${pick ? "Each item is priced on its own, its painting included, so you can do one now and others later. Tick the ones you\u2019d like: the total and deposit add up as you go, and what you tick is what you sign for. Done together, items share setup, delivery and the painter\u2019s visit, so several cost less than their prices added up." : "Tick any you\u2019d like added. The total and deposit update, and what you tick is part of what you sign."}</p>${pr.options.map((o) => `<label class="opt"><input type="checkbox" name="opt_${esc(o.id)}" form="sign" data-price="${o.price}"${o.share != null ? ` data-share="${o.share}"` : ""}${pr.pay?.optionCheck?.[o.id] != null ? ` data-check="${pr.pay.optionCheck[o.id]}"` : ""}><span><b>${esc(o.label)}</b>${o.items.length ? `<span class="muted">${o.items.map(esc).join("; ")}</span>` : ""}</span><b class="add">${pick ? "" : "+"}${money(o.price)}</b></label>`).join("")}` : chosen.length ? `<h3>${pick ? "Items chosen" : "Options chosen"}</h3><ul class="items">${chosen.map((o) => `<li>${esc(o.label)} (+${money(o.price)})</li>`).join("")}</ul>` : "" : "";
  const rows = (pr.sections?.length ?? 0) > 1 ? pr.sections : [];
  const lines = pick ? "" : rows.length || pr.options?.length ? `<table class="lines">${rows.map((l) => `<tr><td>${esc(l.label)}</td><td class="num">${money(l.price)}</td></tr>`).join("")}${pr.options?.length ? `<tr class="sub"><td>${rows.length ? "Before options" : "Base price"}</td><td class="num">${money(pr.total)}</td></tr>` : ""}</table>` : "";
  const pay = pr.pay;
  const pct = pay ? `${+(pay.discount * 100).toFixed(1)}%` : "";
  const payNote = pay && open ? `<div class="price"><div><span class="muted">Paying by check or bank transfer (${pct} off)</span><b id="ctot">${money(pay.checkTotal)}</b></div><div><span class="muted">Deposit at signing</span><b id="cdep">${money(pay.checkDeposit)}</b></div></div>` : pay && s ? `<p class="muted">${s.payBy === "check" ? `Paying by check or bank transfer (${pct} off the listed price).` : "Paying by card, at the listed price."}</p>` : "";
  const price = `<section class="card"><h2>Your investment</h2>${lines}${optionsBlock}${pick && open ? '<p class="muted" id="together"></p>' : ""}
<div class="price"><div><span class="muted">Total project investment${pay && open ? " (paying by card)" : ""}</span><b id="tot">${money(signedFor.total)}</b></div><div><span class="muted">Deposit at signing (${Math.round(share * 100)}%)</span><b id="dep">${money(signedFor.deposit)}</b></div></div>
${payNote}${!pay && pr.ways ? `<p class="muted">${esc(pr.ways)}</p>` : ""}
${open && pr.options?.length ? `<script>(()=>{const base=${pr.total},share=${share},cbase=${pay ? pay.checkTotal : 0},cshare=${pick ? share : pay && pay.checkTotal ? pay.checkDeposit / pay.checkTotal : 0},d=${pay ? pay.discount : 0},f=n=>'$'+Math.round(n).toLocaleString('en-US');const combos=${JSON.stringify(pr.pick?.combos ?? {})},ccombos=${JSON.stringify(pr.pick?.checkCombos ?? {})};const go=()=>{let t=base,c=cbase;const on=[];document.querySelectorAll('input[data-price]').forEach(i=>{if(i.checked){on.push(i.name.slice(4));t+=+i.dataset.price;c+=+(i.dataset.check||Math.round(i.dataset.price*(1-d)))}});const k=on.sort().join('+');if(on.length>1&&combos[k]!=null){t=combos[k];c=ccombos[k]!=null?ccombos[k]:Math.round(t*(1-d))}const tg=document.getElementById('together');if(tg){const sum=[...document.querySelectorAll('input[data-price]')].filter(i=>i.checked).reduce((s,i)=>s+ +i.dataset.price,0);tg.textContent=on.length>1&&sum>t?'Done together, these come to '+f(t)+', '+f(sum-t)+' less than their prices added up.':''}const ticked=[...document.querySelectorAll('input[data-price]')].filter(i=>i.checked),own=ticked.some(i=>i.dataset.share),psum=ticked.reduce((s,i)=>s+ +i.dataset.price,0),pdep=ticked.reduce((s,i)=>s+ +i.dataset.price*(i.dataset.share?+i.dataset.share:share),0),dshare=own&&t>0?(base*share+(psum?pdep*(t-base)/psum:0))/t:share;document.getElementById('tot').textContent=f(t);document.getElementById('dep').textContent=f(Math.round(t*dshare));const ct=document.getElementById('ctot');if(ct){ct.textContent=f(c);document.getElementById('cdep').textContent=f(Math.round(c*(own?dshare:cshare)))}};document.querySelectorAll('input[data-price]').forEach(i=>i.addEventListener('change',go));go()})();</script>` : ""}
<details class="agree"><summary>Read the full proposal and agreement</summary><iframe class="doc" title="Project scope and purchase agreement" sandbox srcdoc="${esc(pr.agreementHtml)}"></iframe></details>
<p class="row"><a href="${base}/agreement" target="_blank" rel="noopener">Open the full agreement to print or save</a></p></section>`;
  const docs = shop.docs.filter((d) => d.kind !== "terms");
  const termsDoc = shop.docs.find((d) => d.kind === "terms");
  const signBlock = j.cancelled ? `<div class="warn">This agreement was cancelled on ${esc(longDate(easternYmd(j.cancelled.at)))}. Any deposit paid will be returned within 10 business days.</div>` : s ? `<div class="ok">Signed by <b>${esc(s.name)}</b> on ${esc(longDate(easternYmd(s.at)))}. Thank you!</div>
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
  const body = `${flash ? `<p class="ok">${esc(flash)}</p>` : ""}
<h1>${esc(j.project)}</h1><p class="muted">Prepared for ${esc(clientName(j))}${j.client.address ? ` \xB7 ${esc(j.client.address)}` : ""}</p>
${visits.length ? `<section class="card"><h2>Coming up</h2>${visits.map((v) => `<p><b>${esc(apptLabel[v.kind])}</b> \xB7 ${esc(whenEastern(v.start))}${v.location ? `<br><span class="muted">${esc(v.location)}</span>` : ""}${v.clientNote ? `<br>${esc(v.clientNote)}` : ""}</p><p><a class="btn ghost" href="${base}/visit/${esc(v.id)}.ics">Add to my calendar</a></p>`).join("")}</section>` : ""}
${shots}${draftCard}
${build}${mats}${price}
<section class="card"><h2>Terms and conditions</h2>${termsOf(j, shop) ? `<details><summary>Read the terms</summary>${termsHtml(termsOf(j, shop), j.signature?.at)}</details>` : '<p class="muted">Terms are attached to the agreement.</p>'}${termsDoc ? `<p><a href="${base}/doc/${esc(termsDoc.id)}" target="_blank" rel="noopener">${esc(termsDoc.title)} (PDF)</a></p>` : ""}</section>
${docs.length ? `<section class="card"><h2>Licenses and insurance</h2><ul class="docs">${docs.map((d) => `<li><a href="${base}/doc/${esc(d.id)}" target="_blank" rel="noopener">${esc(d.title)}</a>${d.expires ? `<span class="muted">valid through ${esc((/* @__PURE__ */ new Date(`${d.expires}T12:00:00Z`)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }))}</span>` : ""}</li>`).join("")}</ul></section>` : ""}
${shop.about ? `<section class="card"><h2>About CJC Custom Carpentry</h2>${paras(shop.about)}</section>` : ""}
<section class="card" id="signing"><h2>${s ? "Signed" : "Sign the agreement"}</h2>${signBlock}</section>
${changeOrdersBlock(j, base)}
${s && !j.cancelled ? `<section class="card"><h2>Your drawings</h2>${j.drawings ? `<p>Version ${j.drawings.version} is ready for your review (${esc(longDate(easternYmd(j.drawings.publishedAt)))}).</p><p class="row"><a class="btn" href="${base}/drawings">Review the drawings</a>${j.model ? ` <a class="btn ghost" href="${base}/model">Look around in 3D</a>` : ""}</p>` : '<p class="muted">Your detailed drawings come next, with every size, for you to review and approve here.</p>'}</section>` : ""}
${commentsBlock(j, base, "proposal", s ? "Questions about your project? Write here and Cody will answer on this page." : "Questions about the proposal, or something you\u2019d like changed? Write here and Cody will answer on this page.", sent)}`;
  return shell(`${j.project} \xB7 CJC Custom Carpentry`, body, shop, esc(clientName(j)));
}
function agreementPage(j, shop) {
  const html2 = j.proposal.agreementHtml;
  const style = (html2.match(/<style[^>]*>([\s\S]*?)<\/style>/i)?.[1] ?? "").replace(/body\s*\{[^}]*\}/, "");
  const inner = html2.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html2;
  const s = j.signature;
  const signed = s ? `<section style="page-break-before:always"><h2>Electronic signature</h2>
<p>Signed by <b>${esc(s.name)}</b> on ${esc(new Date(s.at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "long", timeStyle: "short" }))} (Eastern), from ${esc(s.ip)}.</p>
${s.total != null ? `<p>${j.proposal.options?.length ? `<b>Options chosen:</b> ${(j.proposal.options ?? []).filter((o) => s.options?.includes(o.id)).map((o) => `${esc(o.label)} (+${money(o.price)})`).join("; ") || "none"}.<br>` : ""}${s.payBy ? `<b>Paying ${s.payBy === "check" ? `by check or bank transfer (${+((j.proposal.pay?.discount ?? 0) * 100).toFixed(1)}% off the listed price)` : "by card, at the listed price"}.</b><br>` : ""}<b>Total project investment: ${money(s.total)}</b>; deposit ${money(s.deposit ?? 0)}, balance ${money(s.total - (s.deposit ?? 0))} on completion.</p>` : ""}
<p><img src="${esc(s.image)}" alt="Signature of ${esc(s.name)}" style="max-width:360px;border-bottom:1px solid #111"></p>
<p class="muted" style="font-size:12px">The signer agreed to sign electronically and confirmed reading the Project Scope of Work, Purchase Agreement and Terms and Conditions. Document fingerprint (SHA-256) ${esc(s.hash.slice(0, 32))}, version ${s.version}.</p>
</section>` : '<p class="muted">Not signed yet.</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(j.project)} agreement</title><style>body{font:11pt/1.45 Georgia,serif;max-width:7.5in;margin:.5in auto;padding:0 16px;color:#111}${style}${noticeCss}
.terms p{font-size:10pt}</style></head><body>${inner}
${termsOf(j, shop) ? `<section class="terms" style="page-break-before:always"><h2>Terms and Conditions</h2>${termsHtml(termsOf(j, shop), s?.at, shop.company[0] || void 0, shop.company[1] || "")}</section>` : s ? noticeOfCancellation(easternYmd(s.at), shop.company[0] || "CJC Custom Carpentry LLC", shop.company[1] || "") : ""}
${signed}${(j.changeOrders ?? []).some((c) => c.signature && !c.voided) ? `<section><h2>Approved change orders</h2>${(j.changeOrders ?? []).filter((c) => c.signature && !c.voided).map((c) => `<p><b>${c.number}. ${esc(c.title)}</b>: ${signedMoney(c.amount)}, approved by ${esc(c.signature.name)} on ${esc(longDate(easternYmd(c.signature.at)))}.</p>`).join("")}<p><b>Contract total with approved changes: ${money(signedTotals(j).total + (j.changeOrders ?? []).filter((c) => c.signature && !c.voided).reduce((t, c) => t + c.amount, 0))}</b></p></section>` : ""}</body></html>`;
}
function commentsBlock(j, base, about, intro, sent = false) {
  const all = (j.comments ?? []).filter((c) => about === "drawings" ? c.about.startsWith("drawings") : about === "model" ? c.about.startsWith("model") : !c.about.startsWith("drawings") && !c.about.startsWith("model"));
  const when = (t) => new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const answered = (i) => all.slice(i + 1).some((c) => c.from === "shop");
  const status2 = (c, i) => c.from === "client" ? `<div class="state">${answered(i) ? "\u2713 Answered below" : "\u2713 Sent to Cody \xB7 waiting for an answer"}</div>` : "";
  const asked = all.some((c) => c.from === "client");
  const form = `<form method="post" action="${base}/comment">
${about === "drawings" ? `<p><input type="text" name="sheet" placeholder="Which sheet or cabinet (optional)" oninput="this.form.about.value=this.value?'drawings: '+this.value:'drawings'"></p>` : ""}
<input type="hidden" name="about" value="${esc(about)}">
<p><textarea name="text" rows="4" required maxlength="2000" placeholder="Write a question or a change you'd like"></textarea></p>
<div class="row"><button class="btn">${asked ? "Send this question" : "Send to CJC Custom Carpentry"}</button></div></form>`;
  return `<section class="card" id="comments"><h2>Questions and changes</h2><p class="muted">${esc(intro)}</p>
${sent ? '<div class="ok sent">Your question was sent to Cody. The answer will show up right here on this page.</div>' : ""}
${all.map((c, i) => `<div class="msg ${c.from}" id="c-${esc(c.id)}"><div class="who">${c.mark ? `<a class="pin" href="#sheet-${c.mark.sheet}">${(j.comments ?? []).filter((x) => x.mark).indexOf(c) + 1}</a> ` : c.pin ? `<a class="pin" href="#view" data-pin="${esc(c.id)}">${(j.comments ?? []).filter((x) => x.pin).indexOf(c) + 1}</a> ` : ""}${esc(c.from === "shop" ? `${c.name} answered` : c.name)} \xB7 ${esc(when(c.at))}${c.about !== "proposal" && c.about !== "drawings" && c.about !== "model" ? ` \xB7 ${esc(c.about.replace(/^(drawings|model):\s*/, ""))}` : ""}</div>${paras(c.text)}${status2(c, i)}</div>`).join("")}
${asked ? `<details class="more"><summary class="btn ghost">Ask another question</summary>${form}</details>` : form}</section>`;
}
function drawingsPage(j, shop, token, doc, sent = false, split = null) {
  const base = `/p/${token}`;
  const d = j.drawings;
  const top = `<p><a href="${base}">\u2190 Back to your project</a></p>
<h1>${esc(d.title)}</h1><p class="muted">${esc(j.project)} \xB7 version ${d.version}, ${esc(longDate(easternYmd(d.publishedAt)))}</p>${isDraft(j) ? `<p class="warn"><b>Draft for discussion.</b> This is a working design for us to talk through: nothing is final, and the price comes once the layout is settled. Mark anything you\u2019d like changed.</p>` : ""}
<p class="row"><a class="btn ghost" href="${base}/drawings?print" target="_blank" rel="noopener">Open full size to zoom, print or save</a></p>`;
  if (!split?.sheets.length) {
    return shell(`${d.title} \xB7 ${j.project}`, `${top}<section class="card"><iframe class="doc dwgs" title="Drawings" sandbox srcdoc="${esc(doc)}"></iframe></section>
${commentsBlock(j, base, "drawings", "Questions or changes about the drawings. Say which sheet.", sent)}`, shop, esc(clientName(j)));
  }
  const marked = (j.comments ?? []).filter((c) => c.mark);
  const markHtml = (i) => marked.map((c, k) => c.mark.sheet === i ? `<a class="mk ${c.from}" href="#c-${esc(c.id)}" title="${esc(c.text.slice(0, 80))}" style="left:${c.mark.x * 100}%;top:${c.mark.y * 100}%;width:${c.mark.w * 100}%;height:${c.mark.h * 100}%"><span class="n">${k + 1}</span></a>` : "").join("");
  const img = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/^<svg([^>]*)>/, `<svg$1><style>${split.css}</style>`))}`;
  const sheets = split.sheets.map((sh, i) => `<section class="card sheet" id="sheet-${i}" data-i="${i}" data-label="${esc(`${sh.number} ${sh.title}`.trim())}">
<div class="sheet-head"><b>${esc(sh.number)}</b> ${esc(sh.title)}<button type="button" class="link big-btn">Enlarge</button></div>
<div class="sheet-scroll"><div class="sheet-box"><img src="${img(sh.svg)}" alt="Sheet ${esc(sh.number)}: ${esc(sh.title)}"><div class="layer">${markHtml(i)}</div></div></div>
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
  return shell(`${d.title} \xB7 ${j.project}`, body, shop, esc(clientName(j)));
}
function modelPage(j, shop, token, sent = false) {
  const base = `/p/${token}`;
  const pins = (j.comments ?? []).filter((c) => c.pin).map((c, i) => ({ id: c.id, n: i + 1, p: c.pin, from: c.from, text: c.text.slice(0, 80) }));
  const top = `<p><a href="${base}">\u2190 Back to your project</a> \xB7 <a href="${base}/drawings">Drawings</a></p>
<h1>Your project in 3D</h1><p class="muted">${esc(j.project)} \xB7 version ${j.model.version}, ${esc(longDate(easternYmd(j.model.publishedAt)))}</p>${isDraft(j) ? `<p class="warn"><b>Draft for discussion.</b> This is a working design for us to talk through: nothing is final, and the price comes once the layout is settled. Mark anything you\u2019d like changed.</p>` : ""}`;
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
  return shell(`3D \xB7 ${j.project}`, body, shop, esc(clientName(j)));
}
var simplePage = (title, text2, shop) => shell(title, `<h1>${esc(title)}</h1><p>${esc(text2)}</p>`, shop);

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

// portal/src/worker.ts
var html = (body, status2 = 200) => new Response(body, { status: status2, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer", "content-security-policy": "frame-ancestors 'none'", "x-content-type-options": "nosniff", "x-frame-options": "DENY" } });
var json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
var worker_default = {
  async fetch(request, env0) {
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
    const m = path.match(/^\/p\/([A-Za-z0-9_-]+)(?:\/(img|doc|visit)\/([A-Za-z0-9_-]+)(?:\.ics)?|\/(agreement|sign|cancel|drawings|comment|model|model\.glb))?$/);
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
    if (cal) {
      if (!key || cal[1] !== await feedCode(key)) return new Response("Not found", { status: 404 });
      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      const appts = (await listAppts(env)).filter((a) => a.start >= since && !a.cancelled);
      return new Response(calendar(appts, "CJC Jobs"), { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store" } });
    }
    if (path === "/" || path === "/setup") return setup(request, url, key);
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
    if (path === "/qb" || path === "/qb/connect" || path === "/qb/callback") return qbPage(request, env, url, key, path);
    if (path === "/dropbox" || path === "/dropbox/callback") return dbxPage(request, env, url, key, path);
    if (path === "/legal/eula" || path === "/legal/privacy") return html(legalPage(path.endsWith("eula")));
    if (path === "/studio") return html(studioPage());
    const code = key ? await shopCode(key) : "";
    let p = path;
    try {
      p = decodeURIComponent(p);
    } catch {
    }
    if (!code || p !== `/${code}`) return new Response("Not found", { status: 404 });
    if (request.method === "GET") return new Response("CJC client portal connector is running.\n", { headers: { "content-type": "text/plain" } });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    let msg;
    try {
      msg = await request.json();
    } catch {
      return json(rpcErr(null, -32700, "Parse error"));
    }
    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map((x) => rpc(x, env, url)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const res = await rpc(msg, env, url);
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
    return html(drawingsPage(job, shop, token, doc, new URL(request.url).searchParams.has("sent"), split));
  }
  if (what === "model" || what === "model.glb") {
    const ok = canSeeDesign(job) && job.model;
    if (what === "model.glb") {
      const glb = ok ? await env.PORTAL.get(`glb:${job.jobId}`, "arrayBuffer") : null;
      if (!glb) return new Response("Not found", { status: 404 });
      return new Response(glb, { headers: { "content-type": "model/gltf-binary", "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
    }
    if (!ok) return html(simplePage("The 3D model isn\u2019t ready yet", "It will appear here with your drawings.", shop), 404);
    return html(modelPage(job, shop, token, new URL(request.url).searchParams.has("sent")));
  }
  if (what === "comment" && request.method === "POST") {
    const f = await request.formData();
    const text2 = String(f.get("text") || "").trim().slice(0, 2e3);
    const about = String(f.get("about") || "proposal").trim().slice(0, 80) || "proposal";
    const back = about.startsWith("model") ? `/p/${token}/model?sent#comments` : about.startsWith("drawings") ? `/p/${token}/drawings?sent#comments` : `/p/${token}?sent#comments`;
    if (text2 && (job.comments?.length ?? 0) < 300) {
      const num = (k) => {
        const raw = String(f.get(k) ?? "").trim();
        const v = raw ? Number(raw) : NaN;
        return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : NaN;
      };
      const sheet = String(f.get("sheet_i") ?? "").trim() ? Number(f.get("sheet_i")) : NaN;
      const mark = Number.isInteger(sheet) && sheet >= 0 && [num("mx"), num("my"), num("mw"), num("mh")].every((v) => !Number.isNaN(v)) ? { sheet, x: num("mx"), y: num("my"), w: num("mw"), h: num("mh") } : void 0;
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
  if (what === "sign" && request.method === "POST") {
    if (job.signature || job.cancelled || !hasProposal(job)) return Response.redirect(new URL(`/p/${token}`, request.url).href, 303);
    const f = await request.formData();
    const name = String(f.get("name") || "").trim().slice(0, 120);
    const image = String(f.get("image") || "");
    if (!name || f.get("consent") !== "on" || f.get("agree") !== "on" || !/^data:image\/png;base64,/.test(image) || image.length > 4e5) {
      return html(projectPage(job, shop, token, "Please check both boxes, type your name and sign in the box."), 400);
    }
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
      ...payBy ? { payBy } : {}
    };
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
  return html(projectPage(job, shop, token, "", await visitsFor(env, job.jobId), new URL(request.url).searchParams.has("sent")));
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
    c.signature = { name, image, at: Date.now(), ip, ua: (request.headers.get("user-agent") || "").slice(0, 200) };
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
      return setupPage("QuickBooks connected", `<p>The portal is connected to <b>${esc(name)}</b>${String(env.QB_ENV).toLowerCase() === "sandbox" ? " (Intuit\u2019s test company)" : ""}. Go back to Cabinet Studio and pick the product/service for invoices under <b>Portal settings \u2192 QuickBooks</b>.</p>`);
    } catch (e) {
      return setupPage("QuickBooks didn\u2019t connect", `<p>${esc(e.message)}</p><p><a href="/qb">Try again</a></p>`);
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
  return setupPage("QuickBooks", `<p>${conn ? `Connected to <b>${esc(conn.companyName || "your company")}</b> since ${esc(new Date(conn.connectedAt).toLocaleDateString("en-US"))}.` : "Not connected yet."}${String(env.QB_ENV).toLowerCase() === "sandbox" ? " <b>Test mode</b> (QB_ENV is sandbox)." : ""}</p><p>Paste your SHOP_KEY to ${conn ? "reconnect or disconnect" : "connect"}. QuickBooks then asks you to sign in and pick the company.</p>${qbForm(!!conn)}`);
}
var qbForm = (connected = false) => `<form method="post" action="/qb"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><p><button name="action" value="connect">${connected ? "Reconnect" : "Connect to QuickBooks"}</button>${connected ? ' <button name="action" value="disconnect" style="background:#8a2a1e">Disconnect</button>' : ""}</p></form>`;
async function dbxPage(request, env, url, key, path) {
  if (!dbxReady(env)) {
    return setupPage("Connect Dropbox", `<p>First make an app at <b>dropbox.com/developers</b> (Create app \u2192 Scoped access \u2192 Full Dropbox), give it the <b>files.content.write</b> permission, then add its keys to this worker as <b>Secrets</b> in <b>Settings \u2192 Variables and Secrets</b>: <code>DBX_APP_KEY</code> and <code>DBX_APP_SECRET</code>. In the Dropbox app's Settings, add this Redirect URI:</p><input readonly value="${dbxRedirect(url.origin)}" onclick="this.select()"><p>Then reload this page.</p>`);
  }
  if (path === "/dropbox/callback") {
    try {
      const c = await dbxFinish(env, url);
      return setupPage("Dropbox connected", `<p>The portal can now save photos into <b>${esc(c.name || "your")}</b>${c.name ? "\u2019s" : ""} Dropbox${c.email ? ` (${esc(c.email)})` : ""}. Go back to Cabinet Studio and take a photo from a client's page.</p>`);
    } catch (e) {
      return setupPage("Dropbox didn\u2019t connect", `<p>${esc(e.message)}</p><p><a href="/dropbox">Try again</a></p>`);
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
  return setupPage("Dropbox", `<p>${conn ? `Connected to <b>${esc(conn.name || "your Dropbox")}</b>${conn.email ? ` (${esc(conn.email)})` : ""} since ${esc(new Date(conn.connectedAt).toLocaleDateString("en-US"))}.` : "Not connected yet."}</p><p>The portal uses it only to save photos you take in Cabinet Studio into the client's folder. Paste your SHOP_KEY to ${conn ? "reconnect or disconnect" : "connect"}; Dropbox then asks you to sign in and allow it.</p>${dbxForm(!!conn)}`);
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
async function setup(request, url, key) {
  if (!key) {
    const suggestion = randomToken(24);
    return setupPage("Almost there", `<p>Storage is connected. Now add a <b>Secret</b> named <code>SHOP_KEY</code> in this worker\u2019s <b>Settings \u2192 Variables and Secrets</b>. Make up a long password, or use this one (copy it somewhere safe first):</p><input readonly value="${suggestion}" onclick="this.select()"><p>Save and deploy, then reload this page.</p>`);
  }
  if (request.method === "POST") {
    const pasted = String((await request.formData()).get("key") || "").trim();
    if (pasted && await shopCode(pasted) === await shopCode(key)) {
      const address = `${url.origin}/${await shopCode(key)}`;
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
    description: "Create or update a client\u2019s project page with the proposal: the scope and purchase agreement (HTML), price, and renderings. Returns the private link. A signed proposal is not replaced unless replace_signed is true.",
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
        renderings: { type: "array", items: { type: "object", properties: { name: { type: "string" }, mimeType: { type: "string" }, data: { type: "string" } }, required: ["data"] } },
        keep_renderings: { type: "boolean", description: "Leave the renderings already published as they are." },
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
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, html: { type: "string" }, title: { type: "string" }, css: { type: "string", description: "Styles for the sheets" }, sheets: { type: "array", description: "The sheets one by one (number, title, svg) so the client can mark changes on them", items: { type: "object", properties: { number: { type: "string" }, title: { type: "string" }, svg: { type: "string" } } } } }, required: ["job_id", "html"] }
  },
  {
    name: "publish_change_order",
    description: "Put a change order on a signed job\u2019s page for the client to approve (sign) or decline: what changes, a price for each line (negative for a credit), the working days it adds (or hours of work, for a small change), and whether it\u2019s invoiced when approved or added to the final payment.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" }, title: { type: "string" }, lines: { type: "array", items: { type: "object", properties: { label: { type: "string" }, amount: { type: "number" } }, required: ["label", "amount"] } }, days: { type: "number" }, hours: { type: "number" }, note: { type: "string" }, billing: { type: "string", enum: ["now", "final"] } }, required: ["job_id", "title", "lines"] }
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
async function rpc(raw, env, url) {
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
  design_shared: j.designShared ? { at: j.designShared.at } : null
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
          renderings.push({ id: rid, name: r.name || "Rendering", mimeType: r.mimeType || "image/jpeg" });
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
      const c = { id: randomToken(9), number, title, lines, amount, ...days != null ? { days } : {}, ...hours != null ? { hours } : {}, ...note ? { note } : {}, billing, publishedAt: Date.now(), hash: await sha256(JSON.stringify({ title, lines, days, hours, note, billing })) };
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
  const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
  const arr = (v) => Array.isArray(v) ? v : [];
  const sm = a.summary ?? null;
  const out = {};
  const pk = a.pick ?? null;
  const combos = (v) => Object.fromEntries(Object.entries(v ?? {}).slice(0, 63).map(([k, x]) => [k.replace(/[^a-z0-9+-]/g, ""), num(x)]).filter(([k, x]) => k && x > 0));
  if (pk && num(pk.share) > 0 && num(pk.share) < 1) out.pick = { share: num(pk.share), combos: combos(pk.combos), checkCombos: combos(pk.checkCombos) };
  if (a.ways != null && String(a.ways).trim()) out.ways = str(a.ways, 160).trim();
  const py = a.pay ?? null;
  if (py && num(py.discount) > 0 && num(py.discount) < 0.2 && (num(py.checkTotal) > 0 || out.pick)) {
    const oc = py.optionCheck ?? {};
    out.pay = { discount: num(py.discount), checkTotal: num(py.checkTotal), checkDeposit: num(py.checkDeposit), optionCheck: Object.fromEntries(Object.entries(oc).slice(0, 12).map(([k, v]) => [k.replace(/[^a-z0-9-]/g, ""), num(v)])) };
  }
  if (sm) out.summary = {
    areas: arr(sm.areas).slice(0, 30).map((x) => ({ title: str(x.title, 80), items: arr(x.items).slice(0, 60).map((i) => str(i)) })),
    materials: arr(sm.materials).slice(0, 20).map((x) => ({ label: str(x.label, 60), value: str(x.value, 200) }))
  };
  if (Array.isArray(a.sections)) out.sections = arr(a.sections).slice(0, 20).map((x) => ({ label: str(x.label, 80), price: num(x.price) }));
  if (Array.isArray(a.options)) out.options = arr(a.options).slice(0, 12).map((x) => ({ id: str(x.id, 40).replace(/[^a-z0-9-]/g, "") || "option", label: str(x.label, 80), price: num(x.price), items: arr(x.items).slice(0, 30).map((i) => str(i)), ...num(x.share) > 0 && num(x.share) <= 1 ? { share: num(x.share) } : {} }));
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
  worker_default as default
};
