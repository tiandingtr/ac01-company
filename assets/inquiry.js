(function () {
  var form = document.getElementById("inquiry");
  if (!form) return;
  var loadedAt = Date.now();
  var hidden = form.querySelector('input[name="loaded_at"]');
  if (hidden) hidden.value = String(loadedAt);
  var failText = form.getAttribute("data-fail") || "";
  var thanks = form.getAttribute("data-thanks") || "";
  var alertBox = document.getElementById("inquiry-error");
  var button = form.querySelector('button[type="submit"]');

  function showFail() {
    if (alertBox) {
      alertBox.hidden = false;
      alertBox.textContent = failText;
    }
    if (button) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }

  function field(name) {
    var el = form.querySelector('[name="' + name + '"]');
    return el ? String(el.value || "").trim() : "";
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (alertBox) alertBox.hidden = true;
    if (typeof form.reportValidity === "function" && !form.reportValidity()) return;
    if (Date.now() - loadedAt < 3000) {
      showFail();
      return;
    }
    var extra = field("extra_field");
    if (extra) {
      showFail();
      return;
    }
    var endpoint = String(window.TIANDING_INQUIRY_ENDPOINT || "").trim();
    if (!endpoint) {
      showFail();
      return;
    }
    var payload = {
      lang: form.getAttribute("data-lang"),
      company: field("company"),
      contact: field("contact"),
      country: field("country"),
      email: field("email"),
      category: field("category"),
      quantity: field("quantity"),
      market: field("market"),
      whatsapp: field("whatsapp"),
      wechat: field("wechat"),
      certification: field("certification"),
      leadTime: field("lead_time"),
      notes: field("notes"),
      extra_field: extra,
      loadedAt: loadedAt
    };
    if (button) {
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
    }
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 8000);
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(payload),
      signal: controller.signal
    }).then(function (res) {
      clearTimeout(timer);
      if (res.status < 200 || res.status >= 300) {
        showFail();
        return null;
      }
      return res.text();
    }).then(function (text) {
      if (text == null) return;
      var data = null;
      try { data = JSON.parse(text); } catch (err) { data = null; }
      if (data && data.ok === true) {
        window.location.assign(thanks + "?status=sent");
        return;
      }
      showFail();
    }).catch(function () {
      clearTimeout(timer);
      showFail();
    });
  });
})();
