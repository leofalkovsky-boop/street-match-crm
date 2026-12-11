/*
 * Street Match CRM: website chat widget.
 * Add to any site:  <script src="https://crm.leofalkovsky.com/widget.js" data-name="Ava" defer></script>
 * Optional: data-color="#1d2bd8", data-agent="Leo Falkovsky".
 */
(function () {
  if (window.__smChat) return;
  window.__smChat = true;
  var script = document.currentScript;
  var base = new URL(script.src).origin;
  var NAME = script.getAttribute("data-name") || "Ava";
  var AGENT = script.getAttribute("data-agent") || "Leo Falkovsky";
  var COLOR = script.getAttribute("data-color") || "#1d2bd8";
  var KEY = "sm-chat-session";
  var sessionId;
  try { sessionId = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  var started = !!sessionId;
  if (!sessionId) {
    sessionId = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, "");
  }
  var lastAt = "";
  var seen = {};
  var timer = null;

  var host = document.createElement("div");
  var root = host.attachShadow({ mode: "open" });
  root.innerHTML =
    '<style>' +
    ':host{all:initial}[hidden]{display:none!important}*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,sans-serif}' +
    '.fab{position:fixed;right:20px;bottom:20px;z-index:2147483000;min-height:52px;padding:0 20px;border:0;border-radius:999px;background:' + COLOR + ';color:#fff;font-size:16px;font-weight:600;box-shadow:0 8px 24px #0003;cursor:pointer}' +
    '.panel{position:fixed;right:20px;bottom:84px;z-index:2147483000;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));display:none;flex-direction:column;background:#fff;color:#14110f;border-radius:16px;box-shadow:0 20px 60px #0004;overflow:hidden}' +
    '.panel.open{display:flex}.hd{background:' + COLOR + ';color:#fff;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;gap:8px}' +
    '.hd b{display:block;font-size:16px}.hd span{font-size:13px;opacity:.9}.x{background:none;border:0;color:#fff;font-size:24px;min-width:44px;min-height:44px;cursor:pointer}' +
    '.log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#f6f7fb}' +
    '.m{max-width:85%;padding:9px 13px;border-radius:14px;font-size:15px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}' +
    '.a{background:#fff;border:1px solid #e3e5ec;align-self:flex-start}.y{background:' + COLOR + ';color:#fff;align-self:flex-end}' +
    'form{display:grid;gap:8px;padding:12px;border-top:1px solid #e3e5ec;background:#fff}' +
    'input,textarea{width:100%;min-height:44px;padding:9px 12px;border:1px solid #cfd3de;border-radius:10px;font-size:16px;color:#14110f;background:#fff}' +
    'textarea{min-height:44px;max-height:120px;resize:none}.row{display:flex;gap:8px}' +
    '.send{min-height:44px;padding:0 16px;border:0;border-radius:10px;background:' + COLOR + ';color:#fff;font-weight:600;font-size:15px;cursor:pointer}' +
    'label{font-size:13px;color:#3d4150;display:grid;gap:3px}.chk{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:#5d6170}.chk input{width:18px;min-height:18px;margin-top:2px}' +
    '.err{color:#b42318;font-size:13px;margin:0}.note{font-size:11px;color:#5d6170;margin:0}' +
    '</style>' +
    '<button class="fab" aria-expanded="false" aria-controls="p">Chat with us</button>' +
    '<section class="panel" id="p" role="dialog" aria-label="Chat with ' + NAME + '">' +
    '<div class="hd"><div><b>' + NAME + '</b><span>' + AGENT + "'s assistant</span></div><button class=\"x\" aria-label=\"Close chat\">×</button></div>" +
    '<div class="log" aria-live="polite"></div>' +
    '<form class="start"><p class="note">Hi! Tell us who you are and ' + NAME + ' will help right away.</p>' +
    '<label>Name<input name="name" autocomplete="name" required></label>' +
    '<label>Email or mobile<input name="contact" autocomplete="email" required></label>' +
    '<label>How can we help?<textarea name="text" required></textarea></label>' +
    '<label class="chk"><input type="checkbox" name="consent"> I agree to receive texts and emails from ' + AGENT + ' about my inquiry. I can opt out anytime.</label>' +
    '<p class="err" hidden></p><button class="send">Start chat</button>' +
    '<p class="note">' + NAME + ' is an AI assistant working with ' + AGENT + '.</p></form>' +
    '<form class="chat" hidden><div class="row"><textarea name="text" aria-label="Your message" placeholder="Type a message" required></textarea><button class="send">Send</button></div><p class="err" hidden></p></form>' +
    "</section>";
  document.body.appendChild(host);

  var $ = function (s) { return root.querySelector(s); };
  var fab = $(".fab"), panel = $(".panel"), log = $(".log"), start = $(".start"), chat = $(".chat");

  function add(m) {
    if (seen[m.id]) return;
    seen[m.id] = 1;
    var d = document.createElement("div");
    d.className = "m " + (m.from === "you" ? "y" : "a");
    d.textContent = m.text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    if (m.at > lastAt) lastAt = m.at;
  }
  function showErr(form, t) { var e = form.querySelector(".err"); e.textContent = t || ""; e.hidden = !t; }
  function poll() {
    fetch(base + "/api/chat?sessionId=" + encodeURIComponent(sessionId) + (lastAt ? "&after=" + encodeURIComponent(lastAt) : ""))
      .then(function (r) { return r.ok ? r.json() : { messages: [] }; })
      .then(function (d) { (d.messages || []).forEach(add); })
      .catch(function () {});
  }
  function begin() {
    start.hidden = true;
    chat.hidden = false;
    poll();
    if (!timer) timer = setInterval(function () { if (panel.classList.contains("open")) poll(); }, 5000);
  }
  function post(body, form) {
    var btn = form.querySelector(".send");
    btn.disabled = true;
    showErr(form, "");
    return fetch(base + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.text().then(function (t) {
          var d = {};
          try { d = t ? JSON.parse(t) : {}; } catch (e) { d = {}; }
          if (!r.ok) throw new Error(d.error || "Sorry, the chat hit a problem. Please try again in a minute.");
          return d;
        });
      }, function () { throw new Error("Couldn't reach the chat. Check your connection and try again."); })
      .then(function (d) { (d.messages || []).forEach(add); return d; })
      .finally(function () { btn.disabled = false; });
  }

  function toggle(open) {
    panel.classList.toggle("open", open);
    fab.setAttribute("aria-expanded", String(open));
    if (open && started) begin();
    if (open) (started ? chat : start).querySelector("input,textarea").focus();
  }
  fab.addEventListener("click", function () { toggle(!panel.classList.contains("open")); });
  $(".x").addEventListener("click", function () { toggle(false); fab.focus(); });

  start.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = new FormData(start);
    var c = String(f.get("contact") || "").trim();
    var isEmail = c.indexOf("@") > 0;
    post({ sessionId: sessionId, name: String(f.get("name") || "").trim(), email: isEmail ? c : undefined, phone: isEmail ? undefined : c,
      consent: !!f.get("consent"), page: location.href.slice(0, 300), text: String(f.get("text") || "").trim() }, start)
      .then(function () { started = true; try { localStorage.setItem(KEY, sessionId); } catch { /* storage blocked */ } begin(); chat.querySelector("textarea").focus(); })
      .catch(function (x) { showErr(start, x.message); });
  });
  chat.addEventListener("submit", function (e) {
    e.preventDefault();
    var t = chat.querySelector("textarea");
    var text = t.value.trim();
    if (!text) return;
    post({ sessionId: sessionId, text: text }, chat).then(function () { t.value = ""; }).catch(function (x) { showErr(chat, x.message); });
  });
  chat.querySelector("textarea").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); chat.requestSubmit(); }
  });
})();
