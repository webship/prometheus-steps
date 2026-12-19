Feature: Checks through the metrics server's API
  As a person who runs checks in a pipeline
  I want to ask the metrics server for a value and compare it with a number
  So that a deploy stops when a metric says something is wrong

  Scenario: The server is up, ready and loaded its configuration
    Then the metrics server should be ready
    And the metrics server should be healthy
    And the configuration of the metrics server should have loaded

  Scenario: The value of an expression above, below or equal to a number
    Then the expression "webship_test_queue_depth{job=\"webship-exporter\", queue=\"mail\"}" should be above 5
    And the expression "webship_test_temperature_celsius{job=\"webship-exporter\"}" should be below 30
    And the expression "count(up)" should be equal to 4
    And the expression "up{job=\"self\"}" should be at least 1
    And the expression "sum(webship_test_queue_depth{job=\"webship-exporter\"})" should be at most 9
    And the expression "up" should return 4 series
    And the expression "up == 0" should return 1 series
    And the expression "webship_test_queue_depth{queue=\"lost\"}" should return no series
    And the expression "webship_test_build_info" should return a series with the label "version=\"1.0.0\""

  Scenario: A rate needs a few scrapes
    When I wait until the expression "sum(rate(webship_test_requests_total{job=\"webship-exporter\"}[1m]))" is above 1
    Then the expression "job:webship_test_requests:rate1m{job=\"webship-exporter\"}" should be above 0

  Scenario: Targets and alerts as the server reports them
    Then the pool "webship-exporter" should have 1 target up
    And the pool "webship-missing" should have 1 target down
    And the pool "self" should have 0 targets down
    And the server should report the alert "WebshipTestQueueTooLong" as firing
    And the server should report the alert "WebshipTestQueueGrowing" as pending
    And the server should report the alert "WebshipTestExporterDown" as inactive
