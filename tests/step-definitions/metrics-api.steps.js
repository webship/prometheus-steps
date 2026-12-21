'use strict';

// HTTP API step definitions: checks through the metrics server's own HTTP API (/api/v1/…), the way a monitoring
// check or a deploy pipeline asks it, without the web UI. An expression's value above, below or equal to a number;
// the series it returns; waiting until an expression's value crosses a number; the targets of a pool up or down; an
// alert's state; the server ready and healthy.
//
// The generic request steps of webship-js (send a GET request, the API response code, a JSON property) work against
// the same API; these steps add what a metrics check needs: the result of an expression, read as numbers.
// Requests use their own session; METRICS_USER and METRICS_PASSWORD add basic auth for a server behind a proxy.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./metrics-helpers');

/** Compare a value with a number: above, below, equal to, at least, at most. */
function compare(value, how, limit) {
  switch (how) {
    case 'above': return value > limit;
    case 'below': return value < limit;
    case 'at least': return value >= limit;
    case 'at most': return value <= limit;
    default: return value === limit;
  }
}

/** The result of an expression, or a failure when it returns nothing. */
async function results(world, expression) {
  const r = await h.instant(world, expression);
  if (!r.length) throw h.failure(world.page, `The expression ${expression} returns no data.`, { hint: 'No series matches it now; check its metric name and labels on the query page.' });
  return r;
}

/** A list of results for a message. */
function listed(r) {
  return r.slice(0, 6).map((x) => `${x.series || 'scalar'} = ${x.value}`).join(' | ');
}

/**
 * Assert the value of an expression, through the server's API: every series it returns must be above, below, equal
 * to, at least or at most the number. An expression that returns no data fails.
 *
 * Example #1: Then the expression "webship_test_queue_depth{job=\"webship-exporter\", queue=\"mail\"}" should be above 5
 * Example #2: Then the expression "webship_test_temperature_celsius{job=\"webship-exporter\"}" should be below 30
 * Example #3: Then the expression "count(up)" should be equal to 4
 * Example #4: Then the expression "up{job=\"self\"}" should be at least 1
 * Example #5: And the expression "sum(webship_test_queue_depth{job=\"webship-exporter\"})" should be at most 9
 *
 * Fails with: The expression webship_test_queue_depth{job="webship-exporter", queue="mail"} is not above 10: webship_test_queue_depth{…} = 7.
 * Hint: Every series the expression returns must match; narrow it with labels, or aggregate it (sum, max, count).
 */
Then(/^the expression "((?:[^"\\]|\\.)*)" should be (above|below|equal to|at least|at most) (-?\d+(?:\.\d+)?)$/, async function (raw, how, limit) {
  const expression = raw.replace(/\\"/g, '"');
  const r = await results(this, expression);
  const bad = r.filter((x) => !compare(x.value, how, Number(limit)));
  if (bad.length) throw h.failure(this.page, `The expression ${expression} is not ${how} ${limit}: ${listed(bad)}.`, { hint: 'Every series the expression returns must match; narrow it with labels, or aggregate it (sum, max, count).' });
});

/**
 * Assert how many series an expression returns, through the server's API, or that it returns none.
 *
 * Example #1: Then the expression "up" should return 4 series
 * Example #2: Then the expression "webship_test_queue_depth" should return at least 2 series
 * Example #3: Then the expression "up == 0" should return 1 series
 * Example #4: Then the expression "webship_test_queue_depth{queue=\"lost\"}" should return no series
 * Example #5: And the expression "webship_test_temperature_celsius" should return at most 2 series
 *
 * Fails with: The expression up returns 4 series, not 5.
 * Hint: The API answers the same as the query page's table view; compare them there.
 */
Then(/^the expression "((?:[^"\\]|\\.)*)" should return (?:(at least |at most )?(\d+)|no) series$/, async function (raw, bound, count) {
  const expression = raw.replace(/\\"/g, '"');
  const r = await h.instant(this, expression);
  const want = count === undefined ? 0 : Number(count);
  const b = (bound || '').trim();
  const ok = b === 'at least' ? r.length >= want : b === 'at most' ? r.length <= want : r.length === want;
  if (!ok) throw h.failure(this.page, `The expression ${expression} returns ${r.length} series, not ${b ? `${b} ` : ''}${count === undefined ? 'none' : want}.`, { found: listed(r) || 'no data', hint: 'The API answers the same as the query page\'s table view; compare them there.' });
});

/**
 * Assert that an expression returns a series with a label (name="value"), through the server's API.
 *
 * Example #1: Then the expression "webship_test_build_info" should return a series with the label "version=\"1.0.0\""
 * Example #2: Then the expression "up == 0" should return a series with the label "job=\"webship-missing\""
 * Example #3: Then the expression "up" should return a series with the label "job=\"self\""
 * Example #4: And the expression "webship_test_queue_depth" should return a series with the label "queue=\"reports\""
 * Example #5: And the expression "up" should return a series with the label "team=\"webship\""
 *
 * Fails with: No series of the expression up == 0 has the label job="self".
 * Hint: The labels of a series are written name="value"; check them on the query page.
 */
Then(/^the expression "((?:[^"\\]|\\.)*)" should return a series with the label "((?:[^"\\]|\\.)*)"$/, async function (raw, rawLabel) {
  const expression = raw.replace(/\\"/g, '"');
  const label = rawLabel.replace(/\\"/g, '"').replace(/\s*=\s*/, '=');
  const r = await results(this, expression);
  if (!r.some((x) => h.seriesMatches(x.series, `{${label}}`))) throw h.failure(this.page, `No series of the expression ${expression} has the label ${label}.`, { found: listed(r), hint: 'The labels of a series are written name="value"; check them on the query page.' });
});

/**
 * Wait until an expression's value is above, below or equal to a number (every series it returns), through the
 * server's API: for a rate that needs a few scrapes, or a value that changes. Within the step's time.
 *
 * Example #1: When I wait until the expression "job:webship_test_requests:rate1m{job=\"webship-exporter\"}" is above 0
 * Example #2: When I wait until the expression "count(up == 1)" is equal to 3
 * Example #3: And I wait until the expression "sum(rate(webship_test_requests_total[1m]))" is above 1
 * Example #4: When I wait until the expression "up{job=\"self\"}" is equal to 1
 * Example #5: And I wait until the expression "webship_test_queue_depth{job=\"webship-exporter\", queue=\"mail\"}" is at least 7
 *
 * Fails with: The expression count(up == 1) did not become equal to 4 in 30 s: {} = 3.
 * Hint: The server evaluates the expression on its last scrapes; a rate needs two of them in its window.
 */
When(/^I wait until the expression "((?:[^"\\]|\\.)*)" is (above|below|equal to|at least|at most) (-?\d+(?:\.\d+)?)$/, async function (raw, how, limit) {
  const expression = raw.replace(/\\"/g, '"');
  let last = [];
  const ok = await h.until(async () => {
    last = await h.instant(this, expression);
    return last.length && last.every((x) => compare(x.value, how, Number(limit)));
  }, h.wait(this, 'page'));
  if (!ok) throw h.failure(this.page, `The expression ${expression} did not become ${how} ${limit} in ${h.wait(this, 'page') / 1000} s: ${listed(last) || 'no data'}.`, { hint: 'The server evaluates the expression on its last scrapes; a rate needs two of them in its window.' });
});

/**
 * Assert how many targets of a scrape pool are up or down, through the server's API.
 *
 * Example #1: Then the pool "webship-exporter" should have 1 target up
 * Example #2: Then the pool "webship-missing" should have 1 target down
 * Example #3: And the pool "self" should have 0 targets down
 * Example #4: And the pool "webship-file" should have 1 target up
 * Example #5: And the pool "webship-missing" should have 0 targets up
 *
 * Fails with: The pool "webship-missing" has 0 targets up, not 1 (1 down).
 * Hint: The "Target health" page shows the same; a target's health is that of its last scrape.
 */
Then(/^the pool "([^"]*)" should have (\d+) targets? (up|down)$/, async function (pool, count, health) {
  const data = await h.apiData(this, '/api/v1/targets', { state: 'active' });
  const targets = (data.activeTargets || []).filter((t) => t.scrapePool === pool);
  if (!targets.length && !(data.activeTargets || []).some((t) => t.scrapePool === pool)) {
    const pools = [...new Set((data.activeTargets || []).map((t) => t.scrapePool))];
    if (Number(count) !== 0) throw h.failure(this.page, `The server has no scrape pool "${pool}"; it has ${h.quoted(pools)}.`, { hint: 'The scrape pools are the jobs of the configuration (job_name).' });
  }
  const up = targets.filter((t) => t.health === 'up').length;
  const down = targets.filter((t) => t.health === 'down').length;
  const n = health === 'up' ? up : down;
  if (n !== Number(count)) throw h.failure(this.page, `The pool "${pool}" has ${n} target${n === 1 ? '' : 's'} ${health}, not ${count} (${health === 'up' ? down : up} ${health === 'up' ? 'down' : 'up'}).`, { found: targets.map((t) => `${t.labels.instance} ${t.health}${t.lastError ? ` (${t.lastError})` : ''}`).join(' | '), hint: 'The "Target health" page shows the same; a target\'s health is that of its last scrape.' });
});

/**
 * Assert the state of an alert through the server's API (its alerting rule's state): firing, pending or inactive.
 *
 * Example #1: Then the server should report the alert "WebshipTestQueueTooLong" as firing
 * Example #2: Then the server should report the alert "WebshipTestQueueGrowing" as pending
 * Example #3: Then the server should report the alert "WebshipTestExporterDown" as inactive
 * Example #4: And the server should report the alert "WebshipTestTargetMissing" as firing
 * Example #5: And the server should report the alert "WebshipTestQueueGrowing" as pending
 *
 * Fails with: The server reports the alert "WebshipTestExporterDown" as inactive, not firing.
 * Hint: The alerts page shows the same; an alert waits as pending for its "for" time before it fires.
 */
Then(/^the server should report the alert "([^"]*)" as (firing|pending|inactive)$/, async function (name, state) {
  const data = await h.apiData(this, '/api/v1/rules', { type: 'alert' });
  const rules = (data.groups || []).flatMap((g) => g.rules || []);
  const rule = rules.find((r) => r.name === name);
  if (!rule) throw h.failure(this.page, `The server has no alert "${name}"; it has ${h.quoted(rules.map((r) => r.name))}.`, { hint: 'The alerts come from the rule files of the configuration.' });
  if (rule.state !== state) throw h.failure(this.page, `The server reports the alert "${name}" as ${rule.state}, not ${state}.`, { hint: 'The alerts page shows the same; an alert waits as pending for its "for" time before it fires.' });
});

/**
 * Assert that the metrics server is ready to serve queries (/-/ready) or healthy (/-/healthy): it answers 200.
 *
 * Example #1: Then the metrics server should be ready
 * Example #2: Then the metrics server should be healthy
 * Example #3: And the metrics server should be healthy
 * Example #4: Given the metrics server should be ready
 * Example #5: And the metrics server should be ready
 *
 * Fails with: The metrics server is not ready: /-/ready answered 503.
 * Hint: A server that has just started answers 503 until it has loaded its database.
 */
Then(/^the metrics server should be (ready|healthy)$/, async function (what) {
  const path = what === 'ready' ? '/-/ready' : '/-/healthy';
  const r = await h.api(this, path);
  if (r.status !== 200) throw h.failure(this.page, `The metrics server is not ${what}: ${path} answered ${r.status}.`, { hint: 'A server that has just started answers 503 until it has loaded its database.' });
});

/**
 * Assert that the configuration the server runs with loaded without an error (its last reload worked).
 *
 * Example #1: Then the configuration of the metrics server should have loaded
 * Example #2: And the configuration of the metrics server should have loaded
 * Example #3: Given the configuration of the metrics server should have loaded
 * Example #4: Then the configuration of the metrics server should have loaded
 * Example #5: But the configuration of the metrics server should have loaded
 *
 * Fails with: The last reload of the configuration of the metrics server failed.
 * Hint: The server keeps the configuration it last loaded; its log names the line of the error.
 */
Then('the configuration of the metrics server should have loaded', async function () {
  const data = await h.apiData(this, '/api/v1/status/runtimeinfo');
  if (!data.reloadConfigSuccess) throw h.failure(this.page, 'The last reload of the configuration of the metrics server failed.', { hint: 'The server keeps the configuration it last loaded; its log names the line of the error.' });
});
