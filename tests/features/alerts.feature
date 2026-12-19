Feature: The alerts
  As a person on call
  I want to see which alerts fire, which wait and which are quiet
  So that I act on the right ones

  Scenario: Each alert shows its state
    Given I am on the alerts page
    Then the alert "WebshipTestQueueTooLong" should be firing
    And the alert "WebshipTestQueueGrowing" should be pending
    And the alert "WebshipTestExporterDown" should be inactive
    And the alert "WebshipTestTargetMissing" should be firing
    And the alert "WebshipTestQueueTooLong" should have 1 active instance
    And the alert "WebshipTestExporterDown" should have 0 active instances
    And the rule group "webship-test-alerts" should count 2 firing alerts
    And the rule group "webship-test-alerts" should count 1 pending alert
    And the rule group "webship-test-alerts" should count 1 inactive alert
    And the rule group "webship-test-alerts" should come from the file "rules/webship-test.rules.yml"

  Scenario: Filter the alerts by state and by text
    Given I am on the alerts page
    When I filter the alerts by the state "pending"
    Then the alert "WebshipTestQueueGrowing" should be listed
    And the alert "WebshipTestQueueTooLong" should not be listed
    When I go to the alerts page
    And I filter the alerts by "TargetMissing"
    Then the alert "WebshipTestTargetMissing" should be listed
    And the alert "WebshipTestQueueGrowing" should not be listed

  Scenario: An alert's details
    Given I am on the alerts page
    When I open the alert "WebshipTestQueueTooLong"
    Then the alert "WebshipTestQueueTooLong" should have the expression "webship_test_queue_depth{job=\"webship-exporter\",queue=\"mail\"} > 5"
    And the alert "WebshipTestQueueTooLong" should have the label "severity=\"warning\""
    And the alert "WebshipTestQueueTooLong" should have the label "queue=\"mail\""
    And the alert "WebshipTestQueueTooLong" should have the summary "The mail queue holds"
