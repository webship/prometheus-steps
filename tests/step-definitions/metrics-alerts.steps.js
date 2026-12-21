'use strict';

// Alerts page step definitions: the alerting rules by rule group, each alert's state (firing, pending, inactive), the
// filters by state and by text, and an alert's details (its expression, labels, summary and active instances).
//
// The page lists a card per rule group (its name, its file and a badge per state: "firing (2)", "pending (1)",
// "inactive (1)") and in it an accordion of its alerting rules. A rule's control shows its name and a badge with its
// state and the number of its active instances ("firing (1)"); an inactive rule has no badge. An opened rule shows its
// expression, labels, annotations and a table of its instances (Alert labels, State, Active Since, Value). The filters
// write themselves in the address (?state=pending, ?search=…).

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./metrics-helpers');

const STATES = ['firing', 'pending', 'inactive'];

/** The state an alerting rule shows: the badge of its control ("firing (1)"), or inactive when it has none. */
function stateOf(item) {
  const m = item.control.toLowerCase().match(/\b(firing|pending|inactive|unknown)\s*\((\d+)\)/);
  return m ? { state: m[1], count: Number(m[2]) } : { state: 'inactive', count: 0 };
}

/** Make sure the alerts page is shown. */
async function onAlerts(world) {
  await h.on(world, '/alerts');
}

/**
 * Open the alerts page.
 *
 * Example #1: Given I am on the alerts page
 * Example #2: When I go to the alerts page
 * Example #3: When I go to the alerts page
 * Example #4: And I go to the alerts page
 * Example #5: Given I am on the alerts page
 *
 * Fails with: The metrics server answered 404 at https://example.org/alerts.
 * Hint: Check the address: the web UI lives at the root of the server.
 */
Given(/^I (?:am on|go to) the alerts page$/, async function () {
  await h.go(this, '/alerts');
});

/**
 * Assert the state of an alert on the alerts page: firing, pending (its condition holds, its "for" time has not
 * passed) or inactive.
 *
 * Example #1: Then the alert "WebshipTestQueueTooLong" should be firing
 * Example #2: Then the alert "WebshipTestQueueGrowing" should be pending
 * Example #3: Then the alert "WebshipTestExporterDown" should be inactive
 * Example #4: And the alert "WebshipTestTargetMissing" should be firing
 * Example #5: But the alert "WebshipTestQueueGrowing" should be pending
 *
 * Fails with: The alert "WebshipTestExporterDown" is inactive, not firing.
 * Hint: The badge beside an alert's name shows its state; an inactive alert has none.
 */
Then(/^the alert "([^"]*)" should be (firing|pending|inactive)$/, async function (name, state) {
  await onAlerts(this);
  const item = await h.accordionItem(this.page, name, 'alert', this);
  const s = stateOf(item);
  if (s.state !== state) throw h.failure(this.page, `The alert "${name}" is ${s.state}, not ${state}.`, { found: item.control, hint: 'The badge beside an alert\'s name shows its state; an inactive alert has none.' });
});

/**
 * Assert how many active instances an alert has (the number in its badge: one per series its expression returns).
 *
 * Example #1: Then the alert "WebshipTestQueueTooLong" should have 1 active instance
 * Example #2: Then the alert "WebshipTestExporterDown" should have 0 active instances
 * Example #3: Then the alert "WebshipTestTargetMissing" should have 1 active instance
 * Example #4: And the alert "WebshipTestQueueGrowing" should have 1 active instance
 * Example #5: And the alert "WebshipTestExporterDown" should have 0 active instances
 *
 * Fails with: The alert "WebshipTestQueueTooLong" has 1 active instance, not 2.
 * Hint: An alert has an instance per series its expression returns; the badge counts them.
 */
Then(/^the alert "([^"]*)" should have (\d+) active instances?$/, async function (name, count) {
  await onAlerts(this);
  const item = await h.accordionItem(this.page, name, 'alert', this);
  const s = stateOf(item);
  if (s.count !== Number(count)) throw h.failure(this.page, `The alert "${name}" has ${s.count} active instance${s.count === 1 ? '' : 's'}, not ${count}.`, { found: item.control, hint: 'An alert has an instance per series its expression returns; the badge counts them.' });
});

/**
 * Assert how many alerts of a rule group are in a state (the badges of the group's card).
 *
 * Example #1: Then the rule group "webship-test-alerts" should count 2 firing alerts
 * Example #2: Then the rule group "webship-test-alerts" should count 1 pending alert
 * Example #3: And the rule group "webship-test-alerts" should count 1 inactive alert
 * Example #4: And the rule group "webship-test-alerts" should count 0 firing alerts
 * Example #5: And the rule group "webship-test-alerts" should count 0 pending alerts
 *
 * Fails with: The rule group "webship-test-alerts" counts 2 firing alerts, not 3.
 * Hint: The card of a rule group shows a badge per state with the number of its alerts in it.
 */
Then(/^the rule group "([^"]*)" should count (\d+) (firing|pending|inactive) alerts?$/, async function (name, count, state) {
  await onAlerts(this);
  const g = await h.ruleGroup(this.page, name, this);
  const m = g.header.toLowerCase().match(new RegExp(`\\b${state}\\s*\\((\\d+)\\)`));
  const n = m ? Number(m[1]) : 0;
  if (n !== Number(count)) throw h.failure(this.page, `The rule group "${name}" counts ${n} ${state} alert${n === 1 ? '' : 's'}, not ${count}.`, { found: g.header, hint: 'The card of a rule group shows a badge per state with the number of its alerts in it.' });
});

/**
 * Assert that an alert is listed on the alerts page, or is not (a filter may hide it).
 *
 * Example #1: Then the alert "WebshipTestQueueGrowing" should be listed
 * Example #2: Then the alert "WebshipTestQueueTooLong" should not be listed
 * Example #3: And the alert "WebshipTestTargetMissing" should be listed
 * Example #4: But the alert "WebshipTestExporterDown" should not be listed
 * Example #5: And the alert "WebshipTestQueueGrowing" should not be listed
 *
 * Fails with: The alert "WebshipTestQueueTooLong" is listed on /alerts.
 * Hint: The filters of the page (state, text) hide the alerts that do not match.
 */
Then(/^the alert "([^"]*)" should( not)? be listed$/, async function (name, not) {
  await onAlerts(this);
  const page = this.page;
  if (not) {
    const gone = await h.until(async () => !(await h.accordionItems(page)).some((i) => h.same(i.title, name)), h.wait(this));
    if (!gone) throw h.failure(page, `The alert "${name}" is listed on /alerts.`, { hint: 'The filters of the page (state, text) hide the alerts that do not match.' });
    return;
  }
  await h.accordionItem(page, name, 'alert', this);
});

/**
 * Filter the alerts by state: only the rule groups with alerts in that state are listed, and in them only those alerts.
 *
 * Example #1: When I filter the alerts by the state "pending"
 * Example #2: When I filter the alerts by the state "firing"
 * Example #3: And I filter the alerts by the state "inactive"
 * Example #4: When I filter the alerts by the state "unknown"
 * Example #5: And I filter the alerts by the state "pending"
 *
 * Fails with: The state filter of the alerts has no option "paused"; it has "inactive", "pending", "firing" and "unknown".
 * Hint: The field "Filter by rule group state" lists the states with their counts.
 */
When('I filter the alerts by the state {string}', async function (state) {
  await onAlerts(this);
  const page = this.page;
  await page.getByPlaceholder('Filter by rule group state').click();
  const option = page.getByRole('option', { name: new RegExp(`^\\s*${h.escaped(state)}\\s*\\(\\d+\\)\\s*$`, 'i') });
  if (!(await h.until(async () => (await option.count()) > 0, h.wait(this)))) {
    const names = await page.getByRole('option').allInnerTexts();
    await page.keyboard.press('Escape');
    throw h.failure(page, `The state filter of the alerts has no option "${state}"; it has ${h.quoted(names.map((n) => n.replace(/\s*\(\d+\)\s*$/, '')))}.`, { hint: 'The field "Filter by rule group state" lists the states with their counts.' });
  }
  await option.first().click();
  await page.keyboard.press('Escape');
  const ok = await h.until(async () => (new URL(page.url()).searchParams.get('state') || '').split(',').includes(state.toLowerCase()), h.wait(this));
  if (!ok) throw h.failure(page, `The alerts were not filtered by the state "${state}".`, { hint: 'The address keeps the state filter (?state=…).' });
  await h.ready(page, h.wait(this, 'page'));
});

/**
 * Filter the alerts by a text: an alert's name or labels.
 *
 * Example #1: When I filter the alerts by "QueueTooLong"
 * Example #2: When I filter the alerts by "severity=\"critical\""
 * Example #3: When I filter the alerts by "TargetMissing"
 * Example #4: And I filter the alerts by "severity=\"warning\""
 * Example #5: And I filter the alerts by "Webship"
 *
 * Fails with: The alerts page has no text filter.
 * Hint: The field "Filter by rule name or labels" sits beside the state filter.
 */
When(/^I filter the alerts by "((?:[^"\\]|\\.)*)"$/, async function (raw) {
  const text = raw.replace(/\\"/g, '"');
  await onAlerts(this);
  const page = this.page;
  const field = page.getByPlaceholder('Filter by rule name or labels');
  if (!(await field.isVisible().catch(() => false))) throw h.failure(page, 'The alerts page has no text filter.', { hint: 'The field "Filter by rule name or labels" sits beside the state filter.' });
  await field.fill(text);
  await h.until(async () => (new URL(page.url()).searchParams.get('search') || '') === text, h.wait(this));
  await h.ready(page, h.wait(this, 'page'));
});

/**
 * Open an alert on the alerts page, to show its expression, labels, summary and instances.
 *
 * Example #1: When I open the alert "WebshipTestQueueTooLong"
 * Example #2: And I open the alert "WebshipTestTargetMissing"
 * Example #3: When I open the alert "WebshipTestQueueGrowing"
 * Example #4: And I open the alert "WebshipTestExporterDown"
 * Example #5: When I open the alert "WebshipTestTargetMissing"
 *
 * Fails with: No alert "WebshipTestNothing" is listed on /alerts; it lists "WebshipTestQueueTooLong", …
 * Hint: A filter of the page may hide it; the alerts come from the server's configuration.
 */
When('I open the alert {string}', async function (name) {
  await onAlerts(this);
  await h.openItem(this.page, name, 'alert', this);
});

/** The opened alert's panel text, or a friendly error when it is closed. */
async function openedPanel(world, name) {
  await onAlerts(world);
  const item = await h.accordionItem(world.page, name, 'alert', world);
  if (!item.open) throw h.friendly({ message: `The alert "${name}" is closed, so its details are not shown.`, hint: `Open it first: When I open the alert "${name}"` });
  return item.panel;
}

/**
 * Assert a detail of an opened alert: a label (name="value"), its expression, or its summary (an annotation).
 *
 * Example #1: Then the alert "WebshipTestQueueTooLong" should have the label "severity=\"warning\""
 * Example #2: Then the alert "WebshipTestQueueTooLong" should have the expression "webship_test_queue_depth{job=\"webship-exporter\",queue=\"mail\"} > 5"
 * Example #3: Then the alert "WebshipTestQueueTooLong" should have the summary "The mail queue holds"
 * Example #4: And the alert "WebshipTestTargetMissing" should have the label "instance=\"127.0.0.1:9102\""
 * Example #5: And the alert "WebshipTestQueueGrowing" should have the summary "The reports queue holds"
 *
 * Fails with: The alert "WebshipTestQueueTooLong" has no label severity="critical".
 * Hint: Open the alert first; its labels show under its expression and in the table of its instances.
 */
Then(/^the alert "([^"]*)" should have the (label|expression|summary) "((?:[^"\\]|\\.)*)"$/, async function (name, what, raw) {
  const text = raw.replace(/\\"/g, '"');
  const page = this.page;
  const panel = await openedPanel(this, name);
  if (what === 'label') {
    const labels = await page.evaluate(() => [...document.querySelectorAll('main [role="region"]')].filter((r) => r.getAttribute('aria-hidden') !== 'true').flatMap((r) => [...r.querySelectorAll('span')].map((s) => s.textContent.trim())));
    if (!labels.some((l) => h.same(l, text))) throw h.failure(page, `The alert "${name}" has no label ${text}.`, { found: [...new Set(labels.filter((l) => /^[^=\s]+="/.test(l)))].join(' '), hint: 'Open the alert first; its labels show under its expression and in the table of its instances.' });
    return;
  }
  if (what === 'expression') {
    const expr = h.fold(panel.split('\n')[0]);
    if (!h.same(expr.replace(/\s+/g, ''), text.replace(/\s+/g, ''))) throw h.failure(page, `The alert "${name}" has the expression ${expr}, not ${text}.`, { hint: 'The expression is the first line of the opened alert, as the server keeps it.' });
    return;
  }
  const rows = await h.tableRows(page);
  const summary = rows.find((r) => r.length >= 2 && h.same(r[0], 'summary'));
  if (!summary || !h.holds(summary[1], text)) throw h.failure(page, `The alert "${name}" has no summary with "${text}".`, { found: summary ? summary[1] : 'no summary', hint: 'The summary is an annotation of the rule, shown in the table under its labels.' });
});
