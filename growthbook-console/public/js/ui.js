export const $ = (sel, root = document) => root.querySelector(sel);

export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);

  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;

    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }

  for (const c of children.flat()) if (c != null) el.append(c instanceof Node ? c : String(c));

  return el;
}

let messageTimer;

export function showMessage(text, ok = false) {
  const box = $("#msg");

  box.className = ok ? "ok" : "err";

  box.textContent = text;

  clearTimeout(messageTimer);

  if (ok) messageTimer = setTimeout(() => (box.textContent = ""), 4000);
}

export const action = (fn) => async (event) => {
  if (event?.preventDefault && event.type === "submit") event.preventDefault();

  const btn = event?.submitter || (event?.currentTarget?.tagName === "BUTTON" ? event.currentTarget : null);

  if (btn) btn.disabled = true;

  try {
    await fn(event);
  } catch (err) {
    showMessage(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
};

export function table(headers, rows, emptyText = "Nada para mostrar.") {
  const out = [
    h(
      "tr",
      {},
      headers.map((x) => h("th", {}, x)),
    ),
  ];

  if (!rows.length) out.push(h("tr", {}, h("td", { colspan: headers.length }, emptyText)));

  for (const r of rows)
    out.push(
      r instanceof Node
        ? r
        : h(
            "tr",
            {},
            r.map((c) => h("td", {}, c)),
          ),
    );

  return out;
}

export const formatValue = (v) => (typeof v === "string" ? v : JSON.stringify(v));

export function savedMessage(result, okText) {
  if (result?.held)
    showMessage(
      `${okText} — mas o GrowthBook reteve a alteração para APROVAÇÃO (HTTP 202). Aprove no painel do GrowthBook para publicar.`,
    );
  else showMessage(okText, true);
}
