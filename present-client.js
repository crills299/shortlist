// The client's page for Sonar's Present (v6.3.1). Version B of design/shortlist-8 (Chris: "lets go with B"): on a computer
// the shortlist on the left and one candidate large; on a phone one candidate at a time with a progress bar and swipe.
// Each answer (Yes, meet / No; v6.4.1, Chris: "delete maybe as a choice ... only Yes, meet or No") is saved at once, the line back as they type; both land in Sonar as a note on the
// candidate and a line in the recruiter's bell (MIGRATION-present.sql present_answer).
(function () {
  // The database's public address and its publishable key (meant to be public; the database's rules decide what it can do:
  // here, only present_open and present_answer, and only with a link's secret).
  let API = "https://wcimcrntlqavmdregkwk.supabase.co/rest/v1";
  const KEY = "sb_publishable_7zLRg6Ebbm0DzQYggOx6fw_KIFymDRZ";
  // Tests and Sonar's own preview may point it at a test database (never from a link: only localStorage on a local page).
  try {
    const local = /^(chrome-extension:|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(location.href);
    if (local && localStorage.getItem("presentApi")) API = localStorage.getItem("presentApi");
  } catch { /* storage off */ }

  // v6.4.2: dark mode in Sonar's colours. The client's own choice (kept on this device) first, then the look the link was
  // sent with (?look=dark), else light.
  const LOOK_KEY = "presentLook";
  const MOON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 10.3A5.6 5.6 0 0 1 5.7 2.8a5.6 5.6 0 1 0 7.5 7.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const SUN = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const isDarkLook = () => document.documentElement.classList.contains("dark");
  (function initLook() {
    let v = "";
    try { v = localStorage.getItem(LOOK_KEY) || ""; } catch { /* none */ }
    if (!v) { try { v = new URLSearchParams(location.search).get("look") || ""; } catch { /* none */ } }
    document.documentElement.classList.toggle("dark", v === "dark");
  })();
  function toggleLook() {
    const dark = !isDarkLook();
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem(LOOK_KEY, dark ? "dark" : "light"); } catch { /* this visit only */ }
    const b = document.querySelector('[data-x="mode"]');
    if (b) { b.innerHTML = dark ? SUN : MOON; b.title = dark ? "Light mode" : "Dark mode"; b.setAttribute("aria-label", b.title); }
  }
  const modeBtn = () => `<button type="button" class="mode" data-x="mode" title="${isDarkLook() ? "Light mode" : "Dark mode"}" aria-label="${isDarkLook() ? "Light mode" : "Dark mode"}">${isDarkLook() ? SUN : MOON}</button>`;
  const app = document.getElementById("app");
  const token = (location.hash || "").replace(/^#/, "").trim();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const COLORS = ["#3b5bdb", "#0c8599", "#ae3ec9", "#e8590c", "#2f9e44", "#c2255c", "#1971c2", "#7048e8"];
  const colorOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
  const initials = n => String(n || "?").trim().split(/\s+/).map(w => w[0] || "").join("").slice(0, 2).toUpperCase();
  const first = n => String(n || "").trim().split(/\s+/)[0] || "";
  const fmtDay = t => t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
  const WORD = { yes: "Yes, meet", maybe: "Maybe", no: "No" };
  const DOC = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M4 1.8h5.2L12.5 5v9.2H4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M9 1.8V5.2h3.4M6 8.2h4.4M6 10.6h3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const NAME_KEY = "presentReviewer";

  async function rpc(fn, args) {
    const res = await fetch(`${API}/rpc/${fn}`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(args) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  let deck = null, at = 0, me = "";
  try { me = localStorage.getItem(NAME_KEY) || ""; } catch { /* none */ }
  const mine = it => (it.answers || []).find(a => String(a.reviewer).toLowerCase() === me.toLowerCase()) || null;
  const others = it => (it.answers || []).filter(a => String(a.reviewer).toLowerCase() !== me.toLowerCase() && (a.decision || a.comment));
  const isPhone = () => window.matchMedia("(max-width: 760px)").matches;

  function gone(why) {
    app.innerHTML = `<div class="gone"><div class="gone-card"><b>${why === "error" ? "Couldn't load the shortlist" : "This link doesn't work any more"}</b>
      <p>${why === "error" ? "Check your connection and reload the page." : "It may have run out or been closed. Ask the recruiter who sent it for a new one."}</p></div></div>`;
  }

  async function load() {
    if (!/^[0-9a-f]{64}$/.test(token)) return gone("gone");
    try {
      const d = await rpc("present_open", { p_token: token });
      if (!d || d.result !== "ok") return gone("gone");
      deck = d;
    } catch { return gone("error"); }
    document.title = `${deck.role || deck.title || "Shortlist"} · ${deck.client || "Shortlist"}`;
    if (!deck.items.length) {
      app.innerHTML = `<div class="gone"><div class="gone-card"><b>No candidates here yet</b><p>${esc(first(deck.recruiter) || "The recruiter")} hasn't added anyone to this shortlist yet.</p></div></div>`;
      return;
    }
    draw();
    if (!me) askName();
  }

  function header() {
    const logo = deck.logo && /^data:image\//.test(deck.logo) ? `<img src="${esc(deck.logo)}" alt="">` : esc(initials(deck.client || "?"));
    return `<header class="top">
      <span class="logo">${logo}</span>
      <div class="top-t"><h1>${esc(deck.role || deck.title || "Shortlist")}</h1>
        <div class="sub">${esc([deck.client, deck.town, `${deck.items.length} candidate${deck.items.length === 1 ? "" : "s"}`].filter(Boolean).join(" · "))}</div></div>
      <div class="by"><b>${esc(deck.recruiter || "")}</b>The Ripple Effect</div>${modeBtn()}
    </header>`;
  }
  const pill = d => d ? `<span class="st ${d === "yes" ? "y" : d === "maybe" ? "m" : "n"}">${d === "yes" ? "Yes" : d === "maybe" ? "Maybe" : "No"}</span>` : `<span class="st o">Open</span>`;

  // v6.3.2 (Chris: a CV from their LinkedIn, "Groq tidies it", layout "B, tabs"): Overview (what the recruiter wrote) and CV.
  let tab = "overview";
  const yrs = j => [j.from, j.to].filter(Boolean).join(" – ");
  function cvHtml(it) {
    const cv = it.cv || {}, jobs = cv.experience || [], edu = cv.education || [], skills = cv.skills || [], langs = cv.languages || [];
    return `<div class="cv">
      ${cv.summary ? `<p class="sum">${esc(cv.summary)}</p>` : ""}
      ${jobs.length ? `<h3 class="tag">Experience</h3><ol class="jobs">${jobs.map(j => `<li><div class="jh"><b>${esc(j.title)}</b><span>${esc(j.company)}</span></div>
        <div class="jd">${esc([yrs(j), j.location].filter(Boolean).join(" · "))}</div>${j.text ? `<p class="jt">${esc(j.text)}</p>` : (j.points || []).length ? `<ul>${j.points.map(p => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ol>` : ""}
      ${edu.length || langs.length || skills.length ? `<div class="cv2"><div>
        ${edu.length ? `<h3 class="tag">Education</h3>${edu.map(e => `<div class="ed"><b>${esc(e.degree || e.school)}</b><span>${esc([e.degree ? e.school : "", yrs(e)].filter(Boolean).join(" · "))}</span>${e.text ? `<small class="edt">${esc(e.text)}</small>` : ""}</div>`).join("")}` : ""}
        ${langs.length ? `<h3 class="tag">Languages</h3>${langs.map(l => `<div class="ed"><b>${esc(l.name)}</b><span>${esc(l.level || "")}</span></div>`).join("")}` : ""}</div>
        <div>${skills.length ? `<h3 class="tag">Skills</h3><div class="sk">${skills.map(x => `<span>${esc(x)}</span>`).join("")}</div>` : ""}</div></div>` : ""}
      <div class="cvf">${cv.source === "linkedin" ? "From their LinkedIn profile" : "From their LinkedIn profile, tidied by The Ripple Effect"} · <button type="button" class="link" data-pdf>Download as PDF</button></div>
    </div>`;
  }
  // CV as PDF: the browser's print, with only this person's CV on the page (Save as PDF in the print window).
  function printCv() {
    const it = deck.items[at];
    if (!it || !it.cv) return;
    let box = document.getElementById("print-cv");
    if (!box) { box = document.createElement("div"); box.id = "print-cv"; document.body.appendChild(box); }
    box.innerHTML = `<div class="pc-h"><h1>${esc(it.name)}</h1><div>${esc([it.headline, it.employer].filter(Boolean).join(" at "))}${it.town ? ` · ${esc(it.town)}` : ""}</div>
      <div class="pc-by">Presented by The Ripple Effect${deck.client ? ` to ${esc(deck.client)}` : ""}${deck.role ? ` for ${esc(deck.role)}` : ""}</div></div>${cvHtml(it).replace(/<div class="cvf">[\s\S]*?<\/div>\s*<\/div>$/, "</div>")}`;
    const was = document.title;
    document.title = `${it.name} – CV`;
    document.body.classList.add("printing-cv");
    const done = () => { document.body.classList.remove("printing-cv"); document.title = was; window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1500);
  }

  // v6.4.2 (Chris: "no automatic dots should be made unless its written with '-' then make it dotted"): a line starting
  // with "-" (or "•") is a point in a dotted list; any other line is plain text.
  function commentsHtml(lines) {
    let out = "", pts = [];
    const flush = () => { if (pts.length) { out += `<ul>${pts.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`; pts = []; } };
    lines.forEach(l => { const m = l.match(/^[-–•]\s*(.*)$/); if (m) { if (m[1]) pts.push(m[1]); } else { flush(); out += `<p>${esc(l)}</p>`; } });
    flush();
    return out;
  }

  function candidateHtml(it, k) {
    // v6.4.5 (Chris: "only consider relevant experience ... never write years of experience in the candidate sub headline"):
    // the years are the relevant ones, filled in by hand, and shown here, not under the name.
    const rel = String(it.years || "").trim(), relText = rel ? (/^\d+$/.test(rel) ? `${rel} ${rel === "1" ? "year" : "years"}` : /year|år/i.test(rel) ? rel : `${rel} years`) : "";
    const a = mine(it), facts = [["Relevant experience", relText], ["Lives in", it.town], ["Works", it.work_mode], ["Salary", it.salary], ["Notice", it.notice]].filter(([, v]) => v);
    // v6.4.4 (Chris: "'-' in comments should be made to bullet list"): the message to the client too (msg below).
    // v6.4.1 (Chris: one field for our comments): the comments, one point per line; a line written earlier as "your line"
    // (the quote) is the last point.
    const lines = [String(it.strengths || ""), String(it.personal_line || "")].join("\n").split("\n").map(s => s.trim()).filter(Boolean);
    const sub = [it.headline && it.employer ? `${it.headline} at ${it.employer}` : it.headline || it.employer, it.seniority].filter(Boolean).join(" · ");
    return `<div class="cand" data-k="${k}">
      <div class="hd"><span class="av" style="background:${colorOf(it.name)}">${esc(initials(it.name))}</span>
        <div class="hd-t"><h2>${esc(it.name)}</h2><div class="t">${esc(sub)}</div>
          ${it.linkedin || it.cv ? `<div class="links">${it.linkedin ? `<a class="lnk" href="${esc(it.linkedin)}" target="_blank" rel="noopener noreferrer"><i class="in">in</i>LinkedIn</a>` : ""}${it.cv ? `<button type="button" class="lnk" data-pdf>${DOC}CV as PDF</button>` : ""}</div>` : ""}</div>
        <div class="nav"><button type="button" class="arw" data-go="-1" aria-label="Previous candidate"${k === 0 ? " disabled" : ""}>‹</button><span>${k + 1} of ${deck.items.length}</span><button type="button" class="arw" data-go="1" aria-label="Next candidate"${k === deck.items.length - 1 ? " disabled" : ""}>›</button></div></div>
      ${it.cv ? `<div class="tabs" role="tablist"><button type="button" role="tab" data-tab="overview" aria-selected="${tab !== "cv"}" class="${tab !== "cv" ? "on" : ""}">Overview</button><button type="button" role="tab" data-tab="cv" aria-selected="${tab === "cv"}" class="${tab === "cv" ? "on" : ""}">CV</button></div>` : ""}
      ${it.cv && tab === "cv" ? cvHtml(it) : `<div class="cols">
        ${lines.length ? `<div class="why"><h3 class="tag">Comment</h3>${commentsHtml(lines)}</div>` : "<div></div>"}
        ${facts.length ? `<div><h3 class="tag">The practical</h3><dl class="kv">${facts.map(([k2, v]) => `<dt>${esc(k2)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>` : ""}
      </div>
`}
      ${answerHtml(it, a)}
      ${others(it).length ? `<div class="others">${others(it).map(o => `<span><b>${esc(o.reviewer)}</b> ${o.decision ? esc(WORD[o.decision]) : ""}${o.comment ? ` · “${esc(o.comment)}”` : ""}</span>`).join("")}</div>` : ""}
    </div>`;
  }

  // v6.4.4 (Chris: "a way to lock in the answer and comment from the receiver, not it auto saves ... a button to save their
  // choices"): choosing and typing make a draft on this page; Send gives it to the recruiter (present_answer). A sent answer
  // shows as a card with Change; changing it makes a new draft to send. Unsent drafts are marked in the list, and the page
  // asks before it's closed with one.
  const drafts = {}, editing = {};
  const recruiter = () => first(deck.recruiter) || "the recruiter";
  const draftOf = it => drafts[it.id] || (drafts[it.id] = { decision: "", comment: "" });
  const hasDraft = it => { const d = drafts[it.id]; return !!(d && (d.decision || d.comment.trim()) && (!mine(it) || !mine(it).decision || editing[it.id])); };
  function answerHtml(it, a) {
    const sent = a && a.decision;
    if (sent && !editing[it.id]) {
      return `<div class="act done" aria-live="polite"><div class="act-in">
        <div class="sent-card"><span class="sent-ic ${a.decision === "yes" ? "y" : "n"}" aria-hidden="true">${a.decision === "yes" ? "✓" : "✕"}</span>
          <b>${a.decision === "yes" ? "You'd like to meet " + esc(first(it.name) || "them") : "Not this time"}</b>
          ${a.comment ? `<span>“${esc(a.comment)}”</span>` : ""}<small>Sent to ${esc(recruiter())}${me ? ` as ${esc(me)}` : ""}</small>
          <button type="button" class="ghost" data-x="change">Change answer</button></div>
      </div></div>`;
    }
    const d = draftOf(it);
    // v6.4.5 (Chris: "Send ... not include the name"; "a very symmetric and nice way for these buttons"): one centred
    // column: the heading, two equal answers, the line, Send the same width (Cancel and Send in halves when changing).
    return `<div class="act"><div class="act-in">
      <div class="act-h"><b>${sent ? "Change your answer" : "Your answer"}</b><small>Pick one, add a line if you like, then press Send.</small></div>
      <div class="dec" role="group" aria-label="Your answer about ${esc(it.name)}">${["yes", "no"].map(x => `<button type="button" class="${x[0]}${d.decision === x ? " on" : ""}" data-dec="${x}" aria-pressed="${d.decision === x}"><i aria-hidden="true">${x === "yes" ? "✓" : "✕"}</i>${WORD[x]}</button>`).join("")}</div>
      <textarea rows="2" data-line placeholder="Why? A line for ${esc(recruiter())} (optional)">${esc(d.comment)}</textarea>
      <div class="send-row${sent ? " two" : ""}">${sent ? `<button type="button" class="ghost" data-x="cancel">Cancel</button>` : ""}<button type="button" class="send" data-x="send"${d.decision ? "" : " disabled"} title="${d.decision ? "Send (Ctrl+Enter)" : "Pick Yes, meet or No first"}">Send</button></div>
      <small class="saved" aria-live="polite"></small>
    </div></div>`;
  }
  function draw() {
    const it = deck.items[at];
    const answered = deck.items.filter(x => mine(x) && mine(x).decision).length;
    app.innerHTML = `${header()}
      <div class="progress" aria-hidden="true">${deck.items.map((x, k) => `<i class="${mine(x) && mine(x).decision ? "d" : ""}${k === at ? " cur" : ""}"></i>`).join("")}</div>
      <div class="wrap">
        <nav class="list" aria-label="Candidates"><div class="tag lh">Shortlist</div>${deck.items.map((x, k) => `<button type="button" class="li${k === at ? " on" : ""}" data-at="${k}">
          <span class="av sm" style="background:${colorOf(x.name)}">${esc(initials(x.name))}</span><span class="li-t"><b>${esc(x.name)}</b><small>${esc(x.headline || "")}</small></span>${hasDraft(x) ? `<span class="st dr">Draft</span>` : pill(mine(x) && mine(x).decision)}</button>`).join("")}
          <div class="me">${me ? `Answering as <b>${esc(me)}</b> · <button type="button" class="link" data-x="name">change</button>` : `<button type="button" class="link" data-x="name">Add your name</button>`}</div>
        </nav>
        <main class="main">${candidateHtml(it, at)}</main>
      </div>
      <div class="me me-ph">${me ? `Answering as <b>${esc(me)}</b> · <button type="button" class="link" data-x="name">change</button>` : `<button type="button" class="link" data-x="name">Add your name</button>`}</div>
      <footer class="foot">${answered} of ${deck.items.length} answered · Pick an answer and press Send: ${esc(recruiter())} gets it at once, and you can change it later.<br>
        Shared privately by The Ripple Effect. This link works until ${esc(fmtDay(deck.expires_at))}.</footer>`;
    wire();
  }

  function wire() {
    app.querySelectorAll("[data-at]").forEach(b => b.addEventListener("click", () => { go(Number(b.dataset.at)); }));
    app.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(at + Number(b.dataset.go))));
    app.querySelectorAll('[data-x="name"]').forEach(b => b.addEventListener("click", () => askName(true)));
    app.querySelectorAll('[data-x="mode"]').forEach(b => b.addEventListener("click", toggleLook));
    app.querySelectorAll("[data-dec]").forEach(b => b.addEventListener("click", () => decide(b.dataset.dec)));
    app.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { tab = b.dataset.tab; draw(); }));
    app.querySelectorAll("[data-pdf]").forEach(b => b.addEventListener("click", printCv));
    app.querySelectorAll('[data-x="send"]').forEach(b => b.addEventListener("click", sendAnswer));
    app.querySelectorAll('[data-x="change"]').forEach(b => b.addEventListener("click", () => {
      const it = deck.items[at], a = mine(it);
      editing[it.id] = true; drafts[it.id] = { decision: a ? a.decision || "" : "", comment: a ? a.comment || "" : "" }; draw();
      const ta = app.querySelector("[data-line]"); if (ta) ta.focus();
    }));
    app.querySelectorAll('[data-x="cancel"]').forEach(b => b.addEventListener("click", () => { const it = deck.items[at]; editing[it.id] = false; delete drafts[it.id]; draw(); }));
    const ta = app.querySelector("[data-line]");
    if (ta) {
      ta.addEventListener("input", () => { draftOf(deck.items[at]).comment = ta.value; markList(); });
      ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendAnswer(); } });
    }
  }
  // The list's pill for the person on screen (Draft / Yes / No / Open), without redrawing what's being typed.
  function markList() {
    const it = deck.items[at], li = app.querySelector(`.li[data-at="${at}"] .st`);
    if (li) li.outerHTML = hasDraft(it) ? `<span class="st dr">Draft</span>` : pill(mine(it) && mine(it).decision);
  }
  function go(k) {
    if (k < 0 || k >= deck.items.length || k === at) return;
    at = k; draw();
    if (isPhone()) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function post(it, decision, comment) {
    const saved = app.querySelector(".saved");
    if (saved) saved.textContent = "Sending…";
    try {
      const r = await rpc("present_answer", { p_token: token, p_item: it.id, p_reviewer: me || "", p_decision: decision || "", p_comment: comment || "" });
      if (!r || r.result !== "ok") { if (r && r.result === "gone") return gone("gone"); throw new Error(r && r.result); }
      const who = r.reviewer || me;
      it.answers = (it.answers || []).filter(a => String(a.reviewer).toLowerCase() !== String(who).toLowerCase()).concat([{ reviewer: who, decision: r.decision, comment: r.comment }]);
      if (!me) { me = who; }
      return true;
    } catch {
      const s2 = app.querySelector(".saved");
      if (s2) s2.textContent = "Couldn't send. Check your connection and try again.";
      return false;
    }
  }
  function decide(d) {
    const it = deck.items[at], dr = draftOf(it), ta = app.querySelector("[data-line]");
    if (ta) dr.comment = ta.value;
    dr.decision = dr.decision === d ? "" : d;
    draw();
  }
  let sending = false;
  async function sendAnswer() {
    const it = deck.items[at], d = draftOf(it), ta = app.querySelector("[data-line]");
    if (ta) d.comment = ta.value;
    if (!d.decision || sending) return;
    if (!me && !(await askName())) return;
    sending = true;
    const btn = app.querySelector('[data-x="send"]'); if (btn) btn.disabled = true;
    const ok = await post(it, d.decision, d.comment);
    sending = false;
    if (!ok) { const b2 = app.querySelector('[data-x="send"]'); if (b2) b2.disabled = false; return; }
    delete drafts[it.id]; editing[it.id] = false;
    draw();
    const card = app.querySelector(".sent-card"); if (card) card.classList.add("pop");
    // On to the next one they haven't answered, after a moment so they see it went.
    const k = deck.items.findIndex((x, i) => i !== at && !(mine(x) && mine(x).decision));
    if (k >= 0) setTimeout(() => { if (!app.querySelector("[data-line]:focus") && !hasDraft(deck.items[at])) go(k); }, 1100);
  }
  window.addEventListener("beforeunload", e => { if (deck && deck.items.some(hasDraft)) { e.preventDefault(); e.returnValue = ""; } });

  // Their name, once (kept on this device), so the recruiter knows who answered when several people at the client look.
  function askName(change) {
    return new Promise(resolve => {
      const box = document.createElement("div");
      box.className = "ask";
      box.innerHTML = `<form class="ask-card"><b>${change ? "Change your name" : "Who's answering?"}</b>
        <p>Your name goes with your answers, so ${esc(first(deck.recruiter) || "the recruiter")} knows who said what.</p>
        <input name="n" autocomplete="name" maxlength="60" placeholder="Your name, e.g. Anna (CTO)" value="${esc(me)}">
        <div class="ask-acts">${change ? `<button type="button" class="ghost" data-x="cancel">Cancel</button>` : ""}<button type="submit" class="pri">Continue</button></div></form>`;
      document.body.appendChild(box);
      const input = box.querySelector("input");
      setTimeout(() => input.focus(), 30);
      const done = v => { box.remove(); resolve(v); };
      box.querySelector("form").addEventListener("submit", e => {
        e.preventDefault();
        const v = input.value.trim().slice(0, 60);
        if (!v) { input.focus(); return; }
        me = v; try { localStorage.setItem(NAME_KEY, v); } catch { /* this visit only */ }
        draw(); done(true);
      });
      const cancel = box.querySelector('[data-x="cancel"]');
      if (cancel) cancel.addEventListener("click", () => done(false));
    });
  }

  // Swipe between candidates on a phone.
  let sx = null, sy = null;
  document.addEventListener("touchstart", e => { if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  document.addEventListener("touchend", e => {
    if (sx == null || !deck || !isPhone()) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    sx = sy = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && !(e.target.closest && e.target.closest("textarea, input"))) go(at + (dx < 0 ? 1 : -1));
  }, { passive: true });
  window.addEventListener("hashchange", () => location.reload());

  load();
})();
