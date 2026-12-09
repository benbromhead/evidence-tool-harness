# Architecture — acme-worker-queue

## Transport Scope
- `acme-worker-queue` runs strictly on a local SQLite or in-memory queue backend.
- No Kafka, RabbitMQ, or distributed broker adapter is implemented in this repository;
  there is no Kafka consumer group rebalance timeout configuration.
