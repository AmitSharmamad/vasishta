#!/usr/bin/env bash
# Vasishta taken off a machine that install.sh put it on:
#
#   bash ~/.vasishta/uninstall.sh
#
# It asks once, then removes the containers, their volumes (the database, the embedder's
# model, the installed apps), the two images built here, and the folder itself.
# VASISHTA_HOME names another folder, as it does for install.sh.
set -eu

DIR="${VASISHTA_HOME:-$HOME/.vasishta}"

# The answer is read from the terminal itself, as install.sh reads the key.
agreed() {
  local answer
  printf '  This removes Vasishta, every chat, service and file in it, and %s.\n' "$DIR"
  read -r -p "  Type yes to go on: " answer </dev/tty
  [ "$answer" = yes ]
}

containers() {
  docker compose --project-directory "$DIR" down --volumes
}

images() {
  docker image rm vasishta vasishta-sandbox
}

folder() {
  rm -rf "$DIR"
}

main() {
  printf '\n  Vasishta\n\n'
  agreed || exit 0
  containers
  images
  cd "$HOME"
  folder
  printf '\n  Vasishta is removed.\n\n'
}

main
