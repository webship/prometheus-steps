'use strict';

// Query page step definitions: an expression typed and run, the table and the graph of its result, the time range of
// the graph, stacked or not, the series a query returns and their values, a query with no data and one the server
// refuses. The steps act on the first query panel of the page.
//
// The page writes its state in the address (g0.expr, g0.tab, g0.range_input, g0.display_mode). A query is run when
// the server's answer to it (/api/v1/query for the table, /api/v1/query_range for the graph) has come back and the
// panel shows its line "Load time: … Result series: n", "Empty query result", or an alert with the server's error.

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./metrics-helpers');

const QUERY_ANSWER = /\/api\/v1\/query(_range)?(\?|$)/;

/** The expression editor of the first panel (an editable code editor; the alerts page has read-only ones). */
function editor(page) {
  return page.locator('main .cm-content[role="textbox"][contenteditable="true"]').first();
}

/** The tab panel of the view the first query panel shows. */
function shownPanel(page) {
  return page.locator('main [role="tabpanel"]:visible').first();
}

/** Make sure the query page is shown. */
async function onQueryPage(world) {
  await h.on(world, '/query');
  const ok = await h.until(async () => editor(world.page).isVisible(), h.wait(world));
  if (!ok) throw h.failure(world.page, 'The query page shows no expression field.', { hint: 'The query page is at /query of the metrics server.' });
}

/** Run something (a click, a key) that sends the query, and wait for the server's answer and the panel's result. */
async function runAndWait(world, action) {
  const page = world.page;
  const answer = page.waitForResponse((r) => QUERY_ANSWER.test(r.url()), { timeout: h.wait(world, 'request') }).catch(() => null);
  await action();
  const r = await answer;
  if (!r) throw h.failure(page, 'The query was not sent: the server\'s query API was not called.', { hint: 'An empty expression is not sent; check the expression.' });
  await h.ready(page, h.wait(world, 'page'));
  const shown = await h.until(async () => {
    const text = await outcome(page);
    return text.kind ? text : null;
  }, h.wait(world));
  if (!shown) throw h.failure(page, 'The query panel showed no result after the server answered.', { hint: 'It shows "Result series: n", "Empty query result" or the server\'s error.' });
  return shown;
}

/**
 * What the shown view of the first panel tells: the result's series count (the table's "Result series: n", the
 * graph's legend lines), no data, or the server's error.
 */
async function outcome(page) {
  // One read of what is there now (allInnerTexts does not wait for an element): it runs inside a wait.
  const text = h.fold((await shownPanel(page).allInnerTexts())[0]);
  const alert = h.fold((await page.locator('main [role="alert"]').filter({ hasText: /error/i }).allInnerTexts())[0]);
  if (alert) return { kind: 'error', text: alert };
  if (/Empty query result/i.test(text)) return { kind: 'empty', count: 0, text };
  const m = text.match(/Result series:\s*(\d+)/i);
  if (m) return { kind: 'result', count: Number(m[1]), text };
  // The graph view has no count line: its legend has a line per series.
  const legend = await shownPanel(page).locator('.uplot .u-legend .u-series .u-label').count().catch(() => 0);
  if (legend) return { kind: 'result', count: legend, text };
  return { kind: '', text };
}

/** Type an expression into the editor (it replaces what is there). */
async function enterExpression(world, expression) {
  await onQueryPage(world);
  const e = editor(world.page);
  await e.click();
  await e.fill(expression);
  const typed = await h.until(async () => h.same(await e.innerText(), expression), h.wait(world));
  if (!typed) throw h.failure(world.page, `The expression field does not hold "${expression}".`, { found: h.fold(await e.innerText()), hint: 'The field is a code editor; it may complete names as it is typed.' });
}

/** The tab of a view ("Table", "Graph", "Explain") of the first panel. */
function viewTab(page, view) {
  return page.locator('main [role="tablist"]').first().getByRole('tab', { name: h.exactly(view) });
}

/** The series the shown view lists: the table's first column, or the graph legend's labels. */
async function listedSeries(page) {
  return page.evaluate(() => {
    const panel = [...document.querySelectorAll('main [role="tabpanel"]')].find((p) => p.offsetParent !== null);
    if (!panel) return { view: '', rows: [] };
    const legend = [...panel.querySelectorAll('.u-legend .u-series .u-label')].map((l) => l.textContent.trim()).filter(Boolean);
    if (panel.querySelector('.uplot')) return { view: 'graph', rows: legend.map((s) => ({ series: s, value: '' })) };
    const rows = [...panel.querySelectorAll('table tbody tr')].map((tr) => {
      const cells = [...tr.children].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim());
      return { series: cells[0] || '', value: cells[cells.length - 1] || '' };
    });
    return { view: 'table', rows };
  });
}

/** The row of the table view for a series (every label it names must match), or a failure listing the series shown. */
async function tableRow(page, series, world) {
  const found = await h.until(async () => {
    const l = await listedSeries(page);
    return l.view === 'table' ? l.rows.find((r) => h.seriesMatches(r.series, series)) : null;
  }, h.wait(world));
  if (!found) {
    const l = await listedSeries(page);
    if (l.view !== 'table') throw h.friendly({ message: 'The values of the series are read from the table view, and the query shows another view.', hint: 'Show it first: When I show the "Table" view of the query' });
    throw h.failure(page, `The table of the query lists no series ${series}.`, { found: l.rows.map((r) => r.series).slice(0, 8).join(' | ') || 'no rows', hint: 'A series is written name{label="value", ...}; the labels it names must all match, in any order.' });
  }
  return found;
}

/** The range input of the graph view, or a friendly error when the graph is not shown. */
async function rangeInput(page) {
  const input = shownPanel(page).getByRole('textbox', { name: 'Range' });
  if (!(await input.isVisible().catch(() => false))) {
    throw h.friendly({ message: 'The time range belongs to the graph view, and the query shows another view.', hint: 'Show it first: When I show the "Graph" view of the query' });
  }
  return input;
}

/** The value of a parameter of the first panel in the page's address (g0.<name>). */
function addressParam(page, name) {
  try { return new URL(page.url()).searchParams.get(`g0.${name}`); } catch (e) { return null; }
}

/**
 * Open the query page.
 *
 * Example #1: Given I am on the query page
 * Example #2: When I go to the query page
 * Example #3: Given I go to the query page
 * Example #4: When I go to the query page
 * Example #5: And I go to the query page
 *
 * Fails with: The query page shows no expression field.
 * Hint: The query page is at /query of the metrics server.
 */
Given(/^I (?:am on|go to) the query page$/, async function () {
  await h.go(this, '/query');
  await onQueryPage(this);
});

/**
 * Open the query page with an expression in its address (as a shared link does) and wait for its table.
 *
 * Example #1: Given I open the query page with the expression "up"
 * Example #2: When I open the query page with the expression "webship_test_queue_depth"
 * Example #3: Given I open the query page with the expression "sum by (job) (up)"
 * Example #4: Given I open the query page with the expression "up == 0"
 * Example #5: And I open the query page with the expression "count(up)"
 *
 * Fails with: The query panel showed no result after the server answered.
 * Hint: It shows "Result series: n", "Empty query result" or the server's error.
 */
Given(/^I open the query page with the expression "((?:[^"\\]|\\.)*)"$/, async function (raw) {
  const expression = raw.replace(/\\"/g, '"');
  const path = `/query?g0.expr=${encodeURIComponent(expression)}&g0.tab=table`;
  await runAndWait(this, () => h.go(this, path));
});

/**
 * Type an expression into the expression field, without running it.
 *
 * Example #1: When I enter the expression "up"
 * Example #2: And I enter the expression "webship_test_queue_depth > 5"
 * Example #3: When I enter the expression "rate(webship_test_requests_total[1m])"
 * Example #4: When I enter the expression "sum by (job) (up)"
 * Example #5: And I enter the expression "webship_test_temperature_celsius{room=\"lab\"}"
 *
 * Fails with: The expression field does not hold "up".
 * Hint: The field is a code editor; it may complete names as it is typed.
 */
When(/^I enter the expression "((?:[^"\\]|\\.)*)"$/, async function (raw) {
  const expression = raw.replace(/\\"/g, '"');
  await enterExpression(this, expression);
});

/**
 * Type an expression and run it (the "Execute" button), then wait for the result.
 *
 * Example #1: When I run the expression "up"
 * Example #2: When I run the expression "webship_test_queue_depth"
 * Example #3: And I run the expression "sum by (job) (up)"
 * Example #4: When I run the expression "webship_test_temperature_celsius{room=\"lab\"}"
 * Example #5: And I run the expression "count by (job) (up)"
 *
 * Fails with: The query was not sent: the server's query API was not called.
 * Hint: An empty expression is not sent; check the expression.
 */
When(/^I run the expression "((?:[^"\\]|\\.)*)"$/, async function (raw) {
  const expression = raw.replace(/\\"/g, '"');
  await enterExpression(this, expression);
  await runAndWait(this, () => this.page.getByRole('button', { name: 'Execute', exact: true }).first().click());
});

/**
 * Run the expression the field holds (the "Execute" button, or Enter in the field), then wait for the result.
 *
 * Example #1: When I run the query
 * Example #2: And I run the query with the Enter key
 * Example #3: Then I run the query
 * Example #4: When I run the query with the Enter key
 * Example #5: And I run the query
 *
 * Fails with: The query was not sent: the server's query API was not called.
 * Hint: An empty expression is not sent; check the expression.
 */
When(/^I run the query( with the Enter key)?$/, async function (enter) {
  await onQueryPage(this);
  if (enter) await runAndWait(this, async () => { await editor(this.page).click(); await this.page.keyboard.press('Enter'); });
  else await runAndWait(this, () => this.page.getByRole('button', { name: 'Execute', exact: true }).first().click());
});

/**
 * Show a view of the query: "Table", "Graph" or "Explain". The graph fetches its range and is waited for.
 *
 * Example #1: When I show the "Graph" view of the query
 * Example #2: And I show the "Table" view of the query
 * Example #3: When I show the "Explain" view of the query
 * Example #4: When I show the "Table" view of the query
 * Example #5: And I show the "Graph" view of the query
 *
 * Fails with: The query shows no "Chart" view; it has "Table", "Graph" and "Explain".
 * Hint: The views are the tabs above the result.
 */
When('I show the {string} view of the query', async function (view) {
  await onQueryPage(this);
  const page = this.page;
  const tab = viewTab(page, view);
  if (!(await tab.count())) {
    const names = await page.locator('main [role="tablist"]').first().getByRole('tab').allInnerTexts();
    throw h.failure(page, `The query shows no "${view}" view; it has ${h.quoted(names)}.`, { hint: 'The views are the tabs above the result.' });
  }
  if ((await tab.getAttribute('aria-selected')) === 'true') return;
  const expression = h.fold(await editor(page).innerText());
  if (/^graph$/i.test(view) && expression && addressParam(page, 'expr')) await runAndWait(this, () => tab.click());
  else await tab.click();
  const shown = await h.until(async () => (await tab.getAttribute('aria-selected')) === 'true', h.wait(this));
  if (!shown) throw h.failure(page, `The "${view}" view of the query did not open.`, { hint: 'Its tab should turn aria-selected="true".' });
  await h.ready(page, h.wait(this, 'page'));
});

/**
 * Assert the view of the query that is shown.
 *
 * Example #1: Then the "Graph" view of the query should be shown
 * Example #2: Then the "Table" view of the query should be shown
 * Example #3: Then the "Explain" view of the query should be shown
 * Example #4: And the "Table" view of the query should be shown
 * Example #5: And the "Graph" view of the query should be shown
 *
 * Fails with: The "Graph" view of the query is not shown; "Table" is.
 * Hint: Show it with: When I show the "Graph" view of the query
 */
Then('the {string} view of the query should be shown', async function (view) {
  await onQueryPage(this);
  const page = this.page;
  const ok = await h.until(async () => (await viewTab(page, view).getAttribute('aria-selected').catch(() => null)) === 'true', h.wait(this));
  if (!ok) {
    const selected = await page.locator('main [role="tablist"]').first().locator('[role="tab"][aria-selected="true"]').innerText().catch(() => '');
    throw h.failure(page, `The "${view}" view of the query is not shown; "${h.fold(selected)}" is.`, { hint: `Show it with: When I show the "${view}" view of the query` });
  }
});

/**
 * Assert how many series the query returned (the panel's "Result series: n").
 *
 * Example #1: Then the query should return 2 series
 * Example #2: Then the query should return at least 3 series
 * Example #3: And the query should return at most 4 series
 * Example #4: Then the query should return 1 series
 * Example #5: Then the query should return 0 series
 *
 * Fails with: The query returned 4 series, not 2.
 * Hint: The panel shows "Result series: n" under the expression; run the query first.
 */
Then(/^the query should return (at least |at most )?(\d+) series$/, async function (bound, count) {
  const want = Number(count);
  const page = this.page;
  const o = await h.until(async () => { const x = await outcome(page); return x.kind ? x : null; }, h.wait(this));
  if (!o) throw h.friendly({ message: 'The query panel shows no result yet.', hint: 'Run a query first: When I run the expression "up"' });
  if (o.kind === 'error') throw h.failure(page, `The query failed instead of returning series: ${o.text}`, { hint: 'Check the expression.' });
  const b = (bound || '').trim();
  const ok = b === 'at least' ? o.count >= want : b === 'at most' ? o.count <= want : o.count === want;
  if (!ok) throw h.failure(page, `The query returned ${o.count} series, not ${b ? `${b} ` : ''}${want}.`, { hint: 'The panel shows "Result series: n" under the expression; run the query first.' });
});

/**
 * Assert that the query returned no data (the panel's "Empty query result").
 *
 * Example #1: Then the query should return no data
 * Example #2: And the query should return no data
 * Example #3: Then the query should return no data
 * Example #4: And the query should return no data
 * Example #5: But the query should return no data
 *
 * Fails with: The query returned 4 series, not no data.
 * Hint: An expression with no matching series shows "Empty query result".
 */
Then('the query should return no data', async function () {
  const page = this.page;
  const o = await h.until(async () => { const x = await outcome(page); return x.kind ? x : null; }, h.wait(this));
  if (!o) throw h.friendly({ message: 'The query panel shows no result yet.', hint: 'Run a query first: When I run the expression "up"' });
  if (o.kind !== 'empty') throw h.failure(page, `The query returned ${o.kind === 'error' ? `an error (${o.text})` : `${o.count} series`}, not no data.`, { hint: 'An expression with no matching series shows "Empty query result".' });
});

/**
 * Assert that the server refused the query, with its error text.
 *
 * Example #1: Then the query should fail with "parse error"
 * Example #2: Then the query should fail with "unclosed left parenthesis"
 * Example #3: And the query should fail with "Error executing query"
 * Example #4: Then the query should fail with "bad_data"
 * Example #5: And the query should fail with "parse error"
 *
 * Fails with: The query did not fail: it returned 4 series.
 * Hint: A query that fails shows an alert "Error executing query" with the server's error.
 */
Then('the query should fail with {string}', async function (text) {
  const page = this.page;
  const o = await h.until(async () => { const x = await outcome(page); return x.kind ? x : null; }, h.wait(this));
  if (!o) throw h.friendly({ message: 'The query panel shows no result yet.', hint: 'Run a query first: When I run the expression "sum(up"' });
  if (o.kind !== 'error') throw h.failure(page, `The query did not fail: it returned ${o.kind === 'empty' ? 'no data' : `${o.count} series`}.`, { hint: 'A query that fails shows an alert "Error executing query" with the server\'s error.' });
  if (!h.holds(o.text, text)) throw h.failure(page, `The query failed with another error than "${text}".`, { found: o.text, hint: 'The alert holds the server\'s own error text.' });
});

/**
 * Assert that the result of the query lists a series, or does not: in the table view its first column, in the graph
 * view its legend. A series is written name{label="value", ...}; the labels it names must all match, in any order
 * (a label it does not name may be there too).
 *
 * Example #1: Then the query result should list the series "webship_test_queue_depth{queue=\"mail\"}"
 * Example #2: Then the query result should list the series "up{job=\"self\"}"
 * Example #3: And the query result should not list the series "up{job=\"nowhere\"}"
 * Example #4: Then the query result should list the series "{job=\"webship-missing\"}"
 * Example #5: Then the query result should list the series "webship_test_queue_depth{queue=\"reports\", job=\"webship-exporter\"}"
 *
 * Fails with: The query result lists no series webship_test_queue_depth{queue="lost"}.
 * Hint: A series is written name{label="value", ...}; the labels it names must all match, in any order.
 */
Then(/^the query result should( not)? list the series "((?:[^"\\]|\\.)*)"$/, async function (not, raw) {
  const series = raw.replace(/\\"/g, '"');
  const page = this.page;
  const find = async () => (await listedSeries(page)).rows.find((r) => h.seriesMatches(r.series, series));
  if (not) {
    const found = await find();
    if (found) throw h.failure(page, `The query result lists the series ${series}.`, { found: found.series, hint: 'Check the expression and the labels it selects.' });
    return;
  }
  const found = await h.until(find, h.wait(this));
  if (!found) {
    const l = await listedSeries(page);
    throw h.failure(page, `The query result lists no series ${series}.`, { found: l.rows.map((r) => r.series).slice(0, 8).join(' | ') || 'no rows', hint: 'A series is written name{label="value", ...}; the labels it names must all match, in any order.' });
  }
});

/**
 * Assert the value the table view shows for a series.
 *
 * Example #1: Then the series "webship_test_queue_depth{queue=\"mail\", job=\"webship-exporter\"}" should show the value "7"
 * Example #2: Then the series "webship_test_temperature_celsius{job=\"webship-exporter\"}" should show the value "21.5"
 * Example #3: And the series "up{job=\"webship-missing\"}" should show the value "0"
 * Example #4: Then the series "up{job=\"self\"}" should show the value "1"
 * Example #5: And the series "webship_test_build_info{version=\"1.0.0\"}" should show the value "1"
 *
 * Fails with: The series webship_test_queue_depth{queue="mail", job="webship-exporter"} shows the value 7, not 9.
 * Hint: The table view shows the value at the evaluation time; run the query first.
 */
Then(/^the series "((?:[^"\\]|\\.)*)" should show the value "([^"]*)"$/, async function (raw, value) {
  const series = raw.replace(/\\"/g, '"');
  const row = await tableRow(this.page, series, this);
  const same = h.same(row.value, value) || (!Number.isNaN(h.number(value)) && h.number(row.value) === h.number(value));
  if (!same) throw h.failure(this.page, `The series ${series} shows the value ${row.value}, not ${value}.`, { found: row.series, hint: 'The table view shows the value at the evaluation time; run the query first.' });
});

/**
 * Assert that the value the table view shows for a series is above or below a number.
 *
 * Example #1: Then the series "webship_test_queue_depth{queue=\"mail\", job=\"webship-exporter\"}" should show a value above 5
 * Example #2: Then the series "webship_test_temperature_celsius{job=\"webship-exporter\"}" should show a value below 30
 * Example #3: And the series "up{job=\"self\"}" should show a value above 0.5
 * Example #4: Then the series "up{job=\"webship-missing\"}" should show a value below 1
 * Example #5: And the series "webship_test_queue_depth{queue=\"reports\", job=\"webship-exporter\"}" should show a value above 1
 *
 * Fails with: The series webship_test_queue_depth{queue="mail", job="webship-exporter"} shows the value 7, which is not above 10.
 * Hint: The table view shows the value at the evaluation time; run the query first.
 */
Then(/^the series "((?:[^"\\]|\\.)*)" should show a value (above|below) (-?\d+(?:\.\d+)?)$/, async function (raw, side, limit) {
  const series = raw.replace(/\\"/g, '"');
  const row = await tableRow(this.page, series, this);
  const v = h.number(row.value);
  const ok = side === 'above' ? v > Number(limit) : v < Number(limit);
  if (!ok) throw h.failure(this.page, `The series ${series} shows the value ${row.value}, which is not ${side} ${limit}.`, { found: row.series, hint: 'The table view shows the value at the evaluation time; run the query first.' });
});

/**
 * Set the time range of the graph ("5m", "1h", "1d", "2w"): typed into the "Range" field, applied with Enter.
 *
 * Example #1: When I set the graph range to "15m"
 * Example #2: When I set the graph range to "1d"
 * Example #3: And I set the graph range to "5m"
 * Example #4: When I set the graph range to "2h"
 * Example #5: And I set the graph range to "30m"
 *
 * Fails with: The time range of the graph is "1h", not "15m".
 * Hint: The "Range" field takes a duration such as 5m, 1h or 1d.
 */
When('I set the graph range to {string}', async function (range) {
  const page = this.page;
  const input = await rangeInput(page);
  await input.fill(range);
  await runAndWait(this, () => input.press('Enter'));
  const ok = await h.until(async () => addressParam(page, 'range_input') === range, h.wait(this));
  if (!ok) throw h.failure(page, `The time range of the graph is "${addressParam(page, 'range_input')}", not "${range}".`, { hint: 'The "Range" field takes a duration such as 5m, 1h or 1d.' });
});

/**
 * Widen or narrow the time range of the graph one step (the buttons beside the "Range" field: 15m, 30m, 1h, 2h …).
 *
 * Example #1: When I widen the graph range
 * Example #2: When I narrow the graph range
 * Example #3: And I widen the graph range
 * Example #4: And I narrow the graph range
 * Example #5: Then I widen the graph range
 *
 * Fails with: The time range of the graph stayed "1h".
 * Hint: The buttons "Increase range" and "Decrease range" sit on both sides of the "Range" field.
 */
When(/^I (widen|narrow) the graph range$/, async function (how) {
  const page = this.page;
  const input = await rangeInput(page);
  const before = await input.inputValue();
  const button = shownPanel(page).getByRole('button', { name: how === 'widen' ? 'Increase range' : 'Decrease range' });
  await runAndWait(this, () => button.click());
  const ok = await h.until(async () => (await input.inputValue()) !== before, h.wait(this));
  if (!ok) throw h.failure(page, `The time range of the graph stayed "${before}".`, { hint: 'The buttons "Increase range" and "Decrease range" sit on both sides of the "Range" field.' });
});

/**
 * Assert the time range of the graph.
 *
 * Example #1: Then the graph range should be "30m"
 * Example #2: Then the graph range should be "1h"
 * Example #3: Then the graph range should be "15m"
 * Example #4: And the graph range should be "2h"
 * Example #5: And the graph range should be "1d"
 *
 * Fails with: The time range of the graph is "30m", not "2h".
 * Hint: The "Range" field of the graph view shows it, and the address keeps it (g0.range_input).
 */
Then('the graph range should be {string}', async function (range) {
  const page = this.page;
  const input = await rangeInput(page);
  const ok = await h.until(async () => (await input.inputValue()) === range, h.wait(this));
  if (!ok) throw h.failure(page, `The time range of the graph is "${await input.inputValue()}", not "${range}".`, { hint: 'The "Range" field of the graph view shows it, and the address keeps it (g0.range_input).' });
});

/**
 * Show the series of the graph stacked or unstacked (the switch beside the time range).
 *
 * Example #1: When I show the series stacked
 * Example #2: When I show the series unstacked
 * Example #3: And I show the series stacked
 * Example #4: And I show the series unstacked
 * Example #5: Then I show the series stacked
 *
 * Fails with: The graph did not switch to stacked.
 * Hint: The switch "Unstacked / Stacked" sits beside the time range of the graph view.
 */
When(/^I show the series (stacked|unstacked)$/, async function (mode) {
  const page = this.page;
  await rangeInput(page);
  await shownPanel(page).locator('label').filter({ hasText: h.exactly(mode) }).first().click();
  const want = mode === 'stacked' ? 'stacked' : 'lines';
  const ok = await h.until(async () => addressParam(page, 'display_mode') === want, h.wait(this));
  if (!ok) throw h.failure(page, `The graph did not switch to ${mode}.`, { hint: 'The switch "Unstacked / Stacked" sits beside the time range of the graph view.' });
  await h.ready(page, h.wait(this, 'page'));
});

/**
 * Assert whether the graph shows its series stacked or unstacked.
 *
 * Example #1: Then the series should be shown stacked
 * Example #2: Then the series should be shown unstacked
 * Example #3: And the series should be shown stacked
 * Example #4: And the series should be shown unstacked
 * Example #5: But the series should be shown stacked
 *
 * Fails with: The graph shows its series unstacked, not stacked.
 * Hint: The switch "Unstacked / Stacked" of the graph view sets it.
 */
Then(/^the series should be shown (stacked|unstacked)$/, async function (mode) {
  const page = this.page;
  await rangeInput(page);
  const checked = await shownPanel(page).locator('input[type="radio"]:checked').getAttribute('value').catch(() => '');
  const shown = checked === 'stacked' ? 'stacked' : 'unstacked';
  if (shown !== mode) throw h.failure(page, `The graph shows its series ${shown}, not ${mode}.`, { hint: 'The switch "Unstacked / Stacked" of the graph view sets it.' });
});

/**
 * Assert how many series the graph draws (the lines of its legend).
 *
 * Example #1: Then the graph should draw 2 series
 * Example #2: Then the graph should draw 4 series
 * Example #3: Then the graph should draw 1 series
 * Example #4: And the graph should draw 4 series
 * Example #5: And the graph should draw 3 series
 *
 * Fails with: The graph draws 4 series, not 2.
 * Hint: Each series of the graph has a line in the legend under it; show the "Graph" view first.
 */
Then('the graph should draw {int} series', async function (count) {
  const page = this.page;
  await rangeInput(page);
  const ok = await h.until(async () => (await listedSeries(page)).rows.length === count, h.wait(this));
  if (!ok) throw h.failure(page, `The graph draws ${(await listedSeries(page)).rows.length} series, not ${count}.`, { hint: 'Each series of the graph has a line in the legend under it; show the "Graph" view first.' });
});

/**
 * Assert the expression the link of the query keeps in its address (the page can be shared by its link).
 *
 * Example #1: Then the link of the query should hold the expression "up"
 * Example #2: And the link of the query should hold the expression "webship_test_queue_depth"
 * Example #3: Then the link of the query should hold the expression "count(up)"
 * Example #4: And the link of the query should hold the expression "up == 0"
 * Example #5: And the link of the query should hold the expression "webship_test_temperature_celsius"
 *
 * Fails with: The link of the query holds the expression "up", not "webship_test_queue_depth".
 * Hint: The address keeps the expression of the first panel as g0.expr once the query has run.
 */
Then(/^the link of the query should hold the expression "((?:[^"\\]|\\.)*)"$/, async function (raw) {
  const expression = raw.replace(/\\"/g, '"');
  const page = this.page;
  const ok = await h.until(async () => addressParam(page, 'expr') === expression, h.wait(this));
  if (!ok) throw h.failure(page, `The link of the query holds the expression "${addressParam(page, 'expr') || ''}", not "${expression}".`, { hint: 'The address keeps the expression of the first panel as g0.expr once the query has run.' });
});
