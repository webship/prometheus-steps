# Changelog

## 2.0.1 (2026-12-21)

- Every wait follows the webship-js steps standard (#3): its length comes from webship-js's `waitBudget`
  (`worldParameters.timeouts.step` and `.page`) instead of times written in the code, the waits for a value use
  webship-js's `eventually` instead of a loop with a pause, and a page opens through `gotoUrl`. `WAIT` stays exported
  (deprecated; use `wait(world, kind)`). Every step phrase is unchanged.

## 2.0.0

- First release: steps for the metrics server's query page (an expression typed and run, the table and graph views,
  the result's series and their values, a value above or below a number, no data and the server's error, the graph's
  time range and its stacked switch, the link of the query), the alerts (each alert's state and active instances, a
  rule group's counts, the filters by state and text, an alert's expression, labels and summary), the status pages
  (the Status menu, the targets and their health, scrape errors and labels, the target filters, the service discovery
  and its dropped targets, the rules and their health, the database status, the runtime and build information, the
  flags and the configuration), and checks through the HTTP API (an expression's value and series, waiting for a
  value, a pool's targets, an alert's state, ready and healthy, the configuration loaded); a build script for a DDEV
  project with the official release and the pack's test setup (configuration, rules and a made-up exporter), features,
  must-fail checks and CI on Node.js 24 and 26, on the current release and the long-term-support line.
