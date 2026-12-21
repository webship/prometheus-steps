'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions. It holds what the steps share, and what a project can require
// for steps of its own: the server's address (worldParameters.launchUrl), the waits on the web UI's own signals, the
// pages of the web UI, the parts of a page the steps read (the query panel, the cards of the alerts, rules, targets and
// service discovery pages, the tables of the status pages), and the server's HTTP API.
//
// The web UI is a single-page application. Every page has the same title; a page is known by its address and by what
// its main area shows. While the UI fetches what a page shows, it draws a loader (or, while the server itself starts,
// a "starting up" notice); a step waits until the main area has content and no loader, never on the clock. The query
// page writes its state in the address (g0.expr, g0.tab, g0.range_input, g0.display_mode) and, after a query, the line
// "Load time: … Result series: n" (or an alert with the server's error); the steps wait for those.
//
// The suite only reads: no step changes the server (its admin API, such as deleting series, is never called).

const webship = require('webship-js/tests/step-definitions/webship');
const { getLastResponse } = require('webship-js/tests/step-definitions/response.steps');

// The budgets of the waits: each is a ceiling, not a pause, and each comes from webship-js's waitBudget
// (WEBSHIP_WAIT_STEP / _PAGE, then worldParameters.timeouts.step / .page, then 10 s / 30 s), kept below the step
// timeout (45 s). `element`: what a step waits to see after an action; `request` and `page`: a page or an answer of
// the server.
const WAIT_KINDS = { element: 'step', request: 'page', page: 'page' };

/** The configured length (ms) of a wait of a kind ("element", "request", "page"), for the World of the step. */
function wait(world, kind = 'element') {
  return webship.waitBudget(world, WAIT_KINDS[kind] || kind);
}

/**
 * Deprecated: use wait(world, kind), which reads worldParameters.timeouts too. Kept for 2.0.x: the same lengths from
 * WEBSHIP_WAIT_STEP / _PAGE and webship-js's defaults.
 */
const WAIT = {
  get element() { return wait(undefined, 'element'); },
  get request() { return wait(undefined, 'request'); },
  get page() { return wait(undefined, 'page'); },
};

// The pages of the Status menu: the menu's own names, and their addresses.
const STATUS_PAGES = {
  'Target health': '/targets',
  'Rule health': '/rules',
  'Service discovery': '/service-discovery',
  'Runtime & build information': '/status',
  'TSDB status': '/tsdb-status',
  'Command-line flags': '/flags',
  Configuration: '/config',
  'Alertmanager discovery': '/alertmanager-discovery',
};

/** webship-js's failure: a message with what was expected, what was found, and a hint. */
function failure(page, message, options) {
  return webship.failure(page, message, options);
}

/** webship-js's friendly error (a mistake in the feature or the configuration). */
function friendly(options) {
  return webship.friendly(options);
}

/** The server's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const address = (world.parameters && world.parameters.launchUrl) || '';
  if (!address) throw friendly({ message: 'No launch URL is set, so the metrics server has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(address).replace(/\/+$/, '');
}

/** An address of the server: a path (with a leading slash) on the launch URL. */
function url(world, path) {
  return `${base(world)}${path && path.startsWith('/') ? path : `/${path || ''}`}`;
}

/**
 * Wait until fn() gives a truthy value, within the budget (ms; give wait(world, kind)), with webship-js's
 * `eventually`. Returns that value, or undefined when it did not come in time: the step then fails with what it
 * read, in its own words. (eventually reads errors of fn() as "not yet", so what it throws is the wait running out.)
 */
async function until(fn, budget = WAIT.element) {
  try {
    return await webship.eventually(undefined, fn, (value) => Boolean(value), { timeout: budget });
  } catch (e) {
    return undefined;
  }
}

/** A text with its white space folded. */
function fold(s) {
  return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim();
}

/** Whether a text holds another, letter case and white space ignored. */
function holds(haystack, needle) {
  return fold(haystack).toLowerCase().includes(fold(needle).toLowerCase());
}

/** Whether two texts are the same, letter case and white space ignored. */
function same(a, b) {
  return fold(a).toLowerCase() === fold(b).toLowerCase();
}

/** A text made safe for a regular expression, its white space folded. */
function escaped(text) {
  return fold(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
}

/** A regular expression that matches a text exactly, white space folded (for Playwright's hasText and names). */
function exactly(text) {
  return new RegExp(`^\\s*${escaped(text)}\\s*$`, 'i');
}

/** A list of texts for a message: "a", "b" and "c" (or "none"). */
function quoted(list) {
  const items = [...new Set(list.map((s) => fold(s)).filter(Boolean))].map((s) => `"${s}"`);
  if (!items.length) return 'none';
  return items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * A series as the server writes it, made comparable: `name{a="1", b="2"}` and `name{b="2",a="1"}` are the same
 * series. The labels are sorted; spaces fall away.
 */
function seriesKey(text) {
  const s = fold(text);
  const m = s.match(/^([^{]*)\{(.*)\}$/);
  if (!m) return s.replace(/\s+/g, '');
  const pairs = (m[2].match(/[^,=\s]+\s*=\s*"(?:[^"\\]|\\.)*"/g) || []).map((p) => p.replace(/\s*=\s*/, '=')).sort();
  return `${m[1].trim()}{${pairs.join(',')}}`;
}

/** Whether a series (as the UI shows it) has every label of a wanted one, and its name if the wanted one has one. */
function seriesMatches(shown, wanted) {
  const a = seriesKey(shown);
  const b = seriesKey(wanted);
  if (a === b) return true;
  const pa = a.match(/^([^{]*)\{(.*)\}$/) || [null, a, ''];
  const pb = b.match(/^([^{]*)\{(.*)\}$/) || [null, b, ''];
  if (pb[1] && pa[1] !== pb[1]) return false;
  const have = new Set(pa[2] ? pa[2].split(/,(?=[^,=]+=")/) : []);
  const want = pb[2] ? pb[2].split(/,(?=[^,=]+=")/) : [];
  return want.every((p) => have.has(p));
}

/** A number as the UI or the API writes it ("7", "21.5", "1e+03", "NaN", "+Inf"). */
function number(text) {
  const t = fold(text);
  if (/^\+?Inf$/i.test(t)) return Infinity;
  if (/^-Inf$/i.test(t)) return -Infinity;
  return Number(t);
}

/** Whether the web UI shows a loader (or the notice that the server is still starting) in its main area. */
async function busy(page) {
  return page.evaluate(() => {
    const main = document.querySelector('main');
    if (!main) return true;
    const loader = [...main.querySelectorAll('.mantine-Loader-root, [data-loading="true"]')].some((e) => e.offsetParent !== null);
    const starting = /is starting up|server is not ready/i.test(main.innerText || '');
    return loader || starting || !(main.innerText || '').trim();
  }).catch(() => true);
}

/** Wait until the main area of the web UI has content and no loader. */
async function ready(page, budget = WAIT.page) {
  const done = await until(async () => !(await busy(page)), budget);
  if (!done) {
    throw failure(page, `The page ${page.url()} kept loading for ${Math.round(budget / 1000)} s.`, { hint: 'Check that the metrics server is up and ready (its /-/ready answers 200).' });
  }
}

/** Open an address of the server and wait for the web UI to show it. */
async function go(world, path) {
  const page = world.page;
  await webship.gotoUrl(page, url(world, path));
  const response = await getLastResponse(world);
  if (response && response.status >= 400) {
    throw failure(page, `The metrics server answered ${response.status} at ${url(world, path)}.`, { hint: 'Check the address: the web UI lives at the root of the server.' });
  }
  await ready(page, wait(world, 'page'));
}

/** The path of the page the browser shows (no query string). */
function pathOf(page) {
  try { return new URL(page.url()).pathname.replace(/\/+$/, '') || '/'; } catch (e) { return ''; }
}

/** Make sure the browser shows a page of the server at a path; open it when it does not. */
async function on(world, path) {
  if (pathOf(world.page) !== path || !world.page.url().startsWith(base(world))) await go(world, path);
  else await ready(world.page, wait(world, 'page'));
}

/** The main area's text, white space folded. */
async function mainText(page) {
  return fold(await page.locator('main').innerText().catch(() => ''));
}

// ----- The cards (accordions) of the alerts, rules, targets and service discovery pages -----

/**
 * The items of the accordions on the page: each with its title (the first paragraph of its control: a rule's or an
 * alert's name, a scrape pool's name), the text of its control (the badges: "firing (2)", "1 / 1 up"), whether it is
 * open, and the text of its panel (empty while closed).
 */
async function accordionItems(page) {
  return page.evaluate(() => [...document.querySelectorAll('main [data-accordion-control]')].map((c, index) => {
    const panel = document.getElementById(c.getAttribute('aria-controls'));
    const title = c.querySelector('p');
    return {
      index,
      title: ((title && title.textContent) || '').replace(/\s+/g, ' ').trim(),
      control: (c.innerText || '').replace(/\s+/g, ' ').trim(),
      open: c.getAttribute('aria-expanded') === 'true',
      panel: panel && panel.getAttribute('aria-hidden') !== 'true' ? (panel.innerText || '') : '',
    };
  }));
}

/** The accordion item of the page with a title, or a failure that lists the titles there. */
async function accordionItem(page, title, kind, world) {
  const found = await until(async () => (await accordionItems(page)).find((i) => same(i.title, title)), wait(world));
  if (!found) {
    const titles = (await accordionItems(page)).map((i) => i.title);
    throw failure(page, `No ${kind} "${title}" is listed on ${pathOf(page)}; it lists ${quoted(titles)}.`, { hint: `A filter of the page may hide it; the ${kind}s come from the server's configuration.` });
  }
  return found;
}

/** Open an accordion item (a closed one is clicked; an open one is left as it is) and return it, open. */
async function openItem(page, title, kind, world) {
  const item = await accordionItem(page, title, kind, world);
  if (!item.open) {
    await page.locator('main [data-accordion-control]').nth(item.index).click();
    const opened = await until(async () => {
      const i = (await accordionItems(page)).find((x) => same(x.title, title));
      return i && i.open && i.panel.trim() ? i : null;
    }, wait(world));
    if (!opened) throw failure(page, `The ${kind} "${title}" did not open.`, { hint: 'Its control should turn aria-expanded="true" and show its panel.' });
    return opened;
  }
  return item;
}

/**
 * The cards of the alerts and rules pages: a rule group's card holds its name and file (two paragraphs) and the
 * accordion of its rules. Returns each group with its name, file, the text of its header (the badges) and the titles
 * of its rules.
 */
async function ruleGroups(page) {
  return page.evaluate(() => {
    const out = [];
    for (const acc of document.querySelectorAll('main [data-accordion="true"]')) {
      // The card of a group: the nearest ancestor with paragraphs of its own (the group's name and file) outside the
      // accordion; its header is the child that holds them.
      let card = acc.parentElement;
      let own = [];
      while (card && card.tagName !== 'MAIN') {
        own = [...card.querySelectorAll('p')].filter((p) => !p.closest('[data-accordion="true"]'));
        if (own.length) break;
        card = card.parentElement;
      }
      let header = own.length ? own[0] : null;
      while (header && header.parentElement !== card) header = header.parentElement;
      const ps = own;
      out.push({
        name: ((ps[0] && ps[0].textContent) || '').trim(),
        file: ((ps[1] && ps[1].textContent) || '').trim(),
        header: ((header && header.innerText) || '').replace(/\s+/g, ' ').trim(),
        rules: [...acc.querySelectorAll('[data-accordion-control] p')].map((p) => p.textContent.trim()),
      });
    }
    return out;
  });
}

/** The rule group of the page with a name, or a failure that lists the groups there. */
async function ruleGroup(page, name, world) {
  const found = await until(async () => (await ruleGroups(page)).find((g) => same(g.name, name)), wait(world));
  if (!found) throw failure(page, `No rule group "${name}" is listed on ${pathOf(page)}; it lists ${quoted((await ruleGroups(page)).map((g) => g.name))}.`, { hint: 'The rule groups come from the rule files the configuration names (rule_files); a filter of the page may hide one.' });
  return found;
}

// ----- The tables of the status pages -----

/** The rows of every table of the main area, each as its cells' texts. */
async function tableRows(page) {
  return page.evaluate(() => [...document.querySelectorAll('main table tr')].map((tr) => [...tr.children].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim())));
}

/** The value of the row of a two-column table whose first cell is a name ("Version", "Number of Series"). */
async function rowValue(page, name, world) {
  const row = await until(async () => (await tableRows(page)).find((r) => r.length >= 2 && same(r[0], name)), wait(world));
  return row ? row[1] : undefined;
}

// ----- The server's HTTP API -----

/** The headers of a request to the server's API: basic auth when METRICS_USER and METRICS_PASSWORD are set. */
function apiHeaders() {
  const headers = { Accept: 'application/json' };
  if (process.env.METRICS_USER) {
    headers.Authorization = `Basic ${Buffer.from(`${process.env.METRICS_USER}:${process.env.METRICS_PASSWORD || ''}`).toString('base64')}`;
  }
  return headers;
}

/** A GET of the server's API (a path with its query), its answer as { status, body } (body: the JSON, or the text). */
async function api(world, path, params) {
  const { request } = require('playwright');
  const c = await request.newContext({ baseURL: base(world), ignoreHTTPSErrors: true });
  try {
    const r = await c.get(path, { params, failOnStatusCode: false, headers: apiHeaders(), timeout: wait(world, 'request') });
    const text = await r.text();
    let body;
    try { body = text ? JSON.parse(text) : {}; } catch (e) { body = text; }
    return { status: r.status(), body };
  } catch (e) {
    throw failure(world.page, `The metrics server's API did not answer at ${url(world, path)}: ${String(e.message || e).split('\n')[0]}`, { hint: 'Check LAUNCH_URL (worldParameters.launchUrl) and that the server runs.' });
  } finally {
    await c.dispose();
  }
}

/** The data of a successful answer of the API (status "success"), or a failure with the server's error. */
async function apiData(world, path, params) {
  const r = await api(world, path, params);
  if (r.status !== 200 || !r.body || r.body.status !== 'success') {
    const why = (r.body && r.body.error) || (typeof r.body === 'string' ? r.body.slice(0, 200) : '');
    throw failure(world.page, `The metrics server refused ${path} (${r.status}): ${why}`, { hint: 'Check the expression (the query page shows the same error) and the server\'s address.' });
  }
  return r.body.data;
}

/** An instant query through the API: the result as a list of { series, value } (a scalar is one item with no labels). */
async function instant(world, expression) {
  const data = await apiData(world, '/api/v1/query', { query: expression });
  if (data.resultType === 'scalar' || data.resultType === 'string') return [{ series: '', value: number(data.result[1]) }];
  if (data.resultType === 'vector') {
    return data.result.map((s) => ({ series: seriesText(s.metric), value: number((s.value || s.histogram || [])[1]) }));
  }
  // A range vector (an expression such as up[1m]): the last sample of each series.
  return data.result.map((s) => ({ series: seriesText(s.metric), value: number((s.values || [[0, 'NaN']]).slice(-1)[0][1]) }));
}

/** A series' labels written the way the UI writes them: name{a="1", b="2"}. */
function seriesText(metric) {
  const m = { ...(metric || {}) };
  const name = m.__name__ || '';
  delete m.__name__;
  const pairs = Object.keys(m).sort().map((k) => `${k}="${m[k]}"`);
  return pairs.length ? `${name}{${pairs.join(', ')}}` : (name || '{}');
}

module.exports = {
  WAIT, wait, STATUS_PAGES,
  failure, friendly, base, url, until, fold, holds, same, escaped, exactly, quoted, number,
  seriesKey, seriesMatches, seriesText,
  busy, ready, go, on, pathOf, mainText,
  accordionItems, accordionItem, openItem, ruleGroups, ruleGroup,
  tableRows, rowValue,
  api, apiData, instant,
};
