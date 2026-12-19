@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the test server is not. tests/check-must-fail.js runs them and checks that each one fails
  with its message and a hint, so a step that would pass anywhere is caught.

  Scenario: A query does not return more series than it has
    Fails with: The query returned 2 series, not 3.
    Given I am on the query page
    When I run the expression "webship_test_queue_depth{job=\"webship-exporter\"}"
    Then the query should return 3 series

  Scenario: A query with series is not empty
    Fails with: The query returned 2 series, not no data.
    Given I am on the query page
    When I run the expression "webship_test_queue_depth{job=\"webship-exporter\"}"
    Then the query should return no data

  Scenario: A query that works does not fail
    Fails with: The query did not fail: it returned 2 series.
    Given I am on the query page
    When I run the expression "webship_test_queue_depth{job=\"webship-exporter\"}"
    Then the query should fail with "parse error"

  Scenario: The table does not list a series the server does not have
    Fails with: The query result lists no series webship_test_queue_depth{queue="lost"}.
    Given I open the query page with the expression "webship_test_queue_depth"
    Then the query result should list the series "webship_test_queue_depth{queue=\"lost\"}"

  Scenario: A series does not show another value
    Fails with: The series webship_test_queue_depth{queue="mail", job="webship-exporter"} shows the value 7, not 9.
    Given I open the query page with the expression "webship_test_queue_depth"
    Then the series "webship_test_queue_depth{queue=\"mail\", job=\"webship-exporter\"}" should show the value "9"

  Scenario: A value is not above a higher number
    Fails with: The series webship_test_queue_depth{queue="mail", job="webship-exporter"} shows the value 7, which is not above 10.
    Given I open the query page with the expression "webship_test_queue_depth"
    Then the series "webship_test_queue_depth{queue=\"mail\", job=\"webship-exporter\"}" should show a value above 10

  Scenario: The time range is not another one
    Fails with: The time range of the graph is "1h", not "2h".
    Given I am on the query page
    When I run the expression "webship_test_queue_depth{job=\"webship-exporter\"}"
    And I show the "Graph" view of the query
    Then the graph range should be "2h"

  Scenario: The graph does not draw more series than it has
    Fails with: The graph draws 2 series, not 5.
    Given I am on the query page
    When I run the expression "webship_test_queue_depth{job=\"webship-exporter\"}"
    And I show the "Graph" view of the query
    Then the graph should draw 5 series

  Scenario: An inactive alert is not firing
    Fails with: The alert "WebshipTestExporterDown" is inactive, not firing.
    Given I am on the alerts page
    Then the alert "WebshipTestExporterDown" should be firing

  Scenario: A pending alert is not firing
    Fails with: The alert "WebshipTestQueueGrowing" is pending, not firing.
    Given I am on the alerts page
    Then the alert "WebshipTestQueueGrowing" should be firing

  Scenario: A rule group does not count more firing alerts than it has
    Fails with: The rule group "webship-test-alerts" counts 2 firing alerts, not 3.
    Given I am on the alerts page
    Then the rule group "webship-test-alerts" should count 3 firing alerts

  Scenario: An alert does not have a label it lacks
    Fails with: The alert "WebshipTestQueueTooLong" has no label severity="critical".
    Given I am on the alerts page
    When I open the alert "WebshipTestQueueTooLong"
    Then the alert "WebshipTestQueueTooLong" should have the label "severity=\"critical\""

  Scenario: A target that is down is not up
    Fails with: The target "127.0.0.1:9102" of the pool "webship-missing" is down, not up.
    Given I am on the "Target health" status page
    Then the target "127.0.0.1:9102" of the pool "webship-missing" should be up

  Scenario: A pool does not show another count
    Fails with: The pool "webship-missing" shows "0 / 1 up", not "1 / 1 up".
    Given I am on the "Target health" status page
    Then the pool "webship-missing" should show "1 / 1 up"

  Scenario: A kept target was not dropped
    Fails with: The pool "webship-exporter" kept the target "127.0.0.1:9101"; it was not dropped.
    Given I am on the "Service discovery" status page
    Then the pool "webship-exporter" should have dropped the target "127.0.0.1:9101"

  Scenario: A rule group does not hold more rules than it has
    Fails with: The rule group "webship-test-records" holds 1 rule, not 2.
    Given I am on the "Rule health" status page
    Then the rule group "webship-test-records" should hold 2 rules

  Scenario: A status entry is not another value
    Fails with: The status entry "Storage Retention" is "1d", not "15d".
    Given I am on the "Runtime & build information" status page
    Then the status entry "Storage Retention" should be "15d"

  Scenario: The configuration does not hold a job it lacks
    Fails with: The loaded configuration does not hold "job_name: nowhere".
    Given I am on the "Configuration" status page
    Then the loaded configuration should hold "job_name: nowhere"

  Scenario: An expression's value is not above a higher number
    Fails with: The expression webship_test_queue_depth{job="webship-exporter", queue="mail"} is not above 10:
    Then the expression "webship_test_queue_depth{job=\"webship-exporter\", queue=\"mail\"}" should be above 10

  Scenario: An expression with no data has no value
    Fails with: The expression webship_test_queue_depth{queue="lost"} returns no data.
    Then the expression "webship_test_queue_depth{queue=\"lost\"}" should be below 1

  Scenario: An expression does not return more series than it has
    Fails with: The expression up returns 4 series, not 5.
    Then the expression "up" should return 5 series

  Scenario: A pool does not have more targets up than it has
    Fails with: The pool "webship-missing" has 0 targets up, not 1 (1 down).
    Then the pool "webship-missing" should have 1 target up

  Scenario: The server does not report a pending alert as firing
    Fails with: The server reports the alert "WebshipTestQueueGrowing" as pending, not firing.
    Then the server should report the alert "WebshipTestQueueGrowing" as firing
