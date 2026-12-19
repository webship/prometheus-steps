Feature: The query page
  As a person who watches a service
  I want to run an expression and read its result as a table and as a graph
  So that I know what the service's metrics say now and over time

  Scenario: An expression returns its series in the table
    Given I am on the query page
    When I run the expression "webship_test_queue_depth{job=\"webship-exporter\"}"
    Then the query should return 2 series
    And the query result should list the series "webship_test_queue_depth{queue=\"mail\", job=\"webship-exporter\"}"
    And the series "webship_test_queue_depth{queue=\"mail\", job=\"webship-exporter\"}" should show the value "7"
    And the series "webship_test_queue_depth{queue=\"reports\"}" should show a value below 5
    And the link of the query should hold the expression "webship_test_queue_depth{job=\"webship-exporter\"}"

  Scenario: The health of every target is a series of its own
    Given I open the query page with the expression "up"
    Then the "Table" view of the query should be shown
    And the query should return at least 4 series
    And the series "up{job=\"self\"}" should show the value "1"
    And the series "up{job=\"webship-missing\"}" should show the value "0"
    And the query result should not list the series "up{job=\"nowhere\"}"

  Scenario: The graph shows the series over a time range
    Given I am on the query page
    When I run the expression "webship_test_queue_depth{job=\"webship-exporter\"}"
    And I show the "Graph" view of the query
    Then the "Graph" view of the query should be shown
    And the graph range should be "1h"
    And the graph should draw 2 series
    When I set the graph range to "15m"
    Then the graph range should be "15m"
    When I widen the graph range
    Then the graph range should be "30m"
    When I narrow the graph range
    Then the graph range should be "15m"
    When I show the series stacked
    Then the series should be shown stacked
    When I show the series unstacked
    Then the series should be shown unstacked

  Scenario: A query with the Enter key, and one with no data
    Given I am on the query page
    When I enter the expression "webship_test_temperature_celsius{job=\"webship-exporter\"}"
    And I run the query with the Enter key
    Then the query should return 1 series
    And the series "webship_test_temperature_celsius{room=\"lab\"}" should show a value above 20
    When I run the expression "webship_test_queue_depth{queue=\"lost\"}"
    Then the query should return no data

  @js-off
  Scenario: The server refuses an expression that does not parse
    Given I am on the query page
    When I run the expression "sum(webship_test_queue_depth"
    Then the query should fail with "parse error"
