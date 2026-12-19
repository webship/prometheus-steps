Feature: The status pages
  As a person who runs the metrics server
  I want to see its targets, rules, service discovery, database and configuration
  So that I know it scrapes and evaluates what it should

  Scenario: The Status menu opens its pages
    Given I am on the query page
    When I choose "Target health" in the Status menu
    Then the "Target health" status page should be shown
    When I choose "Rule health" in the Status menu
    Then the "Rule health" status page should be shown
    When I choose "Configuration" in the Status menu
    Then the "Configuration" status page should be shown

  Scenario: The targets that are up and the one that is down
    Given I am on the "Target health" status page
    Then the target "127.0.0.1:9101" of the pool "webship-exporter" should be up
    And the target "127.0.0.1:9090" of the pool "self" should be up
    And the target "127.0.0.1:9102" of the pool "webship-missing" should be down
    And the target "127.0.0.1:9102" of the pool "webship-missing" should show the error "connection refused"
    And the target "127.0.0.1:9101" of the pool "webship-exporter" should have the label "team=\"webship\""
    And the pool "webship-exporter" should show "1 / 1 up"
    And the pool "webship-missing" should show "0 / 1 up"

  Scenario: Filter the targets by health and by text
    Given I am on the "Target health" status page
    When I filter the targets by the health "down"
    Then the pool "webship-missing" should be listed
    And the pool "self" should not be listed
    Given I am on the "Target health" status page
    When I filter the targets by "9101"
    Then the pool "webship-file" should be listed
    And the pool "webship-missing" should not be listed

  Scenario: The service discovery keeps one target and drops another
    Given I am on the "Service discovery" status page
    Then the pool "webship-exporter" should show "1 / 2"
    And the pool "webship-exporter" should have kept the target "127.0.0.1:9101"
    And the pool "webship-exporter" should have dropped the target "127.0.0.1:9103"
    And the target "127.0.0.1:9101" of the pool "webship-file" should have the label "__meta_filepath=\"targets/webship-file.json\""
    And the target "127.0.0.1:9101" of the pool "webship-file" should have the label "env=\"test\""

  Scenario: The rules and their health
    Given I am on the "Rule health" status page
    Then the rule group "webship-test-alerts" should hold 4 rules
    And the rule group "webship-test-records" should hold 1 rule
    And the rule group "webship-test-records" should come from the file "webship-test.rules.yml"
    And the rule "WebshipTestQueueTooLong" should be healthy
    And the rule "job:webship_test_requests:rate1m" should be healthy

  Scenario: The database, the runtime, the flags and the configuration
    Given I am on the "TSDB status" status page
    Then the database head should hold at least 20 "Number of Series"
    And the database status "Top 10 label names with value count" should list "__name__"
    Given I am on the "Runtime & build information" status page
    Then the status entry "Configuration Reload" should be "Successful"
    And the status entry "Storage Retention" should be "1d"
    Given I am on the "Command-line flags" status page
    Then the status entry "--rules.alert.for-grace-period" should be "10m"
    And the loaded configuration should hold "job_name: webship-exporter"
    And the loaded configuration should hold "scrape_interval: 5s"
    And the loaded configuration should not hold "job_name: nowhere"
