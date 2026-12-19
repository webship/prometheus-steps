// The site script of the test server, run in its container (or on a host):
//   node bin/site.mjs counts [address]   what the server holds, one line each, to compare two runs: the targets and
//                                        their health, the rules and their state. The suite only reads, so a run must
//                                        leave the same lines.
//   node bin/site.mjs wait [address]     wait until the server is ready, its targets scraped and then its rules evaluated.
// The address is the server's own (default http://127.0.0.1:9090). node: only, no dependency.
const [command = 'counts', address = 'http://127.0.0.1:9090'] = process.argv.slice(2);

async function get(path) {
  const r = await fetch(`${address}${path}`);
  if (!r.ok) throw new Error(`${path} answered ${r.status}`);
  return r.json();
}

async function counts() {
  const t = (await get('/api/v1/targets')).data;
  const lines = [];
  for (const x of t.activeTargets) lines.push(`target ${x.scrapePool} ${x.labels.instance} ${x.health}`);
  for (const x of t.droppedTargets) lines.push(`dropped ${x.discoveredLabels.job} ${x.discoveredLabels.__address__}`);
  const r = (await get('/api/v1/rules')).data;
  for (const g of r.groups) for (const x of g.rules) lines.push(`rule ${g.name} ${x.name} ${x.type === 'alerting' ? x.state : 'recording'} ${x.health}`);
  console.log(lines.sort().join('\n'));
}

async function wait() {
  // Ready, every target scraped once, then every rule evaluated after that: an alert on a target's health reads it.
  const end = Date.now() + 120000;
  let scraped = 0;
  for (;;) {
    try {
      const ready = await fetch(`${address}/-/ready`);
      if (ready.ok) {
        const t = (await get('/api/v1/targets')).data.activeTargets;
        if (!scraped && t.length && t.every((x) => x.health !== 'unknown')) scraped = Date.now();
        const r = (await get('/api/v1/rules')).data.groups.flatMap((g) => g.rules);
        if (scraped && r.length && r.every((x) => x.health === 'ok' && Date.parse(x.lastEvaluation) > scraped)) {
          console.log(`The server is ready: ${t.length} targets scraped, ${r.length} rules evaluated.`);
          return;
        }
      }
    } catch (e) { /* not up yet */ }
    if (Date.now() > end) throw new Error('The server was not ready in 120 s.');
    await new Promise((res) => setTimeout(res, 1000));
  }
}

const commands = { counts, wait };
if (!commands[command]) {
  console.error(`Unknown command "${command}": counts or wait.`);
  process.exit(2);
}
commands[command]().catch((e) => { console.error(e.message); process.exit(1); });
