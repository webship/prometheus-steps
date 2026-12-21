<p align="center"><img src="https://raw.githubusercontent.com/webship/prometheus-steps/2.0.x/assets/logo.svg" alt="Prometheus logo" width="128"></p>

# prometheus-steps

[![Test](https://github.com/webship/prometheus-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/prometheus-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/prometheus-steps) · [GitHub](https://github.com/webship/prometheus-steps) · [Issues](https://github.com/webship/prometheus-steps/issues) · [Changelog](https://github.com/webship/prometheus-steps/blob/2.0.x/CHANGELOG.md) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing Prometheus, the open-source metrics server (its web UI and its HTTP API), with
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js. The pack covers what a person who runs or watches a service does with the server:

- **the query page**: an expression typed and run (the "Execute" button or Enter), its result as a table (the series
  and their values, a value above or below a number) and as a graph (its series, the time range, stacked or not), an
  expression with no data, and one the server refuses with its error;
- **the alerts**: each alert's state (firing, pending or inactive) and its active instances, the counts of a rule
  group, the filters by state and by text, and an alert's expression, labels and summary;
- **the status pages**: the Status menu, the targets and their health (up or down, the scrape error, their labels,
  the filters), the service discovery (the targets a pool kept and dropped, the discovered labels), the rules and their
  health, the database (TSDB) status, the runtime and build information, the command-line flags and the configuration;
- **checks through the HTTP API**, for a pipeline: an expression's value above, below or equal to a number, the series
  it returns, waiting until a value crosses a number, the targets of a pool up or down, an alert's state, the server
  ready and healthy, the configuration loaded.

The web UI is a single-page application. Every step waits for the page's own signals: the loader of the main area, the
server's answer to a query and the line "Result series: n" (or the error) it shows after it, the state the page writes
in its address. No step waits on the clock. Each wait has a ceiling from webship-js's `waitBudget`:
`worldParameters.timeouts.step` (10 s by default) for what a step waits to see, `timeouts.page` (30 s) for a page or an
answer of the server; `WEBSHIP_WAIT_STEP` and `WEBSHIP_WAIT_PAGE` win.

The suite only reads. A metrics server has no accounts by default, and no step changes the server: the admin API
(deleting series) is never called.

webship-js already has generic API steps (`When I send a GET request to "/api/v1/query"`, `Then the API response code
should be 200`, `Then the JSON property "status" should be "success"`); this pack adds what a metrics check needs: the
result of an expression, read as numbers.

No step phrase names the platform: a scenario reads `When I run the expression "up"` and
`Then the alert "HighQueue" should be firing`.

Prometheus is under the Apache-2.0 licence; the pack only runs its release, and none of its code is in this repository.

CI builds a real server with [DDEV](https://ddev.com) on the runner (the official release of Prometheus, checked
against the release's sha256sums, with the test setup of the pack), on the current release 3.17.0 and on the
long-term-support line 3.13.7, runs the whole suite against it twice on every push and pull request, checks after each
run that the server holds what it held before (its targets, rules and their states), then runs the assertions that
must fail. See [The test server](#the-test-server) and [`.github/workflows/test.yml`](.github/workflows/test.yml).

## The query page first

Most scenarios start on the query page, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am on the query page` | The query page (`/query`), its expression field ready |
| `When I run the expression "up"` | Types the expression, presses "Execute" and waits for the server's answer and the result |
| `Then the query should return 4 series` / `at least 4 series` / `no data` | The line "Result series: n" of the table (the legend of the graph), or "Empty query result" |
| `Then the series "up{job=\"self\"}" should show the value "1"` | The table's value of a series; the labels it names must all match, in any order |

```gherkin
Scenario: Every target answers
  Given I am on the query page
  When I run the expression "up == 0"
  Then the query should return no data
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The server
runs in one container capped at 1 GB; it takes about 150 MB.

**1. The server.** Either way makes the same server: Prometheus 3.17.0 with the test setup of the pack (see
[The test server](#the-test-server)). It has no accounts.

The pack's own build script (the one CI runs) makes it in a DDEV project:

```bash
git clone https://github.com/webship/prometheus-steps.git
SITE_DIR="$PWD/prometheus-server" prometheus-steps/.github/scripts/build-ddev-site.sh
```

The server answers at `https://prometheussteps.ddev.site`. `SERVER_VERSION=3.13.7` builds the long-term-support line.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its plugin for
this platform builds the same server in a sites folder and wires this pack into the testing setup of the project. A
new workspace has the `dev/` sites folder:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-prometheus --with-needs
bash core/scripts/plugins.sh --activate prometheus --with-needs
bash core/scripts/plugins.sh --install prometheus
bash dev/cmd-prometheus-project.sh prometheussite --install
bash dev/cmd-tools-testing.sh prometheussite --run
```

That server answers at `https://prometheussite.ddev.site`.

**2. A test project.**

```bash
mkdir server-tests && cd server-tests
npm init -y
npm install --save-dev webship-js @webship-js/prometheus-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/prometheus-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  // The server answers 400 to an expression that does not parse, which the browser logs; those scenarios carry @js-off.
  javascript: { mode: 'warn', levels: ['error'] },
  launchUrl: process.env.LAUNCH_URL || 'https://prometheussteps.ddev.site',
  // The ceilings of the waits, in ms (webship-js's waitBudget; WEBSHIP_WAIT_LOOKUP, _STEP and _PAGE win).
  timeouts: { lookup: 5000, step: 10000, page: 30000 },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

This repository's own [`cucumber.js`](cucumber.js) is a whole example. A server behind a proxy that asks for a login
takes `METRICS_USER` and `METRICS_PASSWORD` (basic auth) for the steps that read its HTTP API.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/prometheus-steps/tests/features/`) into your `tests/features/`, or write one:

```gherkin
Feature: The alerts of the test server
  Scenario: The mail queue alert fires
    Given I am on the alerts page
    Then the alert "WebshipTestQueueTooLong" should be firing
    And the alert "WebshipTestExporterDown" should be inactive
    And the expression "webship_test_queue_depth{job=\"webship-exporter\", queue=\"mail\"}" should be above 5
```

The pack's features read the metrics, targets and rules of the test server: against another server, write your own
with its metrics, jobs and alerts.

**5. Run.** Set `LAUNCH_URL` to the server's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://prometheussteps.ddev.site npx cucumber-js
LAUNCH_URL=https://prometheussite.ddev.site npx cucumber-js        # the Workspace's server
npx cucumber-js tests/features/alerts.feature                      # one feature
```

## Install

```bash
npm install --save-dev webship-js @webship-js/prometheus-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-prometheus`](https://github.com/webship/workspace-prometheus) plugin builds a server and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-prometheus#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails. A series is written `name{label="value", ...}` (in a feature, `\"` inside the quotes); the labels it
names must all match, in any order, and the series may have more.

### The query page

| Step | What it does |
| --- | --- |
| `Given I am on the query page` / `When I go to the query page` | The query page |
| `Given I open the query page with the expression "up"` | The page from a link that holds the expression, and its table |
| `When I enter the expression "up"` / `When I run the query` / `with the Enter key` | The expression field, and running what it holds |
| `When I run the expression "up"` | Both at once |
| `When I show the "Graph" view of the query` / `Then the "Graph" view of the query should be shown` | The views: "Table", "Graph", "Explain" |
| `Then the query should return 2 series` / `at least 2` / `at most 2` / `no data` | The result's count, or "Empty query result" |
| `Then the query should fail with "parse error"` | The alert with the server's error |
| `Then the query result should list the series "…"` / `should not list` | A series of the table, or of the graph's legend |
| `Then the series "…" should show the value "7"` / `should show a value above 5` / `below 5` | A value of the table |
| `When I set the graph range to "15m"` / `When I widen the graph range` / `narrow` | The graph's "Range" field and its buttons |
| `Then the graph range should be "30m"` | The graph's range |
| `When I show the series stacked` / `unstacked`, `Then the series should be shown stacked` | The graph's switch |
| `Then the graph should draw 2 series` | The lines of the graph's legend |
| `Then the link of the query should hold the expression "up"` | The page's address, a link that can be shared |

### The alerts

| Step | What it does |
| --- | --- |
| `Given I am on the alerts page` | The alerts page (`/alerts`) |
| `Then the alert "HighQueue" should be firing` / `pending` / `inactive` | The badge of an alert (an inactive one has none) |
| `Then the alert "HighQueue" should have 1 active instance` | The number in its badge |
| `Then the rule group "service-alerts" should count 2 firing alerts` | The badges of a group's card |
| `When I filter the alerts by the state "pending"` / `When I filter the alerts by "HighQueue"` | The filters (the address keeps them) |
| `Then the alert "HighQueue" should be listed` / `should not be listed` | What the filters leave |
| `When I open the alert "HighQueue"` | An alert's details |
| `Then the alert "HighQueue" should have the label "severity=\"warning\""` / `the expression "…"` / `the summary "…"` | Its labels, expression and summary |

### The status pages

| Step | What it does |
| --- | --- |
| `When I choose "Target health" in the Status menu` | A page of the header's Status menu |
| `Given I am on the "Target health" status page` / `Then the "Target health" status page should be shown` | A status page by its name in the menu |
| `Then the target "127.0.0.1:9101" of the pool "node" should be up` / `down` | A target's state |
| `Then the target "…" of the pool "…" should show the error "connection refused"` | A target's scrape error |
| `Then the target "…" of the pool "…" should have the label "team=\"web\""` | A target's label (after relabelling; on "Service discovery" the discovered ones too) |
| `Then the pool "node" should show "1 / 1 up"` | A pool's count ("1 / 2" on "Service discovery") |
| `When I filter the targets by the health "down"` / `When I filter the targets by "9101"` | The filters of the targets |
| `Then the pool "node" should be listed` / `should not be listed` | What the filters leave |
| `Then the pool "node" should have dropped the target "…"` / `kept` | A target relabelling dropped |
| `Then the rule group "…" should hold 4 rules` / `should come from the file "…"` | A rule group on "Rule health" (or the alerts page) |
| `Then the rule "HighQueue" should be healthy` / `failing` | A rule's health |
| `Then the status entry "Configuration Reload" should be "Successful"` | A row of the runtime, build, flags or TSDB tables |
| `Then the database head should hold at least 20 "Number of Series"` | The head of the database (TSDB) |
| `Then the database status "Top 10 label names with value count" should list "job"` | A top-10 table of the database status |
| `Then the loaded configuration should hold "job_name: node"` / `should not hold` | The configuration the server runs with |

### Checks through the HTTP API

| Step | What it does |
| --- | --- |
| `Then the expression "…" should be above 5` / `below` / `equal to` / `at least` / `at most` | Every series the expression returns; no data fails |
| `Then the expression "up" should return 4 series` / `at least` / `at most` / `no series` | The number of series |
| `Then the expression "…" should return a series with the label "version=\"1.0.0\""` | A series' label |
| `When I wait until the expression "…" is above 0` | A value that needs a few scrapes (a rate) |
| `Then the pool "node" should have 1 target up` / `down` | The targets of a pool |
| `Then the server should report the alert "HighQueue" as firing` / `pending` / `inactive` | An alert's state |
| `Then the metrics server should be ready` / `healthy` | `/-/ready`, `/-/healthy` |
| `Then the configuration of the metrics server should have loaded` | The last reload of the configuration worked |

## Rules of a suite

- **The suite only reads.** No step changes the server; the admin API is never called.
- **Read the server's own state**: a pending alert stays pending only for its `for` time; give a test rule one that
  outlasts the run (the test server's is a year).
- **A rate needs two scrapes in its window**: wait for it (`When I wait until the expression "…" is above 0`) before
  reading it.

## What the server does that a suite meets

- An alert with `for: 1h` turns from pending to firing after an hour: a test server that runs longer shows another state.
- A rate divides by its whole window: on a server that started less than a window ago it reads low. Wait for it.
- An alert on a target's health is inactive until the target was scraped once; the build script waits for that.
- Two jobs that scrape the same target give two series of each metric; select one with its `job` label.
- The page title is the same on every page; the pages are known by their address.
- The browser logs the server's 400 answer to an expression that does not parse; that scenario carries `@js-off`.
- The graph view has no "Result series" line: its legend has a line per series.

## Users and roles

The server has no accounts and no roles: every visitor of its address may read everything. Protect it behind a proxy;
the API steps then take `METRICS_USER` and `METRICS_PASSWORD`.

## Test users

None: the suite reads the server as a visitor.

## The test server

[`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes it in a DDEV project (`generic`, no
database container):

1. the release of Prometheus for the container's architecture, from the project's GitHub releases, checked against
   the release's `sha256sums.txt`, served as a daemon of the web container on port 9090 (the router sends the
   project's address to it), its data in `data/` kept a day;
2. the test setup ([`site/`](site)): [`prometheus.yml`](site/prometheus.yml) scrapes every 5 s the server itself
   (`self`), the pack's made-up exporter (`webship-exporter`, with a second address dropped by relabelling), the same
   exporter from a file of targets (`webship-file`), and an address where nothing listens (`webship-missing`, down);
   [`rules/webship-test.rules.yml`](site/rules/webship-test.rules.yml) holds one alert that fires, one that waits as
   pending for a year, one that stays inactive, one on the missing target that fires, and a recording rule;
3. the made-up exporter ([`site/exporter/exporter.mjs`](site/exporter/exporter.mjs), node:http only), a second daemon
   on port 9101: gauges that never change (queues of 7 and 2 jobs, a room at 21.5 °C), counters that grow at a steady
   pace, a histogram and a build info metric.

`COUNTS_ONLY=1` prints what the server holds (its targets and their health, the dropped target, its rules and their
states), to compare two runs.

## Learned from the platform's own tests

Prometheus's web UI has no browser suite; its component tests (`web/ui/mantine-ui/src/pages/query/QueryInputs.test.tsx`
and `QueryLifecycle.test.tsx` of the prometheus/prometheus repository, Apache-2.0) and the pages' source gave the flows
and the signals the steps wait on: the expression field, the "Execute" button, the query's answer and its result line,
the views, the range input, and the cards of the alerts, rules and targets pages. The pack's code is its own.

## The assertions that must fail

[`tests/must-fail/assertions.feature`](tests/must-fail/assertions.feature) asserts what the test server is not (a
count a query does not return, a value a series does not show, a state an alert is not in, a target that is not up, a
target that was not dropped, a value an expression is not above …). `npm run test:must-fail` runs them and checks that
each one fails with its message and a hint, so a step that would pass anywhere is caught.

## Logo

The logo is the Prometheus icon from [Simple Icons](https://simpleicons.org) 16.37.0 (CC0-1.0), in the brand colour the
set lists (#E6522C). Prometheus and its logo are trademarks of their owner; the logo is shown only to name the software
the pack tests, and is not covered by the pack's licence.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE).
