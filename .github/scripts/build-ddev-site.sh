#!/usr/bin/env bash
# Builds the metrics server the suite runs against, in a DDEV project of type
# generic: the official release of the server (its tarball checked against the
# release's sha256sums), served as a daemon of the web container at
# https://<PROJECT_NAME>.ddev.site, with the test setup of this pack (site/):
# its configuration (it scrapes itself, the pack's tiny made-up exporter, an
# address where nothing listens, a target dropped by relabelling and one from a
# file) and its rules (one alert firing, one pending, one inactive, a recording
# rule). The made-up exporter runs as a second daemon (Node.js 24).
#
# Settings (environment variables, all optional):
#   PROJECT_NAME      the DDEV project name                          (default prometheussteps)
#   SITE_DIR          the project folder                             (default a new temporary folder)
#   SERVER_VERSION    the release of the server                      (default 3.17.0; the long-term line: 3.13.7)
#   MEMORY_LIMIT      the memory cap of the web container            (default 1g)
#   START_LOCK        a lock file held (flock) while the project starts, on a machine where other
#                     builds start projects too                    (default none)
#   COUNTS_ONLY       1: build nothing; print what the server holds (targets, rules and their
#                     states), to compare runs
#
# The server has no accounts: nothing to add or remove. Nothing is installed
# that the server does not bring: no hosted service and no account anywhere.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-prometheussteps}"
SERVER_VERSION="${SERVER_VERSION:-3.17.0}"
MEMORY_LIMIT="${MEMORY_LIMIT:-1g}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
SITE_URL="https://${PROJECT_NAME}.ddev.site"

mkdir -p "$SITE_DIR"
SITE_DIR="$(cd "$SITE_DIR" && pwd)"
cd "$SITE_DIR"

# A command in the web container, with stdin closed (an open stdin pipe keeps
# some tools waiting for input).
in_web() {
  ddev exec "$1" </dev/null
}

if [ "${COUNTS_ONLY:-}" = "1" ]; then
  in_web 'cd /var/www/html && node --no-warnings bin/site.mjs counts'
  exit 0
fi

# A project of this name somewhere else is somebody else's: never touch it.
if ddev describe "$PROJECT_NAME" -j </dev/null >/dev/null 2>&1; then
  EXISTING="$(ddev describe "$PROJECT_NAME" -j </dev/null 2>/dev/null | python3 -c "import json,sys; print(json.load(sys.stdin)['raw']['approot'])" || true)"
  if [ -n "$EXISTING" ] && [ "$EXISTING" != "$SITE_DIR" ]; then
    echo "A DDEV project named $PROJECT_NAME already lives at $EXISTING. Choose another PROJECT_NAME, or delete that project first." >&2
    exit 1
  fi
fi

# A generic project with no database container: the web container runs no web
# server of its own; the router sends ports 80 and 443 of the project's address
# to the server on port 9090.
ddev config --project-type=generic --webserver-type=generic --docroot="" --project-name="$PROJECT_NAME" \
  --nodejs-version=24 --omit-containers=db </dev/null

cat > .ddev/metrics-serve.sh <<'SERVE'
#!/usr/bin/env bash
# Serves the metrics server on port 9090, with its data in data/ and the test
# setup (prometheus.yml, rules/, targets/). It waits for the binary rather than fail.
cd /var/www/html && [ -x bin/prometheus ] || { sleep 5; exit 1; }
exec bin/prometheus --config.file=prometheus.yml --storage.tsdb.path=data --storage.tsdb.retention.time=1d \
  --web.listen-address=0.0.0.0:9090 --web.external-url="https://${DDEV_HOSTNAME%%,*}/"
SERVE
chmod +x .ddev/metrics-serve.sh
cat > .ddev/config.prometheus.yaml <<'CONFIG'
# The metrics server in this project. The web container serves no files of its
# own: the router sends ports 80 and 443 of the project's address to the server
# on port 9090, which the web container runs as a daemon, beside the made-up
# exporter of the test setup on port 9101.
web_extra_exposed_ports:
  - name: prometheus
    container_port: 9090
    http_port: 80
    https_port: 443
web_extra_daemons:
  - name: prometheus
    command: "bash /var/www/html/.ddev/metrics-serve.sh"
    directory: /var/www/html
  - name: exporter
    command: "node /var/www/html/exporter/exporter.mjs"
    directory: /var/www/html
CONFIG
# A memory cap, so a build on a shared machine never takes more than its share.
cat > .ddev/docker-compose.memory.yaml <<MEM
services:
  web:
    mem_limit: ${MEMORY_LIMIT}
MEM

# The test setup and the site script, before the first start.
rm -rf rules targets exporter bin data prometheus.yml
cp -a "$REPO_DIR/site/." .
mkdir -p bin

if [ -n "${START_LOCK:-}" ]; then
  flock -x "$START_LOCK" ddev start -y </dev/null
else
  ddev start -y </dev/null
fi

# The release for the container's architecture, checked against the release's
# own sha256sums; only the server's binary is kept.
in_web "set -e; cd /var/www/html/bin; case \"\$(uname -m)\" in x86_64) arch=amd64 ;; aarch64) arch=arm64 ;; *) echo \"No release for \$(uname -m)\" >&2; exit 1 ;; esac; \
  tgz=prometheus-${SERVER_VERSION}.linux-\${arch}.tar.gz; base=https://github.com/prometheus/prometheus/releases/download/v${SERVER_VERSION}; \
  curl -fsSL -o \"\$tgz\" \"\$base/\$tgz\"; curl -fsSL -o sha256sums.txt \"\$base/sha256sums.txt\"; \
  grep \" \$tgz\$\" sha256sums.txt | sha256sum -c -; tar xzf \"\$tgz\" --strip-components=1 prometheus-${SERVER_VERSION}.linux-\${arch}/prometheus; \
  rm -f \"\$tgz\" sha256sums.txt; ./prometheus --version | head -1"
ddev exec "supervisorctl restart webextradaemons:prometheus >/dev/null 2>&1; true" </dev/null
in_web 'cd /var/www/html && node --no-warnings bin/site.mjs wait'

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$SITE_URL" >> "$GITHUB_ENV"
fi
echo "Built the metrics server ${SERVER_VERSION} at $SITE_URL"
