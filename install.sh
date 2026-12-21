#!/usr/bin/env bash
# Vasishta on a machine that has Docker and git, in one line:
#
#   curl -fsSL https://raw.githubusercontent.com/AmitSharmamad/vasishta/main/install.sh | bash
#
# It fetches the project into ~/.vasishta, asks for the model key, builds
# the image, and starts the database, the embedder, the sandbox, the server and the UI (the
# root compose.yaml), showing each step as it passes. Run again, it updates and restarts.
# VASISHTA_REPO and VASISHTA_HOME name another source and another folder; VASISHTA_MODEL_KEY,
# when set, is taken in place of the question.
set -eu

REPO="${VASISHTA_REPO:-https://github.com/AmitSharmamad/vasishta.git}"
DIR="${VASISHTA_HOME:-$HOME/.vasishta}"
MODEL="openrouter:deepseek/deepseek-v4.1-flash-1214"
# The public store, whose catalog the Store window lists.
MARKETPLACE="https://raw.githubusercontent.com/AmitSharmamad/vasishta-store/main"
LOG="$(mktemp -t vasishta-install.XXXXXX)"
TOTAL=9
DONE=0
WIDTH=24
# How many two-second looks a part is given to come up.
TRIES=150

bar() {
  local filled=$((DONE * WIDTH / TOTAL)) cells="" i
  for ((i = 0; i < WIDTH; i++)); do
    if ((i < filled)); then cells+="█"; else cells+="░"; fi
  done
  printf '%s' "$cells"
}

failed() {
  printf '\r\033[K  ✗ %s\n\n' "$1"
  tail -n 25 "$LOG"
  printf '\nThe full log is %s\n' "$LOG"
  exit 1
}

# One step: its command runs with its output in the log, the bar turning while it does.
step() {
  local title="$1" marks='|/-\' turn=0 pid
  shift
  "$@" >>"$LOG" 2>&1 </dev/null &
  pid=$!
  if [ -t 1 ]; then
    while kill -0 "$pid" 2>/dev/null; do
      printf '\r\033[K  %s %d/%d  %s %s' "$(bar)" "$DONE" "$TOTAL" "$title" "${marks:turn++%4:1}"
      sleep 0.2
    done
  fi
  wait "$pid" || failed "$title"
  DONE=$((DONE + 1))
  printf '\r\033[K  ✓ %s\n' "$title"
}

until_up() {
  local tries=0
  until "$@"; do
    tries=$((tries + 1))
    [ "$tries" -lt "$TRIES" ] || return 1
    sleep 2
  done
}

found() {
  docker info && docker compose version && git --version
}

fetched() {
  if [ -d "$DIR/.git" ]; then
    git -C "$DIR" pull --ff-only
  else
    git clone --depth 1 "$REPO" "$DIR"
  fi
}

# The answer is read from the terminal itself: the script arrives on the standard input.
asked() {
  [ -f "$DIR/vasishta/.env" ] && return
  if [ -z "${VASISHTA_MODEL_KEY:-}" ]; then
    read -r -s -p "  The OpenRouter key for the model: " VASISHTA_MODEL_KEY </dev/tty
    printf '\n'
  fi
}

written() {
  [ -f "$DIR/vasishta/.env" ] && return
  (
    umask 077
    {
      printf 'VASISHTA_MODEL=%s\n' "$MODEL"
      printf 'VASISHTA_MODEL_KEY=%s\n' "$VASISHTA_MODEL_KEY"
      printf 'VASISHTA_MASTER_KEY=%s\n' "$(head -c 32 /dev/urandom | base64 | tr '+/' '-_')"
      printf 'VASISHTA_MARKETPLACE=%s\n' "$MARKETPLACE"
    } >"$DIR/vasishta/.env"
  )
}

built() {
  docker compose build
}

database() {
  docker compose up -d --wait postgres
}

pulled() {
  docker compose exec -T embedder ollama pull "$1"
}

embedder() {
  local model
  model="$(docker compose run --rm --no-deps -T server printenv VASISHTA_EMBEDDER_MODEL)"
  docker compose up -d embedder
  until_up pulled "$model"
}

# The sandbox runs as nobody, leaves each run's outputs in out/, and reads installed tools in tools/.
sandbox() {
  mkdir -p vasishta/files vasishta/out vasishta/tools
  chmod 777 vasishta/out
  docker compose up -d sandbox
}

answers() {
  docker compose exec -T server bun -e "await fetch('$1')"
}

server() {
  docker compose up -d server
  until_up answers http://127.0.0.1:8000/setup
}

ui() {
  docker compose up -d ui
  until_up answers http://127.0.0.1:3000/
}

main() {
  printf '\n  Vasishta\n\n'
  asked
  step "Docker and git found" found
  step "Project fetched into $DIR" fetched
  cd "$DIR"
  step "Settings written to vasishta/.env" written
  step "Image built (the long one, some minutes)" built
  step "Database up, tables made" database
  step "Embedder up, its model pulled" embedder
  step "Sandbox up" sandbox
  step "Server up" server
  step "UI up" ui
  printf '\n  %s %d/%d\n\n  Open http://localhost:3000 and sign in as admin, password admin.\n' \
    "$(bar)" "$DONE" "$TOTAL"
  printf '  To stop: cd %s && docker compose down\n\n' "$DIR"
}

main
