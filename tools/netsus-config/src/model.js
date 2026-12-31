/*
 * Lo que sabe el panel, sin nada de pantalla: leer los parámetros de Firebase, editarlos como un
 * borrador, volver a escribirlos y contar qué ha cambiado.
 *
 * Va aparte de la interfaz para poder probarlo con `node --test` (model.test.mjs).
 */

export const PLATFORMS = {
  all: {
    label: "Todas",
    overrides: "ui_overrides",
    feed: "posts_feed_disabled",
    appearance: "appearance",
    // Un número de versión no significa lo mismo en las dos tiendas: no hay avisos comunes.
    announcements: null
  },
  android: {
    label: "Android",
    overrides: "ui_overrides_android",
    feed: "posts_feed_disabled_android",
    appearance: "appearance_android",
    announcements: "announcements",
    versionLabel: "versionCode de Play"
  },
  ios: {
    label: "iOS",
    overrides: "ui_overrides_ios",
    feed: "posts_feed_disabled_ios",
    appearance: "appearance_ios",
    announcements: "announcements_ios",
    versionLabel: "número de build de iOS"
  }
};

export const PLATFORM_KEYS = Object.keys(PLATFORMS);

/** Primera versión de Android que entiende `appearance`. Las anteriores lo ignoran. */
export const APPEARANCE_VERSION = 663;

export const MAX_ANNOUNCEMENTS = 10;
export const MAX_SEASONS = 20;

/** Los dos catálogos que se pueden retirar y poner por defecto, que funcionan igual. */
export const KINDS = {
  themes: { one: "tema", many: "temas", builtIn: "default" },
  layouts: { one: "diseño", many: "diseños", builtIn: "ordered" }
};

// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

export function emptyConfig() {
  const platforms = {};
  PLATFORM_KEYS.forEach((key) => {
    platforms[key] = {
      overrides: {},
      feedDisabled: false,
      announcements: [],
      themes: { removed: [], default: "", access: {} },
      layouts: { removed: [], default: "" },
      seasons: []
    };
  });
  return { platforms, iosStoreUrl: "" };
}

export function clone(value) {
  return structuredClone(value);
}

/**
 * @param params los parámetros de la plantilla, como los devuelve la función
 * @return { config, broken } donde `broken` son los parámetros con un JSON que no se entiende. La
 *   app los trata como vacíos, así que aquí también se ven vacíos en vez de fingir que valen.
 */
export function readParameters(params) {
  const config = emptyConfig();
  const broken = [];
  const text = (name) => {
    const value = params?.[name]?.defaultValue?.value;
    return value === undefined || value === null ? "" : String(value);
  };
  const json = (name, fallback) => {
    const raw = text(name).trim();
    if (!raw) return fallback;
    try {
      const value = JSON.parse(raw);
      if (Array.isArray(value) === Array.isArray(fallback) && value && typeof value === "object") {
        return value;
      }
    } catch {
      // Cae al aviso de abajo.
    }
    broken.push(name);
    return fallback;
  };

  PLATFORM_KEYS.forEach((key) => {
    const names = PLATFORMS[key];
    const target = config.platforms[key];
    target.overrides = readOverrides(json(names.overrides, {}));
    target.feedDisabled = text(names.feed) === "true";
    if (names.announcements) {
      target.announcements = json(names.announcements, []).filter(isObject).map(readAnnouncement);
    }
    Object.assign(target, readAppearance(json(names.appearance, {})));
  });
  config.iosStoreUrl = text("ios_app_store_url");
  return { config, broken };
}

function isObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function strings(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string" && item) : [];
}

function readOverrides(raw) {
  const out = {};
  Object.keys(raw).forEach((id) => {
    const entry = isObject(raw[id]) ? raw[id] : {};
    const label = entry.label;
    out[id] = {
      hidden: entry.hidden === true,
      // Una etiqueta plana vale para los dos idiomas.
      es: typeof label === "string" ? label : label?.es ?? "",
      en: typeof label === "string" ? label : label?.en ?? ""
    };
  });
  return out;
}

function readAppearance(raw) {
  const themes = isObject(raw.themes) ? raw.themes : {};
  const layouts = isObject(raw.layouts) ? raw.layouts : {};
  const access = {};
  Object.entries(isObject(themes.access) ? themes.access : {}).forEach(([id, value]) => {
    if (value === "free" || value === "pro") access[id] = value;
  });
  return {
    themes: {
      removed: strings(themes.removed),
      default: typeof themes.default === "string" ? themes.default : "",
      access
    },
    layouts: {
      removed: strings(layouts.removed),
      default: typeof layouts.default === "string" ? layouts.default : ""
    },
    seasons: (Array.isArray(raw.seasons) ? raw.seasons : []).filter(isObject).map((season) => ({
      from: String(season.from ?? ""),
      until: String(season.until ?? ""),
      theme: String(season.theme ?? ""),
      layout: String(season.layout ?? "")
    }))
  };
}

const ANNOUNCEMENT_KEYS = new Set([
  "id", "format", "theme", "title", "body", "dismissible", "minVersionCode", "maxVersionCode", "action"
]);

/**
 * Los textos por idioma se aplanan (title_es, title_en...) porque es lo que edita un formulario.
 * Lo desconocido se guarda en `extra`: si una versión futura de la app añade un campo, abrir este
 * panel no debe borrárselo.
 */
function readAnnouncement(entry) {
  const action = isObject(entry.action) ? entry.action : {};
  const extra = {};
  Object.keys(entry).forEach((key) => {
    if (!ANNOUNCEMENT_KEYS.has(key)) extra[key] = entry[key];
  });
  const version = (value) => (typeof value === "number" ? String(value) : "");
  return {
    id: typeof entry.id === "string" ? entry.id : "",
    format: entry.format === "modal" ? "modal" : "banner",
    theme: typeof entry.theme === "string" ? entry.theme : "info",
    title_es: entry.title?.es ?? "",
    title_en: entry.title?.en ?? "",
    body_es: entry.body?.es ?? "",
    body_en: entry.body?.en ?? "",
    dismissible: entry.dismissible !== false,
    min: version(entry.minVersionCode),
    max: version(entry.maxVersionCode),
    actionKind: typeof action.kind === "string" ? action.kind : "",
    actionLabel_es: action.label?.es ?? "",
    actionLabel_en: action.label?.en ?? "",
    actionUrl: typeof action.url === "string" ? action.url : "",
    extra
  };
}

export function newAnnouncement(values = {}) {
  return Object.assign(readAnnouncement({}), values);
}

// ---------------------------------------------------------------------------
// Escribir
// ---------------------------------------------------------------------------

function localized(es, en) {
  const out = {};
  if (es.trim()) out.es = es.trim();
  if (en.trim()) out.en = en.trim();
  return Object.keys(out).length ? out : null;
}

/** Solo las excepciones: un botón sin cambios no se escribe. */
export function buildOverrides(overrides) {
  const out = {};
  Object.keys(overrides).sort().forEach((id) => {
    const entry = {};
    if (overrides[id].hidden) entry.hidden = true;
    const label = localized(overrides[id].es, overrides[id].en);
    if (label) entry.label = label;
    if (Object.keys(entry).length) out[id] = entry;
  });
  return out;
}

export function buildAnnouncement(entry) {
  const out = Object.assign({}, entry.extra);
  out.id = entry.id.trim();
  out.format = entry.format;
  out.theme = entry.theme;
  const title = localized(entry.title_es, entry.title_en);
  const body = localized(entry.body_es, entry.body_en);
  if (title) out.title = title;
  if (body) out.body = body;
  // Solo cuando es false: el valor de la app ya es true.
  if (!entry.dismissible) out.dismissible = false;
  if (isWhole(entry.min)) out.minVersionCode = Number(entry.min);
  if (isWhole(entry.max)) out.maxVersionCode = Number(entry.max);
  if (entry.actionKind) {
    out.action = { kind: entry.actionKind };
    const label = localized(entry.actionLabel_es, entry.actionLabel_en);
    if (label) out.action.label = label;
    if (entry.actionKind === "url") out.action.url = entry.actionUrl.trim();
  }
  return out;
}

function isWhole(value) {
  return /^\d+$/.test(String(value).trim());
}

export function buildAppearance(platform) {
  const out = {};
  Object.keys(KINDS).forEach((kind) => {
    const source = platform[kind];
    const section = {};
    if (source.removed.length) section.removed = [...new Set(source.removed)].sort();
    if (source.default) section.default = source.default;
    const access = Object.keys(source.access ?? {}).sort();
    if (access.length) {
      section.access = Object.fromEntries(access.map((id) => [id, source.access[id]]));
    }
    if (Object.keys(section).length) out[kind] = section;
  });
  if (platform.seasons.length) {
    out.seasons = platform.seasons.map((season) => {
      const entry = { from: season.from, until: season.until };
      if (season.theme) entry.theme = season.theme;
      if (season.layout) entry.layout = season.layout;
      return entry;
    });
  }
  return out;
}

/** Todos los parámetros, tal como se publican. */
export function buildValues(config) {
  const values = {};
  PLATFORM_KEYS.forEach((key) => {
    const names = PLATFORMS[key];
    const platform = config.platforms[key];
    values[names.overrides] = JSON.stringify(buildOverrides(platform.overrides));
    values[names.feed] = platform.feedDisabled ? "true" : "false";
    values[names.appearance] = JSON.stringify(buildAppearance(platform));
    if (names.announcements) {
      values[names.announcements] = JSON.stringify(platform.announcements.map(buildAnnouncement));
    }
  });
  values.ios_app_store_url = config.iosStoreUrl.trim();
  return values;
}

/** Solo los que cambian: lo que nadie ha tocado no se vuelve a escribir. */
export function changedValues(draft, published) {
  const before = buildValues(published);
  const after = buildValues(draft);
  return Object.fromEntries(Object.entries(after).filter(([name, value]) => before[name] !== value));
}

function fromValues(values) {
  return readParameters(
    Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { defaultValue: { value } }]))
  );
}

/**
 * Otra persona ha publicado mientras se editaba: lo suyo, con mis cambios encima. Se decide por
 * parámetros enteros, así que en uno que hayamos tocado los dos queda lo mío.
 */
export function rebase(draft, published, latest) {
  return fromValues({ ...buildValues(latest), ...changedValues(draft, published) }).config;
}

/** Para guardar en un archivo, y para leerlo después. */
export function exportFile(config) {
  return JSON.stringify({ app: "netsus-config", version: 1, values: buildValues(config) }, null, 2);
}

export function importFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("El archivo no es un JSON válido.");
  }
  if (data?.app !== "netsus-config" || !isObject(data.values)) {
    throw new Error("Ese archivo no es una copia de este panel.");
  }
  const { config, broken } = fromValues(data.values);
  if (broken.length) throw new Error("La copia está dañada: " + broken.join(", "));
  return config;
}

// ---------------------------------------------------------------------------
// Lo que ve de verdad cada plataforma
// ---------------------------------------------------------------------------

/** Las reglas de `AppearanceSeason.includes` en la app. */
export function seasonIncludes(season, day) {
  const yearly = season.from.length === 5;
  const today = yearly ? day.slice(5) : day;
  const started = today >= season.from;
  const open = today <= season.until;
  return yearly && season.from > season.until ? started || open : started && open;
}

/** Hoy, `AAAA-MM-DD`, en la hora de quien mira. */
export function today(date = new Date()) {
  const two = (number) => String(number).padStart(2, "0");
  return date.getFullYear() + "-" + two(date.getMonth() + 1) + "-" + two(date.getDate());
}

export const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** `12-01` -> "1 dic", `2027-01-06` -> "6 ene 2027". */
export function dayText(value) {
  const parts = value.split("-");
  if (parts.length < 2) return "sin fecha";
  const [month, day] = parts.slice(-2).map(Number);
  return day + " " + (MONTHS[month - 1] ?? "?") + (parts.length === 3 ? " " + parts[0] : "");
}

/** Los ids retirados que le llegan a una plataforma: los suyos y los de todas. */
export function removedFor(config, key, kind) {
  const own = config.platforms[key][kind].removed;
  return new Set(key === "all" ? own : [...config.platforms.all[kind].removed, ...own]);
}

/** Las temporadas de una plataforma, por orden de quién manda. */
export function seasonsFor(config, key) {
  const own = config.platforms[key].seasons;
  return key === "all" ? own : [...own, ...config.platforms.all.seasons];
}

/** El que hay puesto por defecto sin contar temporadas; el de la app si nadie ha puesto otro. */
export function baseDefault(config, key, kind) {
  return config.platforms[key][kind].default ||
    config.platforms.all[kind].default ||
    KINDS[kind].builtIn;
}

/**
 * Lo que lleva ese día quien no ha elegido nada, con las mismas reglas que `AppThemeManager`.
 * @param ids los ids del catálogo, en su orden
 */
export function effectiveDefault(config, key, kind, ids, day = today()) {
  const removed = removedFor(config, key, kind);
  const offered = ids.filter((id) => !removed.has(id));
  if (!offered.length) return ids[0];
  const field = KINDS[kind].one === "tema" ? "theme" : "layout";
  const wanted = [
    ...seasonsFor(config, key).filter((season) => seasonIncludes(season, day)).map((season) => season[field]),
    baseDefault(config, key, kind)
  ];
  return wanted.find((id) => id && offered.includes(id)) ?? offered[0];
}

/** "free" o "pro", y si lo ha cambiado el panel. */
export function accessOf(config, key, theme) {
  const own = config.platforms[key].themes.access[theme.id];
  const common = key === "all" ? undefined : config.platforms.all.themes.access[theme.id];
  const value = own ?? common;
  return { value: value ?? (theme.free ? "free" : "pro"), changed: value !== undefined, own: own ?? "" };
}

// ---------------------------------------------------------------------------
// Editar
// ---------------------------------------------------------------------------

/** @return el motivo por el que no se puede, o "" si se ha hecho. */
export function setRemoved(config, key, kind, id, removed) {
  const section = config.platforms[key][kind];
  if (removed) {
    const keys = key === "all" ? PLATFORM_KEYS : [key];
    const blocked = keys.find((other) => baseDefault(config, other, kind) === id);
    if (blocked) {
      return "Es el " + KINDS[kind].one + " por defecto" +
        (blocked === key ? "" : " en " + PLATFORMS[blocked].label) + ". Pon otro antes de retirarlo.";
    }
    if (!section.removed.includes(id)) section.removed.push(id);
  } else {
    section.removed = section.removed.filter((other) => other !== id);
  }
  return "";
}

export function setDefault(config, key, kind, id) {
  if (removedFor(config, key, kind).has(id)) {
    return "Está retirado. Restáuralo antes de ponerlo por defecto.";
  }
  // El de la app en "Todas" es no mandar nada. En una plataforma sí hay que decirlo, si en
  // "Todas" hay otro.
  const inherited = key === "all" ? KINDS[kind].builtIn : baseDefault(config, "all", kind);
  config.platforms[key][kind].default = id === inherited ? "" : id;
  return "";
}

export function setAccess(config, key, id, value) {
  const access = config.platforms[key].themes.access;
  if (value) access[id] = value;
  else delete access[id];
}

export function overrideOf(config, key, id) {
  return config.platforms[key].overrides[id] ?? { hidden: false, es: "", en: "" };
}

export function editOverride(config, key, id, change) {
  const next = Object.assign({}, overrideOf(config, key, id), change);
  if (next.hidden || next.es.trim() || next.en.trim()) config.platforms[key].overrides[id] = next;
  else delete config.platforms[key].overrides[id];
}

/** Un id libre a partir del texto: `actualiza-2026-12`, `actualiza-2026-12-2`... */
export function freeAnnouncementId(base, taken, day = today()) {
  const slug = base.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "aviso";
  const root = /\d{4}-\d{2}$/.test(slug) ? slug : slug + "-" + day.slice(0, 7);
  let id = root;
  for (let n = 2; taken.includes(id); n += 1) id = root + "-" + n;
  return id;
}

// ---------------------------------------------------------------------------
// Problemas
// ---------------------------------------------------------------------------

/** Lo que impediría publicar un aviso o haría que no se viese. */
export function announcementProblems(entry, all) {
  const problems = [];
  const id = entry.id.trim();
  if (!id) {
    problems.push("Necesita un id: es lo que recuerda que el usuario ya lo cerró.");
  } else if (all.filter((other) => other.id.trim() === id).length > 1) {
    problems.push("El id está repetido: cerrar uno haría desaparecer el otro.");
  }
  if (![entry.title_es, entry.title_en, entry.body_es, entry.body_en].some((text) => text.trim())) {
    problems.push("Necesita al menos un título o un texto.");
  }
  if (entry.min !== "" && !isWhole(entry.min)) problems.push("La versión mínima debe ser un número.");
  if (entry.max !== "" && !isWhole(entry.max)) problems.push("La versión máxima debe ser un número.");
  if (isWhole(entry.min) && isWhole(entry.max) && Number(entry.min) > Number(entry.max)) {
    problems.push("El rango de versiones está invertido: no lo vería nadie.");
  }
  if (entry.actionKind === "url" && !/^https?:\/\/\S+$/.test(entry.actionUrl.trim())) {
    problems.push("El enlace debe empezar por http:// o https://");
  }
  if (!entry.dismissible && !entry.actionKind) {
    problems.push("Sin botón y sin poder cerrarlo, el usuario se queda atrapado. Añade un botón.");
  }
  return problems;
}

function isRealDay(value) {
  if (!/^(\d{4}-)?\d{2}-\d{2}$/.test(value)) return false;
  // Sin año vale el 29 de febrero: 2024 lo tiene.
  const full = value.length === 5 ? "2024-" + value : value;
  const date = new Date(full + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === full;
}

export function seasonProblems(season) {
  const problems = [];
  if (!isRealDay(season.from) || !isRealDay(season.until)) {
    problems.push("Le falta una fecha, o ese día no existe.");
  } else if (season.from.length === 10 && season.from > season.until) {
    problems.push("Acaba antes de empezar.");
  }
  if (!season.theme && !season.layout) problems.push("Elige un tema, un diseño o los dos.");
  return problems;
}

/**
 * Todo lo que está mal o conviene mirar.
 * @return [{ level: "error" | "warn", platform, section, text }]. Con un error no se publica.
 */
export function findProblems(config, catalog) {
  const out = [];
  const add = (level, platform, section, text) => out.push({ level, platform, section, text });
  const actions = new Set(catalog.actions.map((action) => action.id));

  PLATFORM_KEYS.forEach((key) => {
    const platform = config.platforms[key];
    const obsolete = Object.keys(platform.overrides).filter((id) => !actions.has(id));
    if (obsolete.length) {
      add("warn", key, "buttons", "Hay botones que la app ya no tiene: " + obsolete.join(", "));
    }

    if (platform.announcements.length > MAX_ANNOUNCEMENTS) {
      add("error", key, "announcements", "Como máximo caben " + MAX_ANNOUNCEMENTS + " avisos.");
    }
    platform.announcements.forEach((entry, index) => {
      announcementProblems(entry, platform.announcements).forEach((text) => {
        add("error", key, "announcements", "Aviso " + (entry.id.trim() || index + 1) + ": " + text);
      });
    });

    if (platform.seasons.length > MAX_SEASONS) {
      add("error", key, "seasons", "Como máximo caben " + MAX_SEASONS + " temporadas.");
    }
    platform.seasons.forEach((season, index) => {
      seasonProblems(season).forEach((text) => {
        add("error", key, "seasons", "Temporada " + (index + 1) + ": " + text);
      });
    });

    Object.keys(KINDS).forEach((kind) => {
      const { one, many } = KINDS[kind];
      const names = new Map(catalog[kind].map((item) => [item.id, item.es]));
      const removed = removedFor(config, key, kind);
      const own = platform[kind];
      const chosen = baseDefault(config, key, kind);
      const inherits = key !== "all" && !own.default && !own.removed.length;
      if (removed.has(chosen) && !inherits) {
        add("error", key, kind, "El " + one + " por defecto (" + (names.get(chosen) ?? chosen) + ") está retirado.");
      }
      if (catalog[kind].every((item) => removed.has(item.id)) && !inherits) {
        add("error", key, kind, "No queda ningún " + one + ".");
      }
      const unknown = [own.default, ...own.removed, ...Object.keys(own.access ?? {})]
        .filter((id) => id && !names.has(id));
      if (unknown.length) {
        add("warn", key, kind, "Hay " + many + " que la app no conoce: " + [...new Set(unknown)].join(", "));
      }
      const field = kind === "themes" ? "theme" : "layout";
      platform.seasons.forEach((season, index) => {
        const id = season[field];
        if (id && (removed.has(id) || !names.has(id))) {
          add("warn", key, "seasons", "La temporada " + (index + 1) + " usa un " + one +
            (names.has(id) ? " retirado (" + names.get(id) + ")" : " que la app no conoce (" + id + ")") +
            ": ese día se verá el por defecto.");
        }
      });
    });
  });

  const url = config.iosStoreUrl.trim();
  if (url && !/^https:\/\/apps\.apple\.com\//.test(url)) {
    add("error", "ios", "general", "El enlace de la App Store debe empezar por https://apps.apple.com/");
  }
  return out;
}

// ---------------------------------------------------------------------------
// Qué ha cambiado
// ---------------------------------------------------------------------------

/**
 * Diferencias entre dos configuraciones, en palabras y una a una.
 *
 * @return [{ platform, section, text, detail, undo }]. `undo(config)` deja esa parte de `config`
 *   como estaba en `before`.
 */
export function describeChanges(after, before, catalog) {
  const out = [];
  const actions = new Map(catalog.actions.map((action) => [action.id, action.label]));

  PLATFORM_KEYS.forEach((key) => {
    const now = after.platforms[key];
    const old = before.platforms[key];
    const add = (section, text, detail, undo) => {
      out.push({ platform: key, section, text, detail, undo: (config) => undo(config.platforms[key]) });
    };

    Object.keys(KINDS).forEach((kind) => {
      const { one } = KINDS[kind];
      const Kind = one[0].toUpperCase() + one.slice(1);
      const names = new Map(catalog[kind].map((item) => [item.id, item.es]));
      const name = (id) => names.get(id) ?? id;

      if (now[kind].default !== old[kind].default) {
        const none = key === "all" ? "el de la app" : "el mismo que en Todas";
        const show = (id) => (id ? name(id) : none);
        add(kind, Kind + " por defecto: " + show(now[kind].default), "Antes: " + show(old[kind].default),
          (platform) => { platform[kind].default = old[kind].default; });
      }
      now[kind].removed.filter((id) => !old[kind].removed.includes(id)).forEach((id) => {
        add(kind, Kind + " retirado: " + name(id), "Quien lo tenga pasa al " + one + " por defecto.",
          (platform) => { platform[kind].removed = platform[kind].removed.filter((other) => other !== id); });
      });
      old[kind].removed.filter((id) => !now[kind].removed.includes(id)).forEach((id) => {
        add(kind, Kind + " restaurado: " + name(id), "Quien lo tenía lo recupera.",
          (platform) => { platform[kind].removed.push(id); });
      });
    });

    const label = { free: "gratis", pro: "Pro" };
    new Set([...Object.keys(now.themes.access), ...Object.keys(old.themes.access)]).forEach((id) => {
      const [a, b] = [now.themes.access[id], old.themes.access[id]];
      if (a === b) return;
      const theme = catalog.themes.find((item) => item.id === id);
      add("themes", "Tema " + (theme?.es ?? id) + ": " + (label[a] ?? "acceso de la app"),
        "Antes: " + (label[b] ?? "acceso de la app"),
        (platform) => {
          if (b) platform.themes.access[id] = b;
          else delete platform.themes.access[id];
        });
    });

    if (JSON.stringify(now.seasons) !== JSON.stringify(old.seasons)) {
      const describe = (season) => dayText(season.from) + " – " + dayText(season.until) + " (" +
        [["themes", season.theme], ["layouts", season.layout]].filter(([, id]) => id)
          .map(([kind, id]) => catalog[kind].find((item) => item.id === id)?.es ?? id).join(" y ") + ")";
      const [nowList, oldList] = [now, old].map((platform) => platform.seasons.map(describe));
      const added = nowList.filter((text) => !oldList.includes(text));
      const gone = oldList.filter((text) => !nowList.includes(text));
      const detail = [
        added.length ? "Entra: " + added.join(", ") : "",
        gone.length ? "Sale: " + gone.join(", ") : ""
      ].filter(Boolean).join(" · ");
      add("seasons", "Temporadas: " + nowList.length, detail || "Solo cambia el orden.",
        (platform) => { platform.seasons = clone(old.seasons); });
    }

    const built = [buildOverrides(now.overrides), buildOverrides(old.overrides)];
    [...new Set([...Object.keys(built[0]), ...Object.keys(built[1])])].sort().forEach((id) => {
      const [a, b] = built.map((overrides) => overrides[id]);
      if (JSON.stringify(a) === JSON.stringify(b)) return;
      add("buttons", "«" + (actions.get(id) ?? id) + "»: " + describeOverride(a), "Antes: " + describeOverride(b),
        (platform) => {
          if (old.overrides[id]) platform.overrides[id] = clone(old.overrides[id]);
          else delete platform.overrides[id];
        });
    });

    const [nowList, oldList] = [now, old].map((platform) => platform.announcements.map(buildAnnouncement));
    if (JSON.stringify(nowList) !== JSON.stringify(oldList)) {
      const oldById = new Map(oldList.map((entry) => [entry.id, JSON.stringify(entry)]));
      const ids = nowList.map((entry) => entry.id);
      const parts = [
        ["nuevos", ids.filter((id) => !oldById.has(id))],
        ["cambiados", nowList.filter((entry) => oldById.has(entry.id) && oldById.get(entry.id) !== JSON.stringify(entry)).map((entry) => entry.id)],
        ["quitados", oldList.map((entry) => entry.id).filter((id) => !ids.includes(id))]
      ].filter(([, list]) => list.length).map(([word, list]) => word + ": " + list.map((id) => id || "(sin id)").join(", "));
      add("announcements", "Avisos: " + nowList.length, parts.join(" · ") || "Solo cambia el orden.",
        (platform) => { platform.announcements = clone(old.announcements); });
    }

    if (now.feedDisabled !== old.feedDisabled) {
      add("general", "Publicaciones: " + (now.feedDisabled ? "apagadas" : "encendidas"), "",
        (platform) => { platform.feedDisabled = old.feedDisabled; });
    }
  });

  if (after.iosStoreUrl.trim() !== before.iosStoreUrl.trim()) {
    out.push({
      platform: "ios",
      section: "general",
      text: "Enlace de la App Store: " + (after.iosStoreUrl.trim() || "ninguno"),
      detail: "Antes: " + (before.iosStoreUrl.trim() || "ninguno"),
      undo: (config) => { config.iosStoreUrl = before.iosStoreUrl; }
    });
  }
  return out;
}

function describeOverride(entry) {
  if (!entry) return "como en la app";
  const parts = [];
  if (entry.hidden) parts.push("oculto");
  if (entry.label) {
    parts.push("texto " + Object.entries(entry.label).map(([lang, text]) => lang.toUpperCase() + " «" + text + "»").join(", "));
  }
  return parts.join(", ");
}
