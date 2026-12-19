// A tiny made-up exporter for the test server of the pack: it answers
// /metrics in the text format with a few metrics of each kind. The gauges never
// change (the alerts keep their state); the counters grow at a steady pace, so
// a rate() is above zero. node:http only, no dependency.
import http from 'node:http';

const port = Number(process.env.EXPORTER_PORT || 9101);
const host = process.env.EXPORTER_HOST || '127.0.0.1';
const started = Date.now();

function metrics() {
  const seconds = (Date.now() - started) / 1000;
  const ok = Math.floor(seconds * 3);
  const failed = Math.floor(seconds / 20);
  const lines = [
    '# HELP webship_test_queue_depth Jobs waiting in a queue of the made-up app.',
    '# TYPE webship_test_queue_depth gauge',
    'webship_test_queue_depth{queue="mail"} 7',
    'webship_test_queue_depth{queue="reports"} 2',
    '# HELP webship_test_temperature_celsius The temperature of a room of the made-up app.',
    '# TYPE webship_test_temperature_celsius gauge',
    'webship_test_temperature_celsius{room="lab"} 21.5',
    '# HELP webship_test_requests_total Requests the made-up app answered.',
    '# TYPE webship_test_requests_total counter',
    `webship_test_requests_total{code="200",path="/"} ${ok}`,
    `webship_test_requests_total{code="500",path="/"} ${failed}`,
    '# HELP webship_test_request_duration_seconds How long the made-up app took to answer.',
    '# TYPE webship_test_request_duration_seconds histogram',
    `webship_test_request_duration_seconds_bucket{le="0.1"} ${Math.floor(ok * 0.6)}`,
    `webship_test_request_duration_seconds_bucket{le="0.5"} ${Math.floor(ok * 0.9)}`,
    `webship_test_request_duration_seconds_bucket{le="+Inf"} ${ok}`,
    `webship_test_request_duration_seconds_sum ${(ok * 0.12).toFixed(3)}`,
    `webship_test_request_duration_seconds_count ${ok}`,
    '# HELP webship_test_build_info The release of the made-up app.',
    '# TYPE webship_test_build_info gauge',
    'webship_test_build_info{version="1.0.0"} 1',
  ];
  return `${lines.join('\n')}\n`;
}

http.createServer((req, res) => {
  if (req.url === '/metrics' || req.url.startsWith('/metrics?')) {
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
    res.end(metrics());
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found: the metrics are at /metrics\n');
}).listen(port, host, () => {
  console.log(`The made-up exporter answers at http://${host}:${port}/metrics`);
});
