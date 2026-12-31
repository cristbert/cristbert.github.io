/*
 * Panel de control de Mesgot.
 *
 * Edita un borrador de los parámetros de Firebase Remote Config y lo publica a través de la edge
 * function `admin-remote-config`. Las reglas (qué se puede, qué ha cambiado, qué ve cada
 * plataforma) están en model.js; aquí solo está la pantalla.
 *
 * El panel NO habla con Google directamente: las credenciales con permiso de escritura no pueden
 * vivir en un navegador. La edge function las guarda y comprueba que quien llama es admin. El
 * control de acceso de este fichero es cosmético.
 */
import * as m from "./model.js?v=5";

const FUNCTION_URL =
  "https://ifvxhywcfxsobupctezb.supabase.co/functions/v1/admin-remote-config";

const sb = window.NetsusSupabase;
const preview = window.NetsusAnnouncementPreview;
const $ = (id) => document.getElementById(id);

const state = {
  catalog: { groups: [], themes: [], layouts: [], actions: [], app: {} },
  userName: "",
  /** Todo lo que hay en Firebase: lo de todas las versiones y lo que solo ven unas. */
  layers: { base: m.emptyConfig(), spans: [] },
  /** Las versiones que se están viendo: null = las que no tienen nada propio, o { os, from, until }. */
  view: null,
  /** Lo que tienen publicado esas versiones, y lo que se está editando. */
  published: m.emptyConfig(),
  draft: m.emptyConfig(),
  broken: [],
  /** Condiciones hechas en la consola de Firebase, que mandan más que el panel. */
  foreign: [],
  /** Se manda al publicar, para no pisar cambios ajenos. */
  etag: null,
  version: null,
  section: "home",
  platform: "all",
  /** Con qué luz se enseñan las miniaturas. */
  shots: "light",
  filters: { themes: "all", layouts: "all", buttons: "all" },
  search: { themes: "", layouts: "", buttons: "" },
  /** Aviso desplegado, por posición. */
  openAnnouncement: -1,
  preview: { language: "es", dark: true },
  /** null = sin pedir, "loading", { error } o la lista. */
  history: null,
  /** Lo elegido en la ventana de publicar. */
  review: null,
  /** Lo que se va a publicar entero: una versión anterior, una copia o quitar un rango. */
  snapshot: null,
  publishing: false
};

const SECTIONS = {
  home: { label: "Resumen", icon: "home", group: "", text: "Qué ven ahora mismo los usuarios." },
  themes: { label: "Temas", icon: "palette", group: "Aspecto", text: "Los colores y el fondo de la app.", platform: true },
  layouts: { label: "Diseños", icon: "layout", group: "Aspecto", text: "Dónde va cada cosa en la lista de chats.", platform: true },
  seasons: { label: "Temporadas", icon: "calendar", group: "Aspecto", text: "Un tema o un diseño que se pone y se quita solo.", platform: true },
  buttons: { label: "Botones y textos", icon: "toggle", group: "Contenido", text: "Oculta botones o cambia lo que dicen.", platform: true },
  announcements: { label: "Avisos", icon: "megaphone", group: "Contenido", text: "Carteles sobre la lista de chats.", platform: true },
  general: { label: "General", icon: "sliders", group: "Contenido", text: "Interruptores y enlaces.", platform: true },
  versions: { label: "Por versión", icon: "layers", group: "Control", text: "Lo que unas versiones tienen y las demás no." },
  history: { label: "Historial", icon: "history", group: "Control", text: "Lo publicado antes, para compararlo o recuperarlo." },
  backup: { label: "Copia y JSON", icon: "code", group: "Control", text: "Guarda, recupera o mira lo que se publica." }
};

// ---------------------------------------------------------------------------
// Piezas
// ---------------------------------------------------------------------------

const ICONS = {
  home: "M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6",
  palette: "M12 3a9 9 0 1 0 0 18c1.7 0 2-1 1.6-2-.6-1.5.3-3 2-3H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01M17 11h.01",
  layout: "M4 4h16v16H4zM4 9h16M10 9v11",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  toggle: "M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7zM16 12h.01",
  megaphone: "M4 10v4h3l9 5V5L7 10zM19 9.5a4 4 0 0 1 0 5M8 14l1 5h2.5",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  layers: "m12 3 9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5",
  history: "M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2",
  code: "m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z",
  refresh: "M20 11a8 8 0 1 0-2.3 6M20 5v6h-6",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  plus: "M12 5v14M5 12h14",
  undo: "M4 9h10a5 5 0 0 1 0 10h-3M8 5 4 9l4 4",
  check: "m5 12 5 5 9-10",
  alert: "M12 4 2.5 20h19zM12 10v4M12 17h.01",
  star: "m12 4 2.5 5.2 5.5.7-4 3.9 1 5.7-5-2.8-5 2.8 1-5.7-4-3.9 5.5-.7z",
  close: "M6 6l12 12M18 6 6 18",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"
};

const icon = (name) =>
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>';

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** data-* de un elemento: `data({do: "remove", id})`. */
const data = (values) =>
  Object.entries(values).map(([key, value]) => " data-" + key + '="' + esc(value) + '"').join("");

function button(label, action, { style = "", iconName = "", disabled = false, title = "", ...rest } = {}) {
  return '<button type="button" class="btn ' + style + '"' + data({ do: action, ...rest }) +
    (disabled ? " disabled" : "") + (title ? ' title="' + esc(title) + '"' : "") +
    (label ? "" : ' aria-label="' + esc(title) + '"') + ">" +
    (iconName ? icon(iconName) : "") + (label ? "<span>" + esc(label) + "</span>" : "") + "</button>";
}

function toggle(checked, values, { disabled = false, label = "" } = {}) {
  return '<input type="checkbox" class="switch" role="switch"' + data(values) +
    (label ? ' aria-label="' + esc(label) + '"' : "") + (checked ? " checked" : "") + (disabled ? " disabled" : "") + ">";
}

/** Opciones excluyentes en fila. */
function segments(options, selected, action, extra = {}) {
  return '<div class="segments" role="group">' + options.map(([value, label, mark]) =>
    '<button type="button" aria-pressed="' + (value === selected) + '"' + data({ do: action, value, ...extra }) + ">" +
    esc(label) + (mark ? '<i class="dot" title="Con cambios sin publicar"></i>' : "") + "</button>").join("") + "</div>";
}

function select(options, selected, values, label = "") {
  return "<select" + data(values) + (label ? ' aria-label="' + esc(label) + '"' : "") + ">" +
    options.map(([value, text]) => '<option value="' + esc(value) + '"' + (value === selected ? " selected" : "") + ">" +
      esc(text) + "</option>").join("") + "</select>";
}

const field = (label, control, hint = "") =>
  '<label class="field"><span>' + esc(label) + "</span>" + control + (hint ? "<small>" + esc(hint) + "</small>" : "") + "</label>";

const badge = (text, tone = "") => '<span class="badge ' + tone + '">' + esc(text) + "</span>";

const note = (html, tone = "") => '<div class="note ' + tone + '">' + (tone === "warn" ? icon("alert") : "") + "<div>" + html + "</div></div>";

const empty = (title, text, action = "") =>
  '<div class="empty"><strong>' + esc(title) + "</strong><p>" + esc(text) + "</p>" + action + "</div>";

const plural = (count, one, many) => count + " " + (count === 1 ? one : many);

const own = () => state.draft.platforms[state.platform];

/** Las pestañas que cuentan para las versiones que se están viendo. */
const platformKeys = () => state.view ? ["all", state.view.os] : m.PLATFORM_KEYS;

const changesNow = () => m.describeChanges(state.draft, state.published, state.catalog);
const problemsNow = () => m.findProblems(state.draft, state.catalog)
  .filter((problem) => platformKeys().includes(problem.platform));
const hasPending = () => Object.keys(m.changedValues(state.draft, state.published)).length > 0;

/** La última versión que conoce el panel. Solo la de Android: sale del build.gradle.kts. */
const knownVersion = (os) => (os === "android" ? state.catalog.app.versionCode : null);

const shot = (kind, id, mode = state.shots) =>
  '<img src="thumbs/' + (kind === "themes" ? "theme" : "layout") + "-" + esc(id) + "-" + mode +
  '.png" width="264" height="389" loading="lazy" alt="">';

const nameOf = (kind, id) => state.catalog[kind].find((item) => item.id === id)?.es ?? id;
const idsOf = (kind) => state.catalog[kind].map((item) => item.id);

const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const matches = (query, ...texts) => plain(texts.join(" ")).includes(plain(query.trim()));

function when(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "ahora mismo";
  if (minutes < 60) return "hace " + minutes + " min";
  if (minutes < 60 * 24) return "hace " + Math.round(minutes / 60) + " h";
  return date.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
}

function toast(text, tone = "") {
  const item = document.createElement("div");
  item.className = "toast " + tone;
  item.textContent = text;
  const box = $("toasts");
  box.append(item);
  // Se vuelve a abrir para que quede por encima de una ventana abierta después.
  box.hidePopover();
  box.showPopover();
  setTimeout(() => {
    item.remove();
    if (!box.childElementCount) box.hidePopover();
  }, tone === "error" ? 8000 : 4000);
}

// ---------------------------------------------------------------------------
// Edge function
// ---------------------------------------------------------------------------

async function call(method, { query = "", body } = {}) {
  const token = (await sb.client.auth.getSession()).data?.session?.access_token;
  if (!token) throw new Error("la sesión ha caducado, vuelve a iniciarla");
  const response = await fetch(FUNCTION_URL + query, {
    method,
    headers: { "Content-Type": "application/json", apikey: sb.anonKey, Authorization: "Bearer " + token },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "error " + response.status);
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function loadCatalog() {
  const read = async (name) => {
    const response = await fetch(name + "?v=" + Date.now());
    if (!response.ok) throw new Error("no se pudo cargar " + name);
    return response.json();
  };
  const [actions, looks] = await Promise.all([read("action-catalog.json"), read("appearance-catalog.json")]);
  state.catalog = { ...looks, actions: actions.actions, app: actions.app ?? {} };
}

/** Lee lo que hay ahora en Firebase y lo apunta como publicado. El borrador no se toca. */
async function loadPublished() {
  const payload = await call("GET");
  const { layers, broken, foreign } = m.readTemplate(payload);
  Object.assign(state, { etag: payload.etag, version: payload.version, broken, foreign, history: null });
  setPublished(layers);
}

/** Vuelve a leer sin perder lo que se está editando. */
async function reloadKeepingDraft() {
  const before = state.published;
  await loadPublished();
  state.draft = m.patch(state.published, before, state.draft);
}

/** @param view las versiones que se quieren ver. Si ya no tienen nada propio, se ven las generales. */
function setPublished(layers, view = state.view) {
  state.layers = layers;
  const span = m.findSpan(layers, view);
  state.view = span && { os: span.os, from: span.from, until: span.until };
  state.published = m.configAt(layers, state.view);
  if (!platformKeys().includes(state.platform)) state.platform = state.view.os;
}

/** Publica estas capas. Si Firebase no las acepta, no cambia nada. */
async function send(next, note, view) {
  const result = await call("POST", { body: { etag: state.etag, ...m.publishBody(next, state.layers), note } });
  Object.assign(state, { version: result.version, history: null, broken: [], etag: result.etag });
  setPublished(next, view);
  if (!result.etag) await loadPublished();
  state.draft = m.clone(state.published);
  state.openAnnouncement = -1;
}

async function loadHistory() {
  if (state.history) return;
  state.history = "loading";
  try {
    state.history = (await call("GET", { query: "?history=1" })).versions;
  } catch (error) {
    state.history = { error: error.message };
  }
  if (state.section === "history" || state.section === "home") render();
}

// ---------------------------------------------------------------------------
// Marco: menú, cabecera y barra de guardar
// ---------------------------------------------------------------------------

function render() {
  keepingFocus(() => {
    renderFrame();
    $("view").innerHTML = VIEWS[state.section]();
  });
}

/** Repintar no debe hacer perder el sitio a quien está escribiendo. */
function keepingFocus(paint) {
  const active = document.activeElement;
  const key = active?.dataset?.key;
  const range = key && "selectionStart" in active ? [active.selectionStart, active.selectionEnd] : null;
  paint();
  if (key) {
    const again = document.querySelector('[data-key="' + CSS.escape(key) + '"]');
    again?.focus({ preventScroll: true });
    if (range && range[0] !== null) again?.setSelectionRange?.(...range);
  }
}

/** Todo menos la sección: lo que cambia mientras se escribe en ella. */
function renderFrame() {
  const changes = changesNow();
  const problems = problemsNow();
  renderNav(changes, problems);
  renderTop(changes);
  renderSavebar(changes, problems);
}

function renderNav(changes, problems) {
  let group = "";
  $("nav").innerHTML = Object.entries(SECTIONS).map(([id, section]) => {
    const heading = section.group === group ? "" : '<p class="nav-group">' + esc(section.group) + "</p>";
    group = section.group;
    const count = changes.filter((change) => change.section === id).length;
    const wrong = problems.some((problem) => problem.section === id && problem.level === "error");
    return heading + '<button type="button" class="nav-item"' + data({ do: "go", section: id }) +
      (id === state.section ? ' aria-current="page"' : "") + ">" + icon(section.icon) + "<span>" + esc(section.label) + "</span>" +
      (wrong ? '<b class="count bad" title="Hay algo que corregir">!</b>'
        : count ? '<b class="count" title="Cambios sin publicar">' + count + "</b>" : "") + "</button>";
  }).join("");
  const dark = isDark();
  $("sideFoot").innerHTML =
    '<span class="who" title="' + esc(state.userName) + '">' + esc(state.userName) + "</span>" +
    button("", "mode", { style: "ghost square", iconName: dark ? "sun" : "moon", title: dark ? "Panel claro" : "Panel oscuro" });
}

function isDark() {
  const mode = document.documentElement.dataset.mode;
  return mode ? mode === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}

function renderTop(changes) {
  const section = SECTIONS[state.section];
  $("top").innerHTML =
    '<div class="top-title"><h1>' + esc(section.label) + "</h1><p>" + esc(section.text) + "</p></div>" +
    '<div class="top-tools">' +
    button("Buscar", "find", { style: "ghost search-btn", iconName: "search", title: "Buscar en todo el panel (Ctrl K)" }) +
    button("", "reload", { style: "ghost square", iconName: "refresh", title: "Volver a leer de Firebase" }) + "</div>" +
    (state.layers.spans.length && (section.platform || state.section === "home")
      ? '<div class="top-platform"><span>Estás viendo</span>' + select([
        ["", "Versiones generales"],
        ...state.layers.spans.map((span, index) => [String(index), m.spanText(span)])
      ], String(state.layers.spans.indexOf(m.findSpan(state.layers, state.view))).replace("-1", ""), { edit: "view", key: "view" }, "Versiones que estás viendo") +
        "<small>" + (state.view ? "Solo estas versiones ven esto." : "Las que no tienen nada propio.") + "</small></div>"
      : "") +
    (section.platform
      ? '<div class="top-platform"><span>Se aplica en</span>' + segments(
        platformKeys().map((key) => [
          key, m.PLATFORMS[key].label,
          changes.some((change) => change.platform === key && change.section === state.section)
        ]), state.platform, "platform") + "<small>" + esc(platformHint()) + "</small></div>"
      : "");
}

function platformHint() {
  if (state.section === "announcements") return "Cada app tiene los suyos.";
  if (state.platform === "all") return state.view ? "Lo común, pero solo para estas versiones." : "Android e iOS a la vez.";
  return "Solo " + m.PLATFORMS[state.platform].label + ". Se suma a lo de Todas.";
}

function renderSavebar(changes, problems) {
  const errors = problems.filter((problem) => problem.level === "error");
  $("savebar").hidden = !changes.length;
  $("savebar").innerHTML = "<div><strong>" + plural(changes.length, "cambio sin publicar", "cambios sin publicar") + "</strong><span>" +
    esc(errors.length ? plural(errors.length, "cosa por corregir antes", "cosas por corregir antes") : "Los usuarios aún no los ven.") +
    "</span></div>" + button("Descartar", "discard", { style: "ghost" }) +
    button("Revisar y publicar", "review", { style: "primary" });
}

// ---------------------------------------------------------------------------
// Resumen
// ---------------------------------------------------------------------------

function viewHome() {
  const { draft, catalog } = state;
  const problems = problemsNow();
  const count = (pick) => platformKeys().reduce((sum, key) => sum + pick(draft.platforms[key]), 0);
  const removed = (kind) => new Set(platformKeys().flatMap((key) => draft.platforms[key][kind].removed)).size;
  const overrides = (test) => count((platform) => Object.values(platform.overrides).filter(test).length);

  const phones = platformKeys().filter((key) => key !== "all").map((key) => {
    const theme = m.effectiveDefault(draft, key, "themes", idsOf("themes"));
    const layout = m.effectiveDefault(draft, key, "layouts", idsOf("layouts"));
    const season = m.seasonsFor(draft, key).find((item) => m.seasonIncludes(item, m.today()));
    return '<article class="now"><div class="now-shots">' + shot("themes", theme) + shot("layouts", layout) + "</div><div>" +
      "<h3>" + m.PLATFORMS[key].label + "</h3>" +
      "<dl><dt>Tema</dt><dd>" + esc(nameOf("themes", theme)) + "</dd><dt>Diseño</dt><dd>" + esc(nameOf("layouts", layout)) + "</dd>" +
      "<dt>Publicaciones</dt><dd>" + (draft.platforms[key].feedDisabled || draft.platforms.all.feedDisabled ? "Apagadas" : "Encendidas") + "</dd></dl>" +
      (season ? badge("Temporada hasta el " + m.dayText(season.until), "accent") : "") + "</div></article>";
  }).join("");

  const tiles = [
    ["themes", removed("themes"), "temas retirados", "de " + catalog.themes.length],
    ["layouts", removed("layouts"), "diseños retirados", "de " + catalog.layouts.length],
    ["seasons", count((platform) => platform.seasons.length), "temporadas", "programadas"],
    ["buttons", overrides((entry) => entry.hidden), "botones ocultos", "de " + catalog.actions.length],
    ["buttons", overrides((entry) => entry.es || entry.en), "textos cambiados", "en botones"],
    ["announcements", count((platform) => platform.announcements.length), "avisos", state.view ? "en esta app" : "en las dos apps"],
    ["versions", state.layers.spans.length, state.layers.spans.length === 1 ? "rango de versiones" : "rangos de versiones", "con algo propio"]
  ].map(([section, value, label, detail]) =>
    '<button type="button" class="tile-stat"' + data({ do: "go", section }) + "><b>" + value + "</b><span>" + esc(label) +
    "</span><small>" + esc(detail) + "</small></button>").join("");

  return (state.broken.length
    ? note("<strong>Hay parámetros en Firebase que no se entienden:</strong> " + esc(state.broken.join(", ")) +
      ". La app los trata como vacíos, y aquí se ven igual.", "warn")
    : "") + (state.foreign.length
    ? note("<strong>En la consola de Firebase hay condiciones hechas a mano:</strong> " + esc(state.foreign.join(", ")) +
      ". Mandan más que este panel, que no las enseña ni las toca.", "warn")
    : "") +
    '<section class="card"><h2>Quien no ha elegido tema ve esto' + (state.view ? " en " + esc(m.spanText(state.view)) : "") + '</h2><p class="lead">Quien eligió el suyo no cambia, salvo que lo retires.</p>' +
    '<div class="nows">' + phones + "</div></section>" +
    '<div class="tiles">' + tiles + "</div>" +
    '<div class="columns"><section class="card"><h2>Por revisar</h2>' + problemList(problems) + "</section>" +
    '<section class="card"><h2>Últimas publicaciones</h2>' + historyList(5) + "</section></div>" +
    '<section class="card"><h2>Cómo llegan los cambios</h2><ul class="facts">' +
    "<li>Cada móvil consulta la configuración como mucho cada 12 horas, así que un cambio tarda en llegar a todos. Quien actualiza la app puede tardar eso mismo en recibir lo de su versión nueva.</li>" +
    "<li>Temas, diseños y temporadas funcionan desde la versión " + m.APPEARANCE_VERSION + " de Android y en iOS con Firebase. Las anteriores los ignoran." +
    (catalog.app.versionCode ? " La del código es ahora la " + esc(catalog.app.versionCode) + "." : "") + "</li>" +
    "<li>Ocultar un botón no cierra la función: una app modificada puede seguir usándola. Lo que deba estar cerrado se corta en el servidor.</li>" +
    "</ul></section>";
}

function problemList(problems) {
  if (!problems.length) return '<p class="ok">' + icon("check") + "Todo en orden.</p>";
  return '<ul class="problems">' + problems.map((problem) =>
    '<li class="' + problem.level + '">' + icon("alert") + "<div><p>" + esc(problem.text) + "</p>" + (problem.span ? "" : "<button type=\"button\" class=\"link\"" +
    data({ do: "go", section: problem.section, platform: problem.platform }) + ">Ir a " +
    esc(SECTIONS[problem.section].label) + " · " + m.PLATFORMS[problem.platform].label + "</button>") + "</div></li>").join("") + "</ul>";
}

// ---------------------------------------------------------------------------
// Temas y diseños
// ---------------------------------------------------------------------------

const LOOK_FILTERS = {
  themes: [["all", "Todos"], ["on", "Disponibles"], ["off", "Retirados"], ["free", "Gratis"], ["pro", "Pro"]],
  layouts: [["all", "Todos"], ["on", "Disponibles"], ["off", "Retirados"]]
};

function viewLooks(kind) {
  const { one, many } = m.KINDS[kind];
  const removed = m.removedFor(state.draft, state.platform, kind);
  const current = m.baseDefault(state.draft, state.platform, kind);
  const filter = state.filters[kind];
  const items = state.catalog[kind].filter((item) => {
    if (!matches(state.search[kind], item.es, item.en, item.id)) return false;
    if (filter === "on") return !removed.has(item.id);
    if (filter === "off") return removed.has(item.id);
    if (filter === "free" || filter === "pro") {
      return m.accessOf(state.draft, state.platform, item).value === filter;
    }
    return true;
  });
  const other = state.platform !== "all" ? [] : ["android", "ios"]
    .filter((key) => state.draft.platforms[key][kind].default)
    .map((key) => m.PLATFORMS[key].label + " tiene el suyo: " + nameOf(kind, state.draft.platforms[key][kind].default) + ".");
  const isBuiltIn = current === m.KINDS[kind].builtIn;

  const groups = kind === "themes"
    ? state.catalog.groups.map((group) => ({ ...group, items: items.filter((item) => item.group === group.id) }))
    : [{ id: "", es: "", items }];

  return '<section class="card default-card">' + shot(kind, current) + "<div><p class=\"kicker\">" + icon("star") +
    "Por defecto" + (state.platform === "all" ? "" : " en " + m.PLATFORMS[state.platform].label) + "</p><h2>" + esc(nameOf(kind, current)) + "</h2>" +
    "<p>Lo lleva todo el que no haya elegido " + (kind === "themes" ? "su propio tema o una foto de fondo" : "su propio tema o diseño") +
    ". A los demás no se les cambia.</p>" + (other.length ? "<p>" + esc(other.join(" ")) + "</p>" : "") +
    (state.draft.platforms[state.platform][kind].default
      ? button(state.platform === "all" ? "Volver al de la app" : "Usar el de Todas", "clear-default", { style: "ghost", iconName: "undo", kind })
      : badge(isBuiltIn ? "El que trae la app" : "Heredado de Todas")) +
    "</div></section>" +
    '<div class="toolbar">' + searchBox(kind, "Buscar un " + one) + segments(LOOK_FILTERS[kind], filter, "filter", { kind }) +
    segments([["light", "Claro"], ["dark", "Oscuro"]], state.shots, "shots") + "</div>" +
    (items.length ? "" : empty("Ningún " + one + " coincide", "Prueba con otra búsqueda u otro filtro.")) +
    groups.filter((group) => group.items.length).map((group) => {
      const ownRemoved = own()[kind].removed;
      const left = group.items.filter((item) => !removed.has(item.id) && !isAnyDefault(kind, item.id));
      const back = group.items.filter((item) => ownRemoved.includes(item.id));
      return '<section class="look-group"><header><h2>' + esc(group.es || "Todos los " + many) + " <small>" + group.items.length + "</small></h2>" +
        (back.length ? button("Restaurar todos", "group", { style: "ghost small", kind, group: group.id, value: "on" }) : "") +
        (left.length > 1 && kind === "themes" ? button("Retirar todos", "group", { style: "ghost small", kind, group: group.id, value: "off" }) : "") +
        '</header><div class="looks">' + group.items.map((item) => lookCard(kind, item, removed, current)).join("") + "</div></section>";
    }).join("");
}

const isAnyDefault = (kind, id) =>
  (state.platform === "all" ? m.PLATFORM_KEYS : [state.platform]).some((key) => m.baseDefault(state.draft, key, kind) === id);

function lookCard(kind, item, removed, current) {
  const isOff = removed.has(item.id);
  const inherited = isOff && !own()[kind].removed.includes(item.id);
  const isDefault = item.id === current;
  const access = kind === "themes" ? m.accessOf(state.draft, state.platform, item) : null;
  return '<article class="look' + (isOff ? " is-off" : "") + (isDefault ? " is-default" : "") + '">' +
    '<button type="button" class="look-shot"' + data({ do: "inspect", kind, id: item.id }) + ' aria-label="Ver ' + esc(item.es) + '">' + shot(kind, item.id) + "</button>" +
    '<div class="look-body"><h3>' + esc(item.es) + "</h3><div class=\"badges\">" +
    (isDefault ? badge("Por defecto", "accent") : "") +
    (isOff ? badge(inherited ? "Retirado en Todas" : "Retirado", "bad") : "") +
    (access ? badge(access.value === "free" ? "Gratis" : "Pro", access.changed ? "accent" : "") : "") + "</div>" +
    '<div class="look-actions">' +
    (isOff
      ? button("Restaurar", "restore", { style: "small", kind, id: item.id, disabled: inherited, title: inherited ? "Se restaura desde Todas" : "" })
      : button(isDefault ? "Es el actual" : "Usar por defecto", "default", { style: "small", kind, id: item.id, disabled: isDefault }) +
        button("", "remove", { style: "small square danger", iconName: "trash", kind, id: item.id, title: "Retirar " + item.es })) +
    "</div></div></article>";
}

function searchBox(kind, placeholder) {
  return '<label class="search">' + icon("search") + '<input type="search" placeholder="' + esc(placeholder) + '" value="' +
    esc(state.search[kind]) + '"' + data({ edit: "search", kind, key: "search-" + kind }) + "></label>";
}

function inspect(kind, id) {
  const item = state.catalog[kind].find((other) => other.id === id);
  const removed = m.removedFor(state.draft, state.platform, kind);
  const isOff = removed.has(id);
  const inherited = isOff && !own()[kind].removed.includes(id);
  const isDefault = m.baseDefault(state.draft, state.platform, kind) === id;
  const access = kind === "themes" ? m.accessOf(state.draft, state.platform, item) : null;
  const where = state.platform === "all" ? "Android e iOS" : m.PLATFORMS[state.platform].label;
  const rows = [
    ["Identificador", "<code>" + esc(id) + "</code>"],
    ["En inglés", esc(item.en)],
    ...(kind === "themes" ? [
      ["Grupo", esc(state.catalog.groups.find((group) => group.id === item.group)?.es ?? item.group)],
      ["Luz", item.followsSystem ? "La del teléfono" : item.dark ? "Oscuro de serie" : "Claro de serie"]
    ] : []),
    ["Estado en " + where, isOff ? "Retirado" + (inherited ? " en Todas" : "") : isDefault ? "Por defecto" : "Disponible"]
  ];
  openDialog(item.es,
    '<div class="pair"><figure>' + shot(kind, id, "light") + "<figcaption>Claro</figcaption></figure><figure>" + shot(kind, id, "dark") +
    '<figcaption>Oscuro</figcaption></figure><div><dl class="details">' +
    rows.map(([name, value]) => "<dt>" + esc(name) + "</dt><dd>" + value + "</dd>").join("") + "</dl>" +
    (access ? field("Quién puede elegirlo", select([
      ["", state.platform === "all" ? "Como en la app (" + (item.free ? "gratis" : "Pro") + ")" : "Como en Todas"],
      ["free", "Gratis para todos"], ["pro", "Solo Mesgot Pro"]
    ], access.own, { edit: "access", id, key: "access" }), isDefault ? "Por defecto siempre es gratis." : "Quien ya lo tenga puesto lo conserva.") : "") +
    "</div></div>",
    (isOff
      ? button("Restaurar", "restore", { style: "primary", kind, id, disabled: inherited })
      : button("Retirar", "remove", { style: "danger", iconName: "trash", kind, id, disabled: isDefault }) +
        button("Poner por defecto", "default", { style: "primary", iconName: "star", kind, id, disabled: isDefault })));
}

// ---------------------------------------------------------------------------
// Temporadas
// ---------------------------------------------------------------------------

const SEASON_PRESETS = [
  ["Navidad", { from: "12-01", until: "01-06", theme: "christmas_eve", layout: "" }],
  ["Primavera", { from: "03-20", until: "05-31", theme: "spring_meadow", layout: "" }],
  ["Otoño", { from: "09-22", until: "11-30", theme: "autumn_leaves", layout: "" }]
];

function viewSeasons() {
  const seasons = own().seasons;
  const day = m.today();
  const inherited = state.platform === "all" ? 0 : state.draft.platforms.all.seasons.length;
  return note("Mientras dura, se lo ponen quienes no han elegido tema ni diseño. Al acabar vuelven al por defecto. Si dos coinciden, manda la de arriba.") +
    (inherited ? note(plural(inherited, "temporada de Todas también se aplica aquí", "temporadas de Todas también se aplican aquí") + ", después de estas.") : "") +
    '<div class="toolbar"><span class="grow">Añadir:</span>' + SEASON_PRESETS.map(([name], index) =>
      button(name, "add-season", { style: "small", index })).join("") +
    button("Otra", "add-season", { style: "small primary", iconName: "plus", index: -1 }) + "</div>" +
    (seasons.length ? "" : empty("Sin temporadas", "Programa un tema para unas fechas y se pondrá solo.")) +
    '<div class="stack">' + seasons.map((season, index) => {
      const problems = m.seasonProblems(season);
      const live = !problems.length && m.seasonIncludes(season, day);
      const yearly = season.from.length === 5;
      return '<article class="card season">' + (season.theme ? shot("themes", season.theme) : season.layout ? shot("layouts", season.layout) : '<div class="shot-empty"></div>') +
        '<div class="season-body"><header><h2 data-live="dates">' + esc(seasonDates(season)) + "</h2>" +
        (live ? badge("Activa hoy", "accent") : "") + badge(yearly ? "Cada año" : "Una vez") +
        '<span class="grow"></span>' + orderButtons("season", index, seasons.length) +
        button("", "remove-season", { style: "ghost square small danger", iconName: "trash", index, title: "Quitar la temporada" }) + "</header>" +
        '<div class="form">' +
        field("Se repite", select([["yearly", "Cada año"], ["once", "Solo esta vez"]], yearly ? "yearly" : "once", { edit: "season-repeat", index, key: "repeat-" + index })) +
        dateField("Empieza", "from", season.from, index) + dateField("Acaba (incluido)", "until", season.until, index) +
        field("Tema", select([["", "No cambiarlo"], ...state.catalog.themes.map((item) => [item.id, item.es])], season.theme, { edit: "season", name: "theme", index, key: "st-" + index })) +
        field("Diseño", select([["", "No cambiarlo"], ...state.catalog.layouts.map((item) => [item.id, item.es])], season.layout, { edit: "season", name: "layout", index, key: "sl-" + index })) +
        '</div><div data-live="problems">' + inlineProblems(problems) + "</div></div></article>";
    }).join("") + "</div>";
}

const seasonDates = (season) => m.dayText(season.from) + " – " + m.dayText(season.until);

function dateField(label, name, value, index) {
  if (value.length !== 5) {
    return field(label, '<input type="date" value="' + esc(value) + '"' + data({ edit: "season", name, index, key: name + index }) + ">");
  }
  const [month, day] = value.split("-");
  const two = (number) => String(number).padStart(2, "0");
  return '<div class="field"><span>' + esc(label) + '</span><div class="row">' +
    select(Array.from({ length: 31 }, (_, n) => [two(n + 1), String(n + 1)]), day, { edit: "season-day", name, index, key: name + "d" + index }, label + ": día") +
    select(m.MONTHS.map((text, n) => [two(n + 1), text]), month, { edit: "season-month", name, index, key: name + "m" + index }, label + ": mes") + "</div></div>";
}

function orderButtons(what, index, length) {
  return length < 2 ? "" :
    button("", "move", { style: "ghost square small", iconName: "up", what, index, by: -1, disabled: index === 0, title: "Subir" }) +
    button("", "move", { style: "ghost square small", iconName: "down", what, index, by: 1, disabled: index === length - 1, title: "Bajar" });
}

const inlineProblems = (problems) => problems.length
  ? '<ul class="inline-problems">' + problems.map((text) => "<li>" + esc(text) + "</li>").join("") + "</ul>" : "";

// ---------------------------------------------------------------------------
// Botones y textos
// ---------------------------------------------------------------------------

function viewButtons() {
  const all = state.draft.platforms.all.overrides;
  const known = new Set(state.catalog.actions.map((action) => action.id));
  const obsolete = Object.keys(own().overrides).filter((id) => !known.has(id));
  const filter = state.filters.buttons;
  const isHiddenAbove = (id) => state.platform !== "all" && all[id]?.hidden === true;

  const shown = state.catalog.actions.filter((action) => {
    const entry = m.overrideOf(state.draft, state.platform, action.id);
    if (!matches(state.search.buttons, action.label, action.id, action.group, entry.es, entry.en)) return false;
    if (filter === "hidden") return entry.hidden || isHiddenAbove(action.id);
    if (filter === "text") return !!(entry.es || entry.en);
    if (filter === "visible") return !entry.hidden && !isHiddenAbove(action.id);
    return true;
  });
  const groups = [...new Set(shown.map((action) => action.group))];

  return (obsolete.length
    ? note("<strong>La app ya no tiene estos botones:</strong> " + obsolete.map((id) => "<code>" + esc(id) + "</code>").join(" ") +
      " No hacen nada. " + button("Quitarlos", "clean", { style: "small" }), "warn") : "") +
    '<div class="toolbar">' + searchBox("buttons", "Buscar un botón") +
    segments([["all", "Todos"], ["visible", "Visibles"], ["hidden", "Ocultos"], ["text", "Con texto"]], filter, "filter", { kind: "buttons" }) + "</div>" +
    (shown.length ? "" : empty("Ningún botón coincide", "Prueba con otra búsqueda u otro filtro.")) +
    groups.map((group) => {
      const actions = shown.filter((action) => action.group === group);
      const hidden = actions.filter((action) => m.overrideOf(state.draft, state.platform, action.id).hidden).length;
      return '<section class="card group"><header><h2>' + esc(group) + " <small>" +
        (hidden ? hidden + " de " + actions.length + " ocultos" : actions.length) + "</small></h2>" +
        (hidden ? button("Mostrar todos", "group-buttons", { style: "ghost small", group, value: "show" }) : "") +
        (hidden < actions.length ? button("Ocultar todos", "group-buttons", { style: "ghost small", group, value: "hide" }) : "") + "</header>" +
        actions.map((action) => {
          const entry = m.overrideOf(state.draft, state.platform, action.id);
          const above = isHiddenAbove(action.id);
          const inherited = state.platform === "all" ? {} : all[action.id] ?? {};
          return '<div class="option' + (entry.hidden || above ? " is-off" : "") + '"><div class="option-name"><strong>' + esc(action.label) + "</strong><code>" + esc(action.id) + "</code>" +
            (above ? badge("Oculto en Todas", "bad") : "") + "</div>" +
            '<div class="option-texts">' + ["es", "en"].map((lang) =>
              '<label><span>' + lang.toUpperCase() + '</span><input type="text" value="' + esc(entry[lang]) + '" placeholder="' +
              esc(inherited[lang] || "El de la app") + '"' + data({ edit: "label", id: action.id, lang, key: action.id + lang }) + "></label>").join("") + "</div>" +
            toggle(!entry.hidden && !above, { edit: "visible", id: action.id, key: "v" + action.id }, { disabled: above, label: action.label + " visible" }) + "</div>";
        }).join("") + "</section>";
    }).join("");
}

// ---------------------------------------------------------------------------
// Avisos
// ---------------------------------------------------------------------------

const ANNOUNCEMENT_PRESETS = {
  blank: ["En blanco", {}],
  update: ["Pedir que actualicen", {
    base: "actualiza", format: "modal", theme: "warning", actionKind: "store",
    title_es: "Hay una versión nueva", title_en: "A new version is available",
    body_es: "Actualiza Mesgot para seguir teniendo las últimas mejoras y correcciones.",
    body_en: "Update Mesgot to keep getting the latest improvements and fixes."
  }],
  news: ["Contar una novedad", {
    base: "novedad", format: "banner", theme: "netsus", actionKind: "dismiss",
    title_es: "Novedad en Mesgot", title_en: "New in Mesgot"
  }],
  maintenance: ["Mantenimiento", {
    base: "mantenimiento", format: "banner", theme: "info",
    title_es: "Mantenimiento esta noche", title_en: "Maintenance tonight",
    body_es: "Durante unos minutos los mensajes pueden tardar en llegar.",
    body_en: "Messages may take a few minutes to arrive."
  }],
  problem: ["Hay un problema", {
    base: "problema", format: "banner", theme: "danger",
    title_es: "Estamos arreglando un problema", title_en: "We are fixing a problem",
    body_es: "Algunas funciones pueden fallar. No hace falta que hagas nada.",
    body_en: "Some features may not work. You don't need to do anything."
  }]
};

function viewAnnouncements() {
  if (state.platform === "all") {
    return empty("Elige Android o iOS", "Cada aviso va por número de versión, y los de las dos tiendas no se parecen. Se escriben por separado y puedes copiar uno al otro.",
      '<div class="row center">' + platformKeys().filter((key) => key !== "all").map((key) =>
        button("Avisos de " + m.PLATFORMS[key].label, "platform", { style: "primary", value: key })).join("") + "</div>");
  }
  const list = own().announcements;
  return '<div class="toolbar"><span class="grow">Nuevo:</span>' + Object.entries(ANNOUNCEMENT_PRESETS).map(([id, [name]]) =>
    button(name, "add-announcement", { style: "small", preset: id, disabled: list.length >= m.MAX_ANNOUNCEMENTS })).join("") + "</div>" +
    (list.length ? '<p class="hint">Salen por este orden. Cada persona ve cada aviso hasta que lo cierra.</p>' : empty("Sin avisos", "Crea uno para decir algo a quienes usen la app.")) +
    '<div class="stack">' + list.map((entry, index) => announcementCard(entry, index, list)).join("") + "</div>";
}

function announcementCard(entry, index, list) {
  const open = state.openAnnouncement === index;
  const problems = m.announcementProblems(entry, list);
  const other = state.platform === "android" ? "ios" : "android";
  return '<article class="card announcement' + (open ? " is-open" : "") + '"' + data({ index }) + "><header>" +
    '<button type="button" class="announcement-title" aria-expanded="' + open + '"' + data({ do: "open-announcement", index }) + ">" +
    '<i class="tone" style="background:' + esc((preview.themes[entry.theme] ?? preview.themes.info).accent) + '"></i><span><strong data-live="title">' +
    esc(entry.title_es || entry.title_en || entry.body_es || entry.id || "Sin texto") + "</strong><small>" +
    (entry.format === "modal" ? "Ventana" : "Cartel") + ' · <span data-live="audience">' + esc(audience(entry)) + "</span></small></span></button>" +
    '<span data-live="badge">' + (problems.length ? badge("Por corregir", "bad") : "") + "</span>" + orderButtons("announcement", index, list.length) +
    button("", "copy-announcement", { style: "ghost square small", iconName: "copy", index, title: "Duplicar" }) +
    button("", "remove-announcement", { style: "ghost square small danger", iconName: "trash", index, title: "Quitar el aviso" }) + "</header>" +
    (open ? announcementEditor(entry, index, problems, other) : "") + "</article>";
}

function announcementEditor(entry, index, problems, other) {
  const text = (name, attrs = "") => '<input type="text" value="' + esc(entry[name]) + '" ' + attrs + data({ edit: "announcement", name, index, key: name + index }) + ">";
  const area = (name) => '<textarea rows="3"' + data({ edit: "announcement", name, index, key: name + index }) + ">" + esc(entry[name]) + "</textarea>";
  const choose = (name, options) => select(options, entry[name], { edit: "announcement-choice", name, index, key: name + index });
  const store = state.platform === "ios" ? "Abrir la App Store" : "Abrir Play Store";
  return '<div class="editor"><div class="form">' +
    field("Formato", choose("format", [["banner", "Cartel: no bloquea"], ["modal", "Ventana centrada"]])) +
    field("Color", choose("theme", Object.entries(preview.themes).map(([id, theme]) => [id, theme.label]))) +
    field("Título en español", text("title_es")) + field("Título en inglés", text("title_en")) +
    field("Texto en español", area("body_es")) + field("Texto en inglés", area("body_en")) +
    field("Desde la versión", text("min", 'inputmode="numeric" placeholder="Cualquiera"')) +
    field("Hasta la versión", text("max", 'inputmode="numeric" placeholder="Cualquiera"'), m.PLATFORMS[state.platform].versionLabel) +
    field("Botón", choose("actionKind", [["", "Sin botón"], ["dismiss", "Solo cerrar"], ["store", store], ["url", "Abrir un enlace"]])) +
    (entry.actionKind === "url" ? field("Enlace", text("actionUrl", 'placeholder="https://mesgot.com/..."')) : "<div></div>") +
    (entry.actionKind ? field("Texto del botón en español", text("actionLabel_es", 'placeholder="El de la app"')) +
      field("Texto del botón en inglés", text("actionLabel_en", 'placeholder="El de la app"')) : "") +
    field("Id", text("id", 'spellcheck="false"'), "Si lo cambias, vuelve a salirle a quien ya lo cerró.") +
    '<label class="field check"><span>Se puede cerrar</span>' + toggle(entry.dismissible, { edit: "announcement-choice", name: "dismissible", index, key: "dismissible" + index }) + "</label>" +
    '<div class="wide" data-live="problems">' + inlineProblems(problems) + "</div>" +
    (state.view ? "" : '<div class="wide">' + button("Copiar a " + m.PLATFORMS[other].label, "send-announcement", { style: "small", iconName: "copy", index, title: "Sin el rango de versiones" }) + "</div>") + "</div>" +
    '<aside><div class="row">' + segments([["es", "ES"], ["en", "EN"]], state.preview.language, "preview-language") +
    segments([["dark", "Oscuro"], ["light", "Claro"]], state.preview.dark ? "dark" : "light", "preview-mode") + "</div>" +
    '<div data-live="phone">' + phone(entry) + "</div></aside></div>";
}

const phone = (entry) => preview.render(m.buildAnnouncement(entry), state.preview);

/** A quién le llega, en palabras. */
function audience(entry) {
  const [min, max] = [entry.min.trim(), entry.max.trim()];
  const scope = min && max ? "versiones " + min + " a " + max : max ? "versión " + max + " y anteriores"
    : min ? "versión " + min + " y posteriores" : "todas las versiones";
  const current = knownVersion(state.platform);
  if (!current || (!min && !max)) return scope;
  const reaches = (!min || current >= Number(min)) && (!max || current <= Number(max));
  return scope + (reaches ? ", incluida la actual (" : ", no la actual (") + current + ")";
}

/** Mientras se escribe, solo lo que depende del texto: repintar el formulario movería el cursor. */
function refreshAnnouncement(card, entry) {
  const problems = m.announcementProblems(entry, own().announcements);
  const live = (name, html) => { const el = card.querySelector('[data-live="' + name + '"]'); if (el) el.innerHTML = html; };
  live("title", esc(entry.title_es || entry.title_en || entry.body_es || entry.id || "Sin texto"));
  live("audience", esc(audience(entry)));
  live("badge", problems.length ? badge("Por corregir", "bad") : "");
  live("problems", inlineProblems(problems));
  live("phone", phone(entry));
}

// ---------------------------------------------------------------------------
// General, historial y copia
// ---------------------------------------------------------------------------

function viewGeneral() {
  const above = state.platform !== "all" && state.draft.platforms.all.feedDisabled;
  return '<section class="card"><h2>Funciones</h2><div class="option"><div class="option-name"><strong>Publicaciones</strong>' +
    "<p>La pestaña con las publicaciones de los contactos. Al apagarla desaparece de la barra de abajo.</p>" +
    (above ? badge("Apagadas en Todas", "bad") : "") + "</div>" +
    toggle(!own().feedDisabled && !above, { edit: "feed", key: "feed" }, { disabled: above, label: "Publicaciones encendidas" }) + "</div></section>" +
    (state.view?.os === "android" ? "" : '<section class="card"><h2>App Store</h2>' + field("Ficha de Mesgot en la App Store",
      '<input type="url" placeholder="https://apps.apple.com/app/id0000000000" value="' + esc(state.draft.iosStoreUrl) + '"' +
      data({ edit: "store-url", key: "store-url" }) + ">",
      "La abre el botón «Actualizar» de los avisos en iOS. Vacío, busca Mesgot en la tienda.") + "</section>");
}

function viewVersions() {
  const { layers, catalog } = state;
  return note("Al publicar eliges si un cambio es para todas las versiones o solo para unas. Aquí está lo que solo ven unas. Las demás, y las que salgan nuevas fuera de estos rangos, ven lo general.") +
    (layers.spans.length ? "" : empty("Todas las versiones ven lo mismo", "Cuando publiques algo solo para unas versiones, saldrá aquí.")) +
    '<div class="stack">' + layers.spans.map((span, index) => {
      const known = knownVersion(span.os);
      const changes = m.describeChanges(span.config, layers.base, catalog)
        .filter((change) => m.isReadBy(span.os, change.platform))
        .map((change) => ({ ...change, detail: change.detail.replace("Antes:", "En las demás:") }));
      return '<section class="card version"><header><h2>' + esc(m.spanText(span)) + "</h2>" +
        (known && m.covers(span, known) ? badge("Incluye la " + known, "accent") : known && span.from > known ? badge("Más nuevas que la " + known) : "") +
        '<span class="grow"></span>' + button("Ver y editar", "open-span", { style: "small", index }) +
        button("Quitar lo propio", "drop-span", { style: "small danger", iconName: "trash", index }) + "</header>" +
        changeList(changes) + "</section>";
    }).join("") + "</div>";
}

function historyList(limit) {
  const { history } = state;
  if (history === null || history === "loading") {
    if (history === null) setTimeout(loadHistory);
    return '<p class="hint">Leyendo el historial…</p>';
  }
  if (history.error) return note("No se pudo leer el historial: " + esc(history.error), "warn");
  if (!history.length) return '<p class="hint">Todavía no se ha publicado nada.</p>';
  return '<ol class="history">' + history.slice(0, limit ?? history.length).map((version, index) => {
    const origin = version.updateOrigin === "CONSOLE" ? "Consola de Firebase" : "Panel";
    const isCurrent = version.versionNumber === state.version?.versionNumber || (index === 0 && !state.version);
    return "<li><div><strong>" + esc(version.description || "Sin nota") + "</strong><small>Versión " + esc(version.versionNumber) + " · " +
      '<time title="' + esc(new Date(version.updateTime).toLocaleString("es")) + '">' + esc(when(version.updateTime)) + "</time> · " + origin + "</small></div>" +
      (isCurrent ? badge("Publicada ahora", "accent") : limit ? "" : button("Comparar y recuperar", "open-version", { style: "small", version: version.versionNumber })) + "</li>";
  }).join("") + "</ol>" + (limit ? button("Ver todo", "go", { style: "ghost small", section: "history" }) : "");
}

function viewHistory() {
  return note("Al comparar una versión ves qué cambiaría. Puedes recuperarla tal cual, con las versiones que tenía cada cosa, o cargarla como borrador.") + '<section class="card">' + historyList() + "</section>";
}

function viewBackup() {
  const layers = m.withConfig(state.layers, state.view, state.draft);
  const values = m.buildValues(layers.base);
  const { values: changed, spans } = m.publishBody(layers, state.layers);
  const pretty = (value) => {
    // Lo que no es JSON se enseña tal cual.
    try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
  };
  return '<section class="card"><h2>Copia en un archivo</h2><p class="lead">Guarda todo lo que hay en el panel, publicado o no. Al recuperarla ves qué cambia antes de publicar.</p><div class="row">' +
    button("Descargar copia", "export", { style: "primary" }) + button("Recuperar de un archivo", "import") + "</div></section>" +
    '<section class="card"><h2>Lo que se publica</h2><p class="lead">Un parámetro por fila, tal como llega a Firebase.</p>' +
    Object.entries(values).map(([name, value]) => {
      const only = spans.filter((span) => name in span.values);
      const isEmpty = ["{}", "[]", "", "false"].includes(value);
      return "<details class=\"raw\"><summary><code>" + esc(name) + "</code>" + (name in changed ? badge("Cambiado", "accent") : "") +
        (only.length ? badge(plural(only.length, "rango propio", "rangos propios")) : "") +
        "<small>" + (isEmpty ? "vacío" : new Blob([value]).size + " bytes") + "</small></summary><pre>" + esc(pretty(value) || "(vacío)") + "</pre>" +
        only.map((span) => "<h4>" + esc(m.spanText(span)) + "</h4><pre>" + esc(pretty(span.values[name]) || "(vacío)") + "</pre>").join("") +
        button("Copiar", "copy-raw", { style: "small", iconName: "copy", name }) + "</details>";
    }).join("") + "</section>";
}

const VIEWS = {
  home: viewHome,
  themes: () => viewLooks("themes"),
  layouts: () => viewLooks("layouts"),
  seasons: viewSeasons,
  buttons: viewButtons,
  announcements: viewAnnouncements,
  general: viewGeneral,
  versions: viewVersions,
  history: viewHistory,
  backup: viewBackup
};

// ---------------------------------------------------------------------------
// Ventanas
// ---------------------------------------------------------------------------

function openDialog(title, body, actions, { wide = false } = {}) {
  const dialog = $("dialog");
  dialog.className = wide ? "wide" : "";
  dialog.innerHTML = '<div class="dialog"><header><h2>' + esc(title) + "</h2>" +
    button("", "close", { style: "ghost square", iconName: "close", title: "Cerrar" }) + "</header>" +
    '<div class="dialog-body">' + body + "</div>" + (actions ? "<footer>" + actions + "</footer>" : "") + "</div>";
  if (!dialog.open) dialog.showModal();
}

const closeDialog = () => $("dialog").open && $("dialog").close();

function changeList(changes, { undo = false } = {}) {
  const sections = [...new Set(changes.map((change) => change.section))];
  return sections.map((section) => '<section class="changes"><h3>' + icon(SECTIONS[section].icon) + esc(SECTIONS[section].label) + "</h3><ul>" +
    changes.map((change, index) => change.section !== section ? "" :
      "<li><div><p>" + esc(change.text) + "</p>" + (change.detail ? "<small>" + esc(change.detail) + "</small>" : "") + "</div>" +
      badge(m.PLATFORMS[change.platform].label) +
      (undo ? button("", "undo", { style: "ghost square small", iconName: "undo", index, title: "Deshacer este cambio" }) : "") + "</li>").join("") + "</ul></section>").join("");
}

/** Las apps a las que les llega alguno de estos cambios. */
const reached = (changes) => ["android", "ios"].filter((os) => changes.some((change) => m.isReadBy(os, change.platform)));

/** Nada elegido: para qué versiones es se pregunta siempre. */
function newReview() {
  const range = (os) => ({ mode: state.view && state.view.os !== os ? "none" : "range", from: "", until: "" });
  return { pick: "", note: "", android: range("android"), ios: range("ios") };
}

/** @return { scope }, como lo pide `publishTo`, o { problem }. */
function chosenScope(oses) {
  const { review, view } = state;
  if (review.pick === "all") return { scope: "all" };
  if (review.pick === "view" && view) return { scope: { [view.os]: view } };
  if (review.pick !== "range") return { problem: "Elige para qué versiones es." };
  const scope = {};
  for (const os of oses) {
    const { mode, from, until } = review[os];
    if (mode === "none") continue;
    const { range, problem } = mode === "all" ? { range: { from: 0, until: null } } : m.readRange(from, until);
    if (problem) return { problem: (oses.length > 1 ? m.PLATFORMS[os].label + ": " : "") + problem };
    scope[os] = range;
  }
  return Object.keys(scope).length ? { scope } : { problem: "Así no lo vería nadie. Elige al menos una app." };
}

/** Qué pasaría al publicar con lo elegido. */
function reviewOutcome(changes) {
  const { scope, problem } = chosenScope(reached(changes));
  if (problem) return { problem, problems: problemsNow() };
  const next = m.publishTo(state.layers, state.published, state.draft, scope);
  if (!m.describeLayerChanges(next, state.layers, state.catalog).length) {
    return { problem: "Esas versiones ya están así.", problems: [] };
  }
  return { scope, next, problems: m.findLayerProblems(next, state.catalog) };
}

const isBlocked = ({ next, problems }) => !next || problems.some((problem) => problem.level === "error");

function scopePicker(oses) {
  const { review, view } = state;
  const choice = (value, title, text) => '<label class="choice"><input type="radio" name="scope" value="' + value + '"' +
    data({ edit: "scope-pick", key: "pick-" + value }) + (review.pick === value ? " checked" : "") + "><span><strong>" +
    esc(title) + "</strong><small>" + esc(text) + "</small></span></label>";
  return '<fieldset class="scope"><legend>¿Para qué versiones es?</legend>' +
    (view ? choice("view", "Las que estás viendo", m.spanText(view) + ".") : "") +
    choice("all", "Todas las versiones", "Las de ahora y las que vayan saliendo.") +
    choice("range", "Solo unas versiones", "Dices desde cuál y hasta cuál, aunque todavía no existan.") +
    (review.pick === "range" ? oses.map((os) => rangePicker(os, oses.length > 1)).join("") : "") + "</fieldset>";
}

function rangePicker(os, isShared) {
  const review = state.review[os];
  const known = knownVersion(os);
  const input = (name, label, placeholder) => field(label, '<input type="text" inputmode="numeric" autocomplete="off" value="' +
    esc(review[name]) + '" placeholder="' + placeholder + '"' + data({ edit: "scope-range", os, name, key: "scope-" + os + name }) + ">");
  const presets = known ? [
    ["Solo la " + known, known, known], ["Desde la " + known, known, ""],
    ["Desde la " + (known + 1), known + 1, ""], ["Hasta la " + (known - 1), "", known - 1]
  ] : [];
  return '<div class="range">' + (isShared
    ? '<div class="row"><strong>' + m.PLATFORMS[os].label + "</strong>" +
      segments([["range", "Unas versiones"], ["all", "Todas"], ["none", "Ninguna"]], review.mode, "scope-mode", { os }) + "</div>"
    : "") + (review.mode !== "range" ? "" :
    '<div class="form">' + input("from", "Desde la versión", "Cualquiera") + input("until", "Hasta la versión (incluida)", "Sin límite") + "</div>" +
    (known ? '<div class="row">' + presets.map(([label, from, until]) => button(label, "scope-preset", { style: "small", os, from, until })).join("") + "</div>" : "") +
    '<p class="hint">Es el ' + esc(m.PLATFORMS[os].versionLabel) + ". " + (known
      ? "Este panel conoce hasta la " + known + ", pero puedes poner una más alta."
      : "Este panel no sabe cuál es el último: míralo en TestFlight.") + "</p>") + "</div>";
}

/** Lo que conviene saber de lo elegido, debajo de las opciones. */
function outcomeNotes(changes, { scope, problem, problems }) {
  if (problem) return problems.length ? problemList(problems) : "";
  const isLook = changes.some((change) => ["themes", "layouts", "seasons"].includes(change.section));
  const android = scope === "all" ? { from: 0, until: null } : scope.android;
  const known = knownVersion("android");
  const touched = state.layers.spans.filter((span) => reached(changes).includes(span.os));
  const notes = [
    scope === "all" && touched.length
      ? "También cambia en " + touched.map(m.spanText).join(", ") + ", que " + (touched.length === 1 ? "tiene" : "tienen") + " cosas propias." : "",
    known && android?.from > known
      ? "La " + android.from + " es más alta que la última que conoce este panel, la " + known + ". Se publica igual y la verá quien tenga esa versión." : "",
    isLook && android && android.from < m.APPEARANCE_VERSION
      ? "En Android, los temas, diseños y temporadas solo hacen efecto desde la versión " + m.APPEARANCE_VERSION + "." : "",
    scope !== "all" && changes.some((change) => change.section === "announcements")
      ? "Cada aviso lleva además su propio rango de versiones: se ve donde coinciden los dos." : ""
  ].filter(Boolean);
  return note("<p>Lo verán: <strong>" + esc(m.scopeText(scope)) + "</strong>.</p>" + notes.map((text) => "<p>" + esc(text) + "</p>").join("")) +
    (problems.length ? problemList(problems) : "");
}

function reviewFooter(outcome) {
  return '<span class="grow hint">' + (outcome.next
    ? isBlocked(outcome) ? "Corrige lo de arriba para poder publicar." : "Llega a los móviles en un máximo de 12 horas."
    : esc(outcome.problem)) + "</span>" +
    button("Seguir editando", "close", { style: "ghost" }) +
    button(state.publishing ? "Publicando…" : "Publicar", "publish", { style: "primary", disabled: isBlocked(outcome) || state.publishing });
}

const noteField = (value, edit) => field("Nota para el historial (opcional)",
  '<input type="text" maxlength="200" placeholder="Por ejemplo: tema de Navidad" value="' + esc(value) + '"' + data({ edit, key: edit }) + ">");

function openReview() {
  const changes = changesNow();
  if (!changes.length) return closeDialog();
  const outcome = reviewOutcome(changes);
  keepingFocus(() => openDialog("Revisar y publicar",
    scopePicker(reached(changes)) + '<div class="outcome" data-live="outcome">' + outcomeNotes(changes, outcome) + "</div>" +
    changeList(changes, { undo: true }) + noteField(state.review.note, "review-note"),
    reviewFooter(outcome), { wide: true }));
}

/** Mientras se escribe el rango, solo lo que depende de él. */
function refreshReview() {
  const changes = changesNow();
  const outcome = reviewOutcome(changes);
  $("dialog").querySelector('[data-live="outcome"]').innerHTML = outcomeNotes(changes, outcome);
  $("dialog").querySelector("footer").innerHTML = reviewFooter(outcome);
}

async function publish() {
  if (state.publishing) return;
  const outcome = reviewOutcome(changesNow());
  if (isBlocked(outcome)) return;
  const { scope, next } = outcome;
  const where = m.scopeText(scope);
  const text = state.review.note.trim();
  // Lo recién publicado tiene que quedar a la vista: en las versiones generales no se vería.
  const { view } = state;
  const os = [view?.os, state.platform, "android", "ios"].find((key) => scope[key]);
  const isHere = scope === "all" || (view && scope[view.os] && m.covers(scope[view.os], view.from));
  state.publishing = true;
  openReview();
  try {
    await send(next, scope === "all" ? text : where + (text ? ": " + text : ""), isHere ? view : { os, from: scope[os].from });
    closeDialog();
    toast(isHere || !state.view ? "Publicado. Llega a los móviles en un máximo de 12 horas."
      : "Publicado en " + where + ". Ahora estás viendo " + m.spanText(state.view) + ".", "ok");
  } catch (error) {
    await explainFailure(error);
  }
  state.publishing = false;
  render();
  if ($("dialog").open) openReview();
}

async function explainFailure(error) {
  if (error.status !== 409) return toast("No se pudo publicar: " + error.message, "error");
  try {
    await reloadKeepingDraft();
    toast("Alguien publicó mientras tanto. Ya está aquí lo suyo junto a lo tuyo: revísalo y vuelve a publicar.", "error");
  } catch (again) {
    toast("No se pudo volver a leer: " + again.message, "error");
  }
}

/**
 * Publicar algo entero, con las versiones que ya trae cada cosa: una versión anterior, una copia o
 * quitar un rango.
 *
 * @param snapshot { layers, note, lead, action, editable }. Con `editable` también se puede cargar
 *   como borrador, y entonces al publicarlo se elige para qué versiones es.
 */
function openSnapshot(title, snapshot) {
  state.snapshot = { title, ...snapshot };
  const { layers } = snapshot;
  const groups = m.describeLayerChanges(layers, state.layers, state.catalog);
  if (!groups.length) return openDialog(title, empty("Es igual que lo publicado", "No hay nada que recuperar."), "");
  const problems = m.findLayerProblems(layers, state.catalog);
  const isBad = problems.some((problem) => problem.level === "error");
  const canEdit = snapshot.editable &&
    m.describeChanges(m.configAt(layers, state.view), state.published, state.catalog).length > 0;
  keepingFocus(() => openDialog(title, (hasPending() ? note("Tienes cambios sin publicar y se perderán.", "warn") : "") +
    (problems.length ? problemList(problems) : "") + "<p>" + esc(snapshot.lead) + "</p>" +
    groups.map(({ span, changes }) => (span || groups.length > 1
      ? '<h3 class="versions-title">' + esc(span ? "Solo " + m.spanText(span) : "Versiones generales") + "</h3>" : "") + changeList(changes)).join("") +
    noteField(snapshot.note, "snapshot-note"),
    '<span class="grow hint">' + (canEdit ? "Como borrador puedes cambiarlo y elegir para qué versiones es." : "") + "</span>" +
    button("Cerrar", "close", { style: "ghost" }) + (canEdit ? button("Cargar como borrador", "recover") : "") +
    button(state.publishing ? "Publicando…" : snapshot.action, "publish-snapshot", { style: "primary", disabled: isBad || state.publishing }), { wide: true }));
}

async function publishSnapshot() {
  if (state.publishing) return;
  const { title, ...snapshot } = state.snapshot;
  state.publishing = true;
  openSnapshot(title, snapshot);
  try {
    await send(snapshot.layers, snapshot.note.trim());
    closeDialog();
    toast("Publicado. Llega a los móviles en un máximo de 12 horas.", "ok");
  } catch (error) {
    await explainFailure(error);
  }
  state.publishing = false;
  render();
  if ($("dialog").open) openSnapshot(title, snapshot);
}

async function openVersion(number) {
  const title = "Versión " + number;
  openDialog(title, '<p class="hint">Leyendo…</p>', "", { wide: true });
  try {
    const { layers } = m.readTemplate(await call("GET", { query: "?version=" + encodeURIComponent(number) }));
    openSnapshot(title, {
      layers,
      note: "Recuperada la versión " + number,
      lead: "Si la recuperas, respecto a lo publicado ahora:",
      action: "Recuperar tal cual",
      editable: true
    });
  } catch (error) {
    openDialog(title, note("No se pudo leer: " + esc(error.message), "warn"), "");
  }
}

/** Pasa a ver otras versiones. Lo que está a medias es de las de antes: primero hay que acabarlo. */
function showVersions(span) {
  if (hasPending()) {
    toast("Publica o descarta tus cambios antes de ver otras versiones.", "error");
    return false;
  }
  setPublished(state.layers, span);
  state.draft = m.clone(state.published);
  state.openAnnouncement = -1;
  return true;
}

function findResults(query) {
  if (!query.trim()) return [];
  const looks = (kind) => state.catalog[kind].filter((item) => matches(query, item.es, item.en, item.id))
    .map((item) => ({ label: item.es, where: SECTIONS[kind].label, icon: SECTIONS[kind].icon, section: kind, search: item.es }));
  const announcements = platformKeys().filter((key) => key !== "all").flatMap((platform) => state.draft.platforms[platform].announcements
    .map((entry, index) => ({ entry, index, platform }))
    .filter(({ entry }) => matches(query, entry.id, entry.title_es, entry.title_en, entry.body_es, entry.body_en))
    .map(({ entry, index }) => ({ label: entry.title_es || entry.id, where: "Aviso de " + m.PLATFORMS[platform].label, icon: "megaphone", section: "announcements", platform, index })));
  return [
    ...Object.entries(SECTIONS).filter(([, section]) => matches(query, section.label, section.text))
      .map(([id, section]) => ({ label: section.label, where: "Sección", icon: section.icon, section: id })),
    ...looks("themes"), ...looks("layouts"),
    ...state.catalog.actions.filter((action) => matches(query, action.label, action.id, action.group))
      .map((action) => ({ label: action.label, where: action.group, icon: "toggle", section: "buttons", search: action.label })),
    ...announcements
  ].slice(0, 12);
}

function openFind() {
  openDialog("Buscar en el panel", '<label class="search big">' + icon("search") +
    '<input type="search" autofocus placeholder="Un tema, un botón, un aviso…"' + data({ edit: "find" }) + '></label><div class="found" id="found"></div>', "");
}

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------

function go(section, platform) {
  state.section = section;
  if (platform) state.platform = platform;
  closeDialog();
  location.hash = section;
  render();
  // En un móvil el menú va en fila y la sección puede quedar fuera.
  document.querySelector(".nav-item[aria-current]").scrollIntoView({ block: "nearest", inline: "center" });
  scrollTo(0, 0);
}

/** Un cambio del borrador que puede no estar permitido. */
function attempt(problem) {
  if (problem) toast(problem, "error");
  else closeDialog();
  render();
}

const ACTIONS = {
  go: (el) => go(el.section, el.platform),
  close: closeDialog,
  find: openFind,
  review() {
    state.review = newReview();
    openReview();
  },
  publish,
  "scope-preset"(el) {
    Object.assign(state.review[el.os], { mode: "range", from: el.from, until: el.until });
    openReview();
  },
  "scope-mode"(el) {
    state.review[el.os].mode = el.value;
    openReview();
  },
  "publish-snapshot": publishSnapshot,
  "open-span"(el) {
    if (showVersions(state.layers.spans[Number(el.index)])) go("home");
  },
  "drop-span"(el) {
    const span = state.layers.spans[Number(el.index)];
    openSnapshot("Quitar lo propio de " + m.spanText(span), {
      layers: { base: state.layers.base, spans: state.layers.spans.filter((other) => other !== span) },
      note: "Quitado lo propio de " + m.spanText(span),
      lead: "Esas versiones pasan a ver lo mismo que las demás:",
      action: "Quitar y publicar"
    });
  },
  mode() {
    const mode = isDark() ? "light" : "dark";
    document.documentElement.dataset.mode = mode;
    try { localStorage.setItem("netsus-config-mode", mode); } catch { /* Sin almacenamiento no se recuerda. */ }
    renderFrame();
  },
  async reload() {
    const pending = hasPending();
    try {
      await reloadKeepingDraft();
      toast(pending ? "Leído de Firebase. Tus cambios siguen aquí." : "Leído de Firebase.", "ok");
    } catch (error) {
      toast("No se pudo leer: " + error.message, "error");
    }
    render();
  },
  discard() {
    const count = changesNow().length;
    openDialog("¿Descartar los cambios?", "<p>Se pierde" + (count === 1 ? " 1 cambio" : "n " + count + " cambios") + " sin publicar. Lo publicado no se toca.</p>",
      button("Cancelar", "close", { style: "ghost" }) + button("Descartar", "discard-now", { style: "danger" }));
  },
  "discard-now"() {
    state.draft = m.clone(state.published);
    state.openAnnouncement = -1;
    closeDialog();
    render();
  },
  undo(el) {
    changesNow()[Number(el.index)]?.undo(state.draft);
    render();
    openReview();
  },
  platform(el) {
    state.platform = el.value;
    state.openAnnouncement = -1;
    render();
  },
  shots(el) { state.shots = el.value; render(); },
  filter(el) { state.filters[el.kind] = el.value; render(); },

  inspect: (el) => inspect(el.kind, el.id),
  default: (el) => attempt(m.setDefault(state.draft, state.platform, el.kind, el.id)),
  remove: (el) => attempt(m.setRemoved(state.draft, state.platform, el.kind, el.id, true)),
  restore: (el) => attempt(m.setRemoved(state.draft, state.platform, el.kind, el.id, false)),
  "clear-default"(el) {
    const { kind } = el;
    const back = state.platform === "all" ? m.KINDS[kind].builtIn : m.baseDefault(state.draft, "all", kind);
    if (m.removedFor(state.draft, state.platform, kind).has(back)) {
      return attempt(nameOf(kind, back) + " está retirado. Restáuralo antes.");
    }
    own()[kind].default = "";
    render();
  },
  group(el) {
    state.catalog[el.kind].filter((item) => !el.group || item.group === el.group).forEach((item) => {
      if (el.value === "on" || !isAnyDefault(el.kind, item.id)) {
        m.setRemoved(state.draft, state.platform, el.kind, item.id, el.value === "off");
      }
    });
    render();
  },

  "add-season"(el) {
    const preset = SEASON_PRESETS[Number(el.index)]?.[1];
    const day = m.today();
    own().seasons.push(preset ? { ...preset } : { from: day, until: day, theme: "", layout: "" });
    render();
  },
  "remove-season"(el) { own().seasons.splice(Number(el.index), 1); render(); },
  move(el) {
    const list = el.what === "season" ? own().seasons : own().announcements;
    const from = Number(el.index);
    const to = from + Number(el.by);
    [list[from], list[to]] = [list[to], list[from]];
    if (el.what === "announcement" && state.openAnnouncement === from) state.openAnnouncement = to;
    else if (el.what === "announcement" && state.openAnnouncement === to) state.openAnnouncement = from;
    render();
  },

  "group-buttons"(el) {
    state.catalog.actions.filter((action) => action.group === el.group)
      .forEach((action) => m.editOverride(state.draft, state.platform, action.id, { hidden: el.value === "hide" }));
    render();
  },
  clean() {
    const known = new Set(state.catalog.actions.map((action) => action.id));
    Object.keys(own().overrides).filter((id) => !known.has(id)).forEach((id) => delete own().overrides[id]);
    render();
  },

  "add-announcement"(el) {
    const { base = "aviso", ...values } = ANNOUNCEMENT_PRESETS[el.preset][1];
    const list = own().announcements;
    // "Actualiza" a quien ya está al día no tiene sentido: hasta la versión anterior a la actual.
    const current = knownVersion(state.platform);
    const max = el.preset === "update" && current ? String(current - 1) : "";
    list.push(m.newAnnouncement({ ...values, max, id: m.freeAnnouncementId(base, list.map((entry) => entry.id)) }));
    state.openAnnouncement = list.length - 1;
    render();
  },
  "open-announcement"(el) {
    const index = Number(el.index);
    state.openAnnouncement = state.openAnnouncement === index ? -1 : index;
    render();
  },
  "copy-announcement"(el) {
    const list = own().announcements;
    if (list.length >= m.MAX_ANNOUNCEMENTS) return toast("Como máximo caben " + m.MAX_ANNOUNCEMENTS + " avisos.", "error");
    const index = Number(el.index);
    const copy = m.clone(list[index]);
    copy.id = m.freeAnnouncementId(copy.id, list.map((entry) => entry.id));
    list.splice(index + 1, 0, copy);
    state.openAnnouncement = index + 1;
    render();
  },
  "send-announcement"(el) {
    const other = state.platform === "android" ? "ios" : "android";
    const list = state.draft.platforms[other].announcements;
    if (list.length >= m.MAX_ANNOUNCEMENTS) return toast("Allí ya hay " + m.MAX_ANNOUNCEMENTS + " avisos.", "error");
    const copy = Object.assign(m.clone(own().announcements[Number(el.index)]), { min: "", max: "" });
    if (list.some((entry) => entry.id === copy.id)) copy.id = m.freeAnnouncementId(copy.id, list.map((entry) => entry.id));
    list.push(copy);
    toast("Copiado a " + m.PLATFORMS[other].label + ", para todas las versiones.", "ok");
    render();
  },
  "remove-announcement"(el) { own().announcements.splice(Number(el.index), 1); state.openAnnouncement = -1; render(); },
  "preview-language"(el) { state.preview.language = el.value; render(); },
  "preview-mode"(el) { state.preview.dark = el.value === "dark"; render(); },

  "open-version": (el) => openVersion(el.version),
  recover() {
    state.draft = m.clone(m.configAt(state.snapshot.layers, state.view));
    state.openAnnouncement = -1;
    go("home");
    toast("Cargada como borrador. Publícala para que la vean los usuarios.", "ok");
  },
  export() {
    const link = document.createElement("a");
    const layers = m.withConfig(state.layers, state.view, state.draft);
    link.href = URL.createObjectURL(new Blob([m.exportFile(layers)], { type: "application/json" }));
    link.download = "mesgot-config-" + m.today() + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  },
  import: () => $("importFile").click(),
  async "copy-raw"(el) {
    try {
      await navigator.clipboard.writeText(m.buildValues(m.withConfig(state.layers, state.view, state.draft).base)[el.name]);
      toast("Copiado.", "ok");
    } catch {
      toast("El navegador no deja copiar.", "error");
    }
  },
  found(el) {
    const result = state.found[Number(el.index)];
    if (result.search) {
      state.search[result.section] = result.search;
      state.filters[result.section] = "all";
    }
    if (result.index !== undefined) state.openAnnouncement = result.index;
    go(result.section, result.platform);
  }
};

/** Campos. Los de texto no repintan la sección: se perdería el cursor o el clic que los cierra. */
const EDITS = {
  search(el) { state.search[el.dataset.kind] = el.value; render(); },
  view(el) {
    showVersions(el.value === "" ? null : state.layers.spans[Number(el.value)]);
    render();
  },
  "scope-pick"(el) {
    state.review.pick = el.value;
    openReview();
  },
  "scope-range"(el) {
    state.review[el.dataset.os][el.dataset.name] = el.value;
    refreshReview();
  },
  "review-note"(el) { state.review.note = el.value; },
  "snapshot-note"(el) { state.snapshot.note = el.value; },
  find(el) {
    state.found = findResults(el.value);
    $("found").innerHTML = state.found.map((result, index) => '<button type="button"' + data({ do: "found", index }) + ">" + icon(result.icon) +
      "<span>" + esc(result.label) + "</span><small>" + esc(result.where) + "</small></button>").join("") ||
      (el.value.trim() ? '<p class="hint">Nada con ese nombre.</p>' : "");
  },
  access(el) {
    m.setAccess(state.draft, state.platform, el.dataset.id, el.value);
    render();
  },
  visible(el) { m.editOverride(state.draft, state.platform, el.dataset.id, { hidden: !el.checked }); render(); },
  label(el) { m.editOverride(state.draft, state.platform, el.dataset.id, { [el.dataset.lang]: el.value }); renderFrame(); },
  feed(el) { own().feedDisabled = !el.checked; render(); },
  "store-url"(el) { state.draft.iosStoreUrl = el.value; renderFrame(); },
  announcement(el) {
    const entry = own().announcements[Number(el.dataset.index)];
    entry[el.dataset.name] = el.value;
    refreshAnnouncement(el.closest(".announcement"), entry);
    renderFrame();
  },
  "announcement-choice"(el) {
    own().announcements[Number(el.dataset.index)][el.dataset.name] = el.type === "checkbox" ? el.checked : el.value;
    render();
  },
  season(el) {
    const season = own().seasons[Number(el.dataset.index)];
    season[el.dataset.name] = el.value;
    if (el.type !== "date") return render();
    const card = el.closest(".season");
    card.querySelector('[data-live="dates"]').textContent = seasonDates(season);
    card.querySelector('[data-live="problems"]').innerHTML = inlineProblems(m.seasonProblems(season));
    renderFrame();
  },
  "season-day"(el) { editSeasonDate(el, (month) => month + "-" + el.value); },
  "season-month"(el) { editSeasonDate(el, (_, day) => el.value + "-" + day); },
  "season-repeat"(el) {
    const season = own().seasons[Number(el.dataset.index)];
    const year = m.today().slice(0, 4);
    const [from, until] = [season.from, season.until].map((value) => value.slice(-5));
    if (el.value === "yearly") Object.assign(season, { from, until });
    else Object.assign(season, { from: year + "-" + from, until: (until < from ? Number(year) + 1 : year) + "-" + until });
    render();
  }
};

function editSeasonDate(el, build) {
  const season = own().seasons[Number(el.dataset.index)];
  season[el.dataset.name] = build(...season[el.dataset.name].split("-"));
  render();
}

function wire() {
  document.addEventListener("click", (event) => {
    const el = event.target.closest("[data-do]");
    if (el) ACTIONS[el.dataset.do](el.dataset);
    // Tocar fuera cierra la ventana.
    else if (event.target === $("dialog") && !state.publishing) closeDialog();
  });
  // Casillas y listas avisan con "input" y con "change": basta con el primero.
  document.addEventListener("input", (event) => {
    const el = event.target.closest("[data-edit]");
    if (el) EDITS[el.dataset.edit](el);
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openFind();
    }
    if (event.key === "Enter" && event.target.dataset?.edit === "find" && state.found?.length) ACTIONS.found({ index: 0 });
  });
  $("importFile").addEventListener("change", async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    try {
      openSnapshot("Copia: " + file.name, {
        layers: m.importFile(await file.text()),
        note: "Recuperada una copia",
        lead: "Si la recuperas, respecto a lo publicado ahora:",
        action: "Recuperar tal cual",
        editable: true
      });
    } catch (error) {
      toast(error.message, "error");
    }
  });
  addEventListener("hashchange", () => {
    const section = location.hash.slice(1);
    if (SECTIONS[section] && section !== state.section) go(section);
  });
  addEventListener("beforeunload", (event) => {
    if (hasPending()) event.preventDefault();
  });
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

function gate(title, text, action = "") {
  $("gate").innerHTML = '<div class="gate-card"><h1>' + esc(title) + "</h1><p>" + esc(text) + "</p>" + action + "</div>";
}

async function main() {
  if (!sb) return gate("No se pudo cargar", "Falta el cliente de Supabase. Recarga la página.");
  const session = await sb.getSession();
  if (!session) {
    return gate("Inicia sesión", "Necesitas una cuenta de administrador.",
      '<a class="btn primary" href="' + esc(sb.loginUrl("index.html")) + '">Iniciar sesión</a>');
  }
  // Da un mensaje claro en vez de un 403 seco. El control real lo hace la edge function.
  const { data: isAdmin, error } = await sb.client.rpc("is_app_admin");
  if (error || isAdmin !== true) return gate("Acceso restringido", "Tu cuenta no es de administrador.");

  try {
    state.userName = await sb.displayName(session);
    await Promise.all([loadCatalog(), loadPublished()]);
  } catch (problem) {
    return gate("No se pudo cargar", problem.message, '<a class="btn primary" href="">Reintentar</a>');
  }
  state.draft = m.clone(state.published);
  const section = location.hash.slice(1);
  if (SECTIONS[section]) state.section = section;
  state.shots = isDark() ? "dark" : "light";
  $("gate").hidden = true;
  $("app").hidden = false;
  wire();
  render();
}

main();
