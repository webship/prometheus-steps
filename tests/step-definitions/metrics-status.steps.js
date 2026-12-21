'use strict';

// Status step definitions: the Status menu and its pages. The targets and their health (up or down, the scrape error),
// the rule groups and the health of their rules, the service discovery (active and dropped targets, their labels),
// the database (TSDB) status, the runtime and build information, the command-line flags and the configuration.
//
// The targets and service discovery pages list a card (an accordion item) per scrape pool: its name, "n / m up"
// (targets) or "n / m" (service discovery), and a table of its targets. The rules page lists a card per rule group
// with its rules and their health ("OK", "error"). The other status pages are tables of a name and a value.

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./metrics-helpers');

/** The menu of the header that leads to the status pages (a button, or a link with the name of the page it shows). */
function statusMenu(page) {
  return page.locator('header [aria-haspopup="menu"]').first();
}

/** The rows of a scrape pool's table, each as its cells' texts (the open card's table). */
async function poolRows(page, pool, world) {
  const item = await h.openItem(page, pool, 'scrape pool', world);
  return page.evaluate((index) => {
    const control = document.querySelectorAll('main [data-accordion-control]')[index];
    const panel = control && document.getElementById(control.getAttribute('aria-controls'));
    if (!panel) return [];
    return [...panel.querySelectorAll('table tbody tr')].map((tr) => [...tr.children].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()));
  }, item.index);
}

/** The row of a scrape pool's table whose first cell holds a target's address ("127.0.0.1:9101", or the whole URL). */
async function targetRow(page, pool, target, world) {
  const rows = await poolRows(page, pool, world);
  const row = rows.find((r) => h.holds(r[0], target) || h.holds(r.join(' '), `__address__="${target}"`));
  if (!row) throw h.failure(page, `The scrape pool "${pool}" has no target "${target}".`, { found: rows.map((r) => r[0].split(' ')[0]).join(' | ') || 'no targets', hint: 'A target is named by its address (host:port) or its endpoint URL.' });
  return row;
}

/**
 * Open a page of the Status menu by its name in the menu.
 *
 * Example #1: When I choose "Target health" in the Status menu
 * Example #2: When I choose "Rule health" in the Status menu
 * Example #3: When I choose "Service discovery" in the Status menu
 * Example #4: When I choose "TSDB status" in the Status menu
 * Example #5: When I choose "Runtime & build information" in the Status menu
 * Example #6: When I choose "Command-line flags" in the Status menu
 * Example #7: When I choose "Configuration" in the Status menu
 * Example #8: When I choose "Alertmanager discovery" in the Status menu
 *
 * Fails with: The Status menu has no item "Targets"; it has "Target health", "Rule health", …
 * Hint: The Status menu sits in the header, beside "Query" and "Alerts".
 */
When('I choose {string} in the Status menu', async function (name) {
  const page = this.page;
  if (!page.url().startsWith(h.base(this))) await h.go(this, '/query');
  await statusMenu(page).click();
  const item = page.getByRole('menuitem', { name: h.exactly(name) });
  if (!(await h.until(async () => (await item.count()) > 0, h.wait(this)))) {
    const names = await page.getByRole('menuitem').allInnerTexts();
    await page.keyboard.press('Escape');
    throw h.failure(page, `The Status menu has no item "${name}"; it has ${h.quoted(names)}.`, { hint: 'The Status menu sits in the header, beside "Query" and "Alerts".' });
  }
  const href = await item.first().getAttribute('href');
  await item.first().click();
  if (href) {
    const ok = await h.until(async () => h.pathOf(page) === href.replace(/\/+$/, ''), h.wait(this));
    if (!ok) throw h.failure(page, `The page "${name}" did not open (${href}).`, { hint: 'A menu item is a link to its page.' });
  }
  await h.ready(page, h.wait(this, 'page'));
});

/**
 * Open a status page by its name in the Status menu, from its address.
 *
 * Example #1: Given I am on the "Target health" status page
 * Example #2: Given I am on the "Rule health" status page
 * Example #3: Given I am on the "TSDB status" status page
 * Example #4: Given I am on the "Configuration" status page
 * Example #5: And I am on the "Service discovery" status page
 *
 * Fails with: There is no status page "Targets"; the Status menu has "Target health", "Rule health", …
 * Hint: Use the name the Status menu shows.
 */
Given('I am on the {string} status page', async function (name) {
  const key = Object.keys(h.STATUS_PAGES).find((k) => h.same(k, name));
  if (!key) throw h.friendly({ message: `There is no status page "${name}"; the Status menu has ${h.quoted(Object.keys(h.STATUS_PAGES))}.`, hint: 'Use the name the Status menu shows.' });
  await h.go(this, h.STATUS_PAGES[key]);
});

/**
 * Assert the page of the Status menu that is shown (the header's menu names it).
 *
 * Example #1: Then the "Target health" status page should be shown
 * Example #2: Then the "Configuration" status page should be shown
 * Example #3: Then the "Rule health" status page should be shown
 * Example #4: And the "TSDB status" status page should be shown
 * Example #5: And the "Service discovery" status page should be shown
 *
 * Fails with: The "Rule health" status page is not shown: the page is /targets.
 * Hint: Each status page has its own address; the header's Status menu names the one shown.
 */
Then('the {string} status page should be shown', async function (name) {
  const page = this.page;
  const key = Object.keys(h.STATUS_PAGES).find((k) => h.same(k, name));
  if (!key) throw h.friendly({ message: `There is no status page "${name}"; the Status menu has ${h.quoted(Object.keys(h.STATUS_PAGES))}.`, hint: 'Use the name the Status menu shows.' });
  const ok = await h.until(async () => h.pathOf(page) === h.STATUS_PAGES[key] && h.holds(await statusMenu(page).innerText(), key), h.wait(this));
  if (!ok) throw h.failure(page, `The "${key}" status page is not shown: the page is ${h.pathOf(page)}.`, { hint: 'Each status page has its own address; the header\'s Status menu names the one shown.' });
});

/**
 * Assert the health of a target of a scrape pool on the "Target health" page: up or down.
 *
 * Example #1: Then the target "127.0.0.1:9101" of the pool "webship-exporter" should be up
 * Example #2: Then the target "127.0.0.1:9102" of the pool "webship-missing" should be down
 * Example #3: And the target "127.0.0.1:9090" of the pool "self" should be up
 * Example #4: And the target "127.0.0.1:9101" of the pool "webship-file" should be up
 * Example #5: But the target "127.0.0.1:9102" of the pool "webship-missing" should be down
 *
 * Fails with: The target "127.0.0.1:9102" of the pool "webship-missing" is down, not up.
 * Hint: The State column shows UP or DOWN after the target's last scrape.
 */
Then(/^the target "([^"]*)" of the pool "([^"]*)" should be (up|down)$/, async function (target, pool, health) {
  await h.on(this, '/targets');
  const row = await targetRow(this.page, pool, target, this);
  const state = (row.join(' ').match(/\b(UP|DOWN|UNKNOWN)\b/) || [null, 'unknown'])[1].toLowerCase();
  if (state !== health) throw h.failure(this.page, `The target "${target}" of the pool "${pool}" is ${state}, not ${health}.`, { found: row.join(' | ').slice(0, 300), hint: 'The State column shows UP or DOWN after the target\'s last scrape.' });
});

/**
 * Assert the scrape error a target shows (a target that is down shows why).
 *
 * Example #1: Then the target "127.0.0.1:9102" of the pool "webship-missing" should show the error "connection refused"
 * Example #2: Then the target "127.0.0.1:9102" of the pool "webship-missing" should show the error "Error scraping target"
 * Example #3: And the target "127.0.0.1:9102" of the pool "webship-missing" should show the error "dial tcp"
 * Example #4: But the target "127.0.0.1:9102" of the pool "webship-missing" should show the error "9102"
 * Example #5: Then the target "http://127.0.0.1:9102/metrics" of the pool "webship-missing" should show the error "refused"
 *
 * Fails with: The target "127.0.0.1:9101" of the pool "webship-exporter" shows no error "connection refused".
 * Hint: A target that is down shows "Error scraping target: …" under its row.
 */
Then('the target {string} of the pool {string} should show the error {string}', async function (target, pool, error) {
  await h.on(this, '/targets');
  await targetRow(this.page, pool, target, this);
  const item = await h.accordionItem(this.page, pool, 'scrape pool', this);
  if (!h.holds(item.panel, error)) throw h.failure(this.page, `The target "${target}" of the pool "${pool}" shows no error "${error}".`, { found: (item.panel.match(/Error scraping target[^\n]*/) || ['no error'])[0], hint: 'A target that is down shows "Error scraping target: …" under its row.' });
});

/**
 * Assert the count a scrape pool shows on the "Target health" page ("1 / 1 up") or on the "Service discovery" page
 * ("1 / 2": active of discovered).
 *
 * Example #1: Then the pool "webship-exporter" should show "1 / 1 up"
 * Example #2: Then the pool "webship-missing" should show "0 / 1 up"
 * Example #3: Then the pool "webship-exporter" should show "1 / 2"
 * Example #4: And the pool "self" should show "1 / 1 up"
 * Example #5: And the pool "webship-file" should show "1 / 1"
 *
 * Fails with: The pool "webship-missing" shows "0 / 1 up", not "1 / 1 up".
 * Hint: The card of a pool shows its count beside its name; open the "Target health" or "Service discovery" page first.
 */
Then('the pool {string} should show {string}', async function (pool, count) {
  const page = this.page;
  if (!['/targets', '/service-discovery'].includes(h.pathOf(page))) throw h.friendly({ message: 'The counts of the pools are on the "Target health" and "Service discovery" pages.', hint: 'Open one first: Given I am on the "Target health" status page' });
  const item = await h.accordionItem(page, pool, 'scrape pool', this);
  const found = (item.control.match(/\d+\s*\/\s*\d+(\s*up)?/i) || [''])[0];
  if (!h.same(found, count)) throw h.failure(page, `The pool "${pool}" shows "${h.fold(found)}", not "${count}".`, { hint: 'The card of a pool shows its count beside its name; open the "Target health" or "Service discovery" page first.' });
});

/**
 * Assert that a scrape pool is listed on the page, or is not (a filter may hide it).
 *
 * Example #1: Then the pool "webship-missing" should be listed
 * Example #2: Then the pool "self" should not be listed
 * Example #3: And the pool "webship-exporter" should be listed
 * Example #4: But the pool "webship-missing" should not be listed
 * Example #5: And the pool "webship-file" should be listed
 *
 * Fails with: The pool "self" is listed on /targets.
 * Hint: The filters of the page (pool, health, text) hide the pools that do not match.
 */
Then(/^the pool "([^"]*)" should( not)? be listed$/, async function (pool, not) {
  const page = this.page;
  if (not) {
    const gone = await h.until(async () => !(await h.accordionItems(page)).some((i) => h.same(i.title, pool)), h.wait(this));
    if (!gone) throw h.failure(page, `The pool "${pool}" is listed on ${h.pathOf(page)}.`, { hint: 'The filters of the page (pool, health, text) hide the pools that do not match.' });
    return;
  }
  await h.accordionItem(page, pool, 'scrape pool', this);
});

/**
 * Filter the targets by their health: up, down or unknown.
 *
 * Example #1: When I filter the targets by the health "down"
 * Example #2: When I filter the targets by the health "up"
 * Example #3: When I filter the targets by the health "unknown"
 * Example #4: And I filter the targets by the health "down"
 * Example #5: And I filter the targets by the health "up"
 *
 * Fails with: The health filter of the targets has no option "sick"; it has "unknown", "up" and "down".
 * Hint: The field "Filter by target health" sits above the pools.
 */
When('I filter the targets by the health {string}', async function (health) {
  await h.on(this, '/targets');
  const page = this.page;
  await page.getByPlaceholder('Filter by target health').click();
  const option = page.getByRole('option', { name: h.exactly(health) });
  if (!(await h.until(async () => (await option.count()) > 0, h.wait(this)))) {
    const names = await page.getByRole('option').allInnerTexts();
    await page.keyboard.press('Escape');
    throw h.failure(page, `The health filter of the targets has no option "${health}"; it has ${h.quoted(names)}.`, { hint: 'The field "Filter by target health" sits above the pools.' });
  }
  await option.first().click();
  await page.keyboard.press('Escape');
  await h.until(async () => (new URL(page.url()).searchParams.get('health') || '').includes(health.toLowerCase()), h.wait(this));
  await h.ready(page, h.wait(this, 'page'));
});

/**
 * Filter the targets, or the service discovery, by a text: an endpoint or a label.
 *
 * Example #1: When I filter the targets by "9102"
 * Example #2: When I filter the targets by "team=\"webship\""
 * Example #3: When I filter the targets by "webship-file"
 * Example #4: And I filter the targets by "env=\"test\""
 * Example #5: And I filter the targets by "127.0.0.1"
 *
 * Fails with: The page /rules has no text filter of targets.
 * Hint: The field "Filter by endpoint or labels" is on the "Target health" and "Service discovery" pages.
 */
When(/^I filter the targets by "((?:[^"\\]|\\.)*)"$/, async function (raw) {
  const text = raw.replace(/\\"/g, '"');
  const page = this.page;
  if (!['/targets', '/service-discovery'].includes(h.pathOf(page))) await h.go(this, '/targets');
  const field = page.getByPlaceholder(/Filter by (endpoint|labels)/i).first();
  if (!(await field.isVisible().catch(() => false))) throw h.failure(page, `The page ${h.pathOf(page)} has no text filter of targets.`, { hint: 'The field "Filter by endpoint or labels" is on the "Target health" and "Service discovery" pages.' });
  await field.fill(text);
  await h.until(async () => (new URL(page.url()).searchParams.get('search') || '') === text, h.wait(this));
  await h.ready(page, h.wait(this, 'page'));
});

/**
 * Assert a label of a target, as the "Target health" page shows it (its labels after relabelling), or as the
 * "Service discovery" page shows it (the labels discovered, and those after relabelling).
 *
 * Example #1: Then the target "127.0.0.1:9101" of the pool "webship-exporter" should have the label "team=\"webship\""
 * Example #2: Then the target "127.0.0.1:9101" of the pool "webship-file" should have the label "env=\"test\""
 * Example #3: Then the target "127.0.0.1:9101" of the pool "webship-file" should have the label "__meta_filepath=\"targets/webship-file.json\""
 * Example #4: And the target "127.0.0.1:9101" of the pool "webship-file" should have the label "source=\"file\""
 * Example #5: And the target "127.0.0.1:9090" of the pool "self" should have the label "job=\"self\""
 *
 * Fails with: The target "127.0.0.1:9101" of the pool "webship-exporter" has no label env="test".
 * Hint: The "Target health" page shows the labels after relabelling; the "Service discovery" page shows the discovered ones too.
 */
Then(/^the target "([^"]*)" of the pool "([^"]*)" should have the label "((?:[^"\\]|\\.)*)"$/, async function (target, pool, raw) {
  const label = raw.replace(/\\"/g, '"');
  const page = this.page;
  if (!['/targets', '/service-discovery'].includes(h.pathOf(page))) await h.go(this, '/targets');
  const row = await targetRow(page, pool, target, this);
  const cells = row.join(' ');
  if (!cells.replace(/\s+/g, '').includes(label.replace(/\s+/g, ''))) throw h.failure(page, `The target "${target}" of the pool "${pool}" has no label ${label}.`, { found: (cells.match(/[\w.]+="[^"]*"/g) || []).join(' ').slice(0, 300), hint: 'The "Target health" page shows the labels after relabelling; the "Service discovery" page shows the discovered ones too.' });
});

/**
 * Assert that the service discovery of a pool dropped a target (relabelling left it out), or kept it.
 *
 * Example #1: Then the pool "webship-exporter" should have dropped the target "127.0.0.1:9103"
 * Example #2: Then the pool "webship-exporter" should have kept the target "127.0.0.1:9101"
 * Example #3: And the pool "webship-file" should have kept the target "127.0.0.1:9101"
 * Example #4: And the pool "self" should have kept the target "127.0.0.1:9090"
 * Example #5: And the pool "webship-missing" should have kept the target "127.0.0.1:9102"
 *
 * Fails with: The pool "webship-exporter" kept the target "127.0.0.1:9103"; it was not dropped.
 * Hint: The "Service discovery" page marks a target that relabelling dropped as "dropped".
 */
Then(/^the pool "([^"]*)" should have (dropped|kept) the target "([^"]*)"$/, async function (pool, what, target) {
  await h.on(this, '/service-discovery');
  const row = await targetRow(this.page, pool, target, this);
  const dropped = /\bdropped\b/i.test(row.join(' '));
  if ((what === 'dropped') !== dropped) throw h.failure(this.page, `The pool "${pool}" ${dropped ? 'dropped' : 'kept'} the target "${target}"; it was not ${what}.`, { hint: 'The "Service discovery" page marks a target that relabelling dropped as "dropped".' });
});

/**
 * Assert the rules of a rule group on the "Rule health" page, and the file it comes from.
 *
 * Example #1: Then the rule group "webship-test-alerts" should hold 4 rules
 * Example #2: Then the rule group "webship-test-records" should hold 1 rule
 * Example #3: And the rule group "webship-test-alerts" should hold 4 rules
 * Example #4: And the rule group "webship-test-records" should hold 1 rule
 * Example #5: Then the rule group "webship-test-records" should hold 1 rule
 *
 * Fails with: The rule group "webship-test-records" holds 1 rule, not 2.
 * Hint: The rules of a group come from its rule file; the card lists them.
 */
Then(/^the rule group "([^"]*)" should hold (\d+) rules?$/, async function (name, count) {
  await h.on(this, '/rules');
  const g = await h.ruleGroup(this.page, name, this);
  if (g.rules.length !== Number(count)) throw h.failure(this.page, `The rule group "${name}" holds ${g.rules.length} rule${g.rules.length === 1 ? '' : 's'}, not ${count}.`, { found: g.rules.join(', '), hint: 'The rules of a group come from its rule file; the card lists them.' });
});

/**
 * Assert the file a rule group comes from (on the alerts or the "Rule health" page).
 *
 * Example #1: Then the rule group "webship-test-alerts" should come from the file "rules/webship-test.rules.yml"
 * Example #2: Then the rule group "webship-test-records" should come from the file "webship-test.rules.yml"
 * Example #3: And the rule group "webship-test-records" should come from the file "rules/"
 * Example #4: And the rule group "webship-test-alerts" should come from the file ".rules.yml"
 * Example #5: And the rule group "webship-test-records" should come from the file "rules/webship-test.rules.yml"
 *
 * Fails with: The rule group "webship-test-alerts" comes from "rules/webship-test.rules.yml", not "alerts.yml".
 * Hint: The card of a group shows its file under its name; a part of the path is enough.
 */
Then('the rule group {string} should come from the file {string}', async function (name, file) {
  if (!['/rules', '/alerts'].includes(h.pathOf(this.page))) await h.go(this, '/rules');
  const g = await h.ruleGroup(this.page, name, this);
  if (!h.holds(g.file, file)) throw h.failure(this.page, `The rule group "${name}" comes from "${g.file}", not "${file}".`, { hint: 'The card of a group shows its file under its name; a part of the path is enough.' });
});

/**
 * Assert the health of a rule on the "Rule health" page: "OK", "error" or "unknown".
 *
 * Example #1: Then the rule "WebshipTestQueueTooLong" should be healthy
 * Example #2: Then the rule "job:webship_test_requests:rate1m" should be healthy
 * Example #3: And the rule "WebshipTestQueueGrowing" should be healthy
 * Example #4: And the rule "WebshipTestExporterDown" should be healthy
 * Example #5: And the rule "WebshipTestTargetMissing" should be healthy
 *
 * Fails with: The rule "job:webship_test_requests:rate1m" is not healthy: its badge says "error".
 * Hint: The "Rule health" page shows OK for a rule whose last evaluation worked, and the error otherwise.
 */
Then(/^the rule "([^"]*)" should be (healthy|failing)$/, async function (name, want) {
  await h.on(this, '/rules');
  const item = await h.accordionItem(this.page, name, 'rule', this);
  const ok = /\bOK\b/.test(item.control);
  if ((want === 'healthy') !== ok) throw h.failure(this.page, `The rule "${name}" is ${ok ? 'healthy' : 'not healthy'}: its badge says "${h.fold(item.control.replace(item.title, ''))}".`, { hint: 'The "Rule health" page shows OK for a rule whose last evaluation worked, and the error otherwise.' });
});

/**
 * Assert a value of a status page's table: the runtime and build information, the database (TSDB) status, the
 * command-line flags ("--storage.tsdb.retention.time"). The value must hold the text.
 *
 * Example #1: Then the status entry "Configuration Reload" should be "Successful"
 * Example #2: Then the status entry "Storage Retention" should be "1d"
 * Example #3: Then the status entry "--rules.alert.for-grace-period" should be "10m"
 * Example #4: Then the status entry "Version" should be "3."
 * Example #5: And the status entry "--storage.tsdb.retention.time" should be "1d"
 *
 * Fails with: The status entry "Configuration Reload" is "Failed", not "Successful".
 * Hint: The status pages are tables of a name and a value; open the page that shows the entry first.
 */
Then('the status entry {string} should be {string}', async function (name, value) {
  const page = this.page;
  const found = await h.rowValue(page, name, this);
  if (found === undefined) {
    const names = (await h.tableRows(page)).filter((r) => r.length >= 2).map((r) => r[0]).slice(0, 12);
    throw h.failure(page, `The page ${h.pathOf(page)} has no status entry "${name}".`, { found: names.join(' | '), hint: 'The status pages are tables of a name and a value; open the page that shows the entry first.' });
  }
  if (!h.holds(found, value)) throw h.failure(page, `The status entry "${name}" is "${found}", not "${value}".`, { hint: 'The status pages are tables of a name and a value; open the page that shows the entry first.' });
});

/**
 * Assert a number of the database (TSDB) status: the head's "Number of Series", "Number of Chunks", "Number of Label
 * Pairs", at least a value.
 *
 * Example #1: Then the database head should hold at least 20 "Number of Series"
 * Example #2: Then the database head should hold at least 1 "Number of Chunks"
 * Example #3: And the database head should hold at least 1 "Number of Label Pairs"
 * Example #4: Then the database head should hold at least 100 "Number of Series"
 * Example #5: And the database head should hold at least 10 "Number of Chunks"
 *
 * Fails with: The database head holds 12 "Number of Series", not at least 2000.
 * Hint: The "TSDB status" page shows the head's numbers in its first table.
 */
Then('the database head should hold at least {int} {string}', async function (count, name) {
  await h.on(this, '/tsdb-status');
  const v = await h.rowValue(this.page, name, this);
  if (v === undefined) throw h.failure(this.page, `The "TSDB status" page shows no "${name}".`, { hint: 'Its head table has "Number of Series", "Number of Chunks" and "Number of Label Pairs".' });
  if (Number(v.replace(/[,\s]/g, '')) < count) throw h.failure(this.page, `The database head holds ${v} "${name}", not at least ${count}.`, { hint: 'The "TSDB status" page shows the head\'s numbers in its first table.' });
});

/**
 * Assert that a top-10 table of the database (TSDB) status lists a name ("Top 10 series count by metric names" …).
 *
 * Example #1: Then the database status "Top 10 label names with value count" should list "job"
 * Example #2: Then the database status "Top 10 series count by label value pairs" should list "job=webship-exporter"
 * Example #3: And the database status "Top 10 label names with value count" should list "__name__"
 * Example #4: And the database status "Top 10 series count by label value pairs" should list "job=self"
 * Example #5: And the database status "Top 10 label names with high memory usage" should list "instance"
 *
 * Fails with: The database status "Top 10 label names with value count" does not list "nothing".
 * Hint: The "TSDB status" page has a table per top-10; each lists names and counts.
 */
Then('the database status {string} should list {string}', async function (table, name) {
  await h.on(this, '/tsdb-status');
  const page = this.page;
  const rows = await page.evaluate((title) => {
    const want = title.replace(/\s+/g, ' ').trim().toLowerCase();
    const all = [...document.querySelectorAll('main *')];
    const heading = all.find((e) => e.children.length === 0 && (e.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === want);
    if (!heading) return null;
    const tables = [...document.querySelectorAll('main table')];
    const next = tables.find((t) => heading.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING);
    return next ? [...next.querySelectorAll('tbody tr')].map((tr) => (tr.children[0] && tr.children[0].innerText || '').trim()) : [];
  }, table);
  if (rows === null) throw h.failure(page, `The "TSDB status" page has no table "${table}".`, { hint: 'The page has a table per top-10; use its heading as written.' });
  if (!rows.some((r) => h.same(r, name))) throw h.failure(page, `The database status "${table}" does not list "${name}".`, { found: rows.join(' | '), hint: 'The "TSDB status" page has a table per top-10; each lists names and counts.' });
});

/**
 * Assert that the loaded configuration (the "Configuration" page) holds a text, or does not.
 *
 * Example #1: Then the loaded configuration should hold "job_name: webship-exporter"
 * Example #2: Then the loaded configuration should hold "scrape_interval: 5s"
 * Example #3: And the loaded configuration should not hold "job_name: nowhere"
 * Example #4: And the loaded configuration should hold "rule_files"
 * Example #5: And the loaded configuration should hold "site: webship-test"
 *
 * Fails with: The loaded configuration does not hold "job_name: nowhere".
 * Hint: The "Configuration" page shows the configuration the server runs with, defaults filled in.
 */
Then(/^the loaded configuration should( not)? hold "([^"]*)"$/, async function (not, text) {
  await h.on(this, '/config');
  const page = this.page;
  const config = await page.locator('main pre, main code, main .cm-content').first().innerText().catch(async () => page.locator('main').innerText());
  const has = config.replace(/[ \t]+/g, ' ').includes(text.replace(/[ \t]+/g, ' '));
  if (has === Boolean(not)) throw h.failure(page, `The loaded configuration ${has ? 'holds' : 'does not hold'} "${text}".`, { hint: 'The "Configuration" page shows the configuration the server runs with, defaults filled in.' });
});
