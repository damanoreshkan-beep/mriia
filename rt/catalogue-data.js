export function rowId(item, key, card) {
  return String(item[key] ?? item.id ?? item[card.lead] ?? item[card.title] ?? item[card.columns?.[0]?.field] ?? "");
}

export function accepts(item, saved, expression) {
  if (!expression) return true;
  const inverse = expression[0] === "!";
  const key = inverse ? expression.slice(1) : expression;
  const match = key === "fav" ? saved : !!item[key];
  return inverse ? !match : match;
}

export function collectRows(spec, tab, data, fav, filters, segment) {
  const local = tab.source === "fav";
  const values = local ? Object.values(fav) : data.items || [];
  const controls = (spec.filters?.controls || []).filter((c) => c.field && filters[c.key] != null);
  const selected = tab.segments?.find((s) => s.key === segment) || tab.segments?.[0];
  const sections = tab.sections || [];
  const groups = Array.from({ length: Math.max(1, sections.length) }, () => []);
  const seen = new Set();
  for (const item of values) {
    const id = rowId(item, spec.fav?.key, tab.card);
    if (!id || seen.has(id)) continue;
    const saved = !!fav[id];
    if (!accepts(item, saved, tab.filter) || !accepts(item, saved, selected?.filter)) continue;
    if (tab.clientFilters?.some((c) => filters[c.key] && !accepts(item, saved, c.when))) continue;
    if (!local && controls.some((control) => {
      const field = item[control.field], value = filters[control.key];
      if (control.type === "multi" && Array.isArray(value)) return !value.includes(field);
      if (control.type !== "range" || !value) return false;
      const number = Number(field);
      return !Number.isFinite(number) || (value.from != null && value.from !== "" && number < +value.from)
        || (value.to != null && value.to !== "" && number > +value.to);
    })) continue;
    const group = sections.length ? sections.findIndex((s) => accepts(item, saved, s.filter)) : 0;
    if (group < 0) continue;
    seen.add(id);
    groups[group].push({ id, item, group, saved });
  }
  return groups.flat();
}

export function pendingCount(pending, current, key) {
  if (!pending || !key || !current?.length) return 0;
  const first = pending[0]?.[key];
  const offset = current.findIndex((item) => item[key] === first);
  return offset < 0 ? current.length : offset;
}

export function initialsOf(value) {
  return (String(value || "").match(/[\p{L}\d]+/gu) || []).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
}

const currencyFormats = new Map();

export function currencyQuote(item, card, locale) {
  if (!currencyFormats.has(locale)) {
    currencyFormats.set(locale, {
      names: Intl.DisplayNames && new Intl.DisplayNames(locale, { type: "currency", fallback: "none" }),
      rates: new Intl.NumberFormat(locale, { minimumFractionDigits: 4, maximumFractionDigits: 4, useGrouping: false }),
    });
  }
  const { names, rates } = currencyFormats.get(locale);
  const code = item[card.lead], source = item[card.title], value = item[card.trailing];
  const name = typeof code === "string" && /^[A-Z]{3}$/i.test(code) ? names?.of(code) : null;
  const title = name ? name[0].toLocaleUpperCase(locale) + name.slice(1) : source || code;
  const aliases = [...new Set([title, source, code])].filter(Boolean).join(" ");
  return { title, aliases, amount: Number.isFinite(value) ? rates.format(value) : null };
}

export function currentPages(load) {
  let active;
  return (params) => {
    const more = params.cursor != null;
    if (!more || !active) active = {};
    const request = active;
    const run = async () => {
      try {
        const page = await load(params);
        if (request === active) {
          const prior = request.result;
          request.result = more && prior ? {
            items: [...prior.items, ...page.items],
            meta: { ...prior.meta, ...page.meta },
            next: page.next,
          } : page;
          return page;
        }
      } catch (error) {
        if (request === active) throw error;
      }
      const latest = active.result || await active.initial;
      return more ? { items: [], next: latest.next } : latest;
    };
    if (more) return run();
    request.initial = run();
    return request.initial;
  };
}
