# The four parts, each run from its own folder: the database on 5436, the server on 8000
# (config.py), the UI on 3000, and the desktop, which attaches to the UI on 3000 when one
# is up and otherwise runs the frontend itself on a free port.
.PHONY: setup db server ui desktop store

# A fresh checkout made runnable: dependencies, an .env to fill, the database with its
# tables, the UI catalog exported for the server to read, and the Store's packages built.
# Fill vasishta/.env before `make server`.
setup:
	cd vasishta && uv sync
	cd frontend && bun install
	cd desktop && bun install
	test -f vasishta/.env || cp vasishta/.env.example vasishta/.env
	$(MAKE) db
	cd frontend && bun run catalog:export
	$(MAKE) store

db:
	docker compose -f vasishta/compose.yaml up -d

server:
	cd vasishta && uv run vasishta

# The packages that come with Vasishta (apps/), built into installable .agent files with the
# catalog the Store lists them from (apps/dist/catalog.json). Needs the frontend's packages.
store:
	bun apps/build.ts

ui:
	cd frontend && VASISHTA_AGENT_URL=http://127.0.0.1:8000 bun run dev --port 3000

desktop:
	cd desktop && VASISHTA_API_URL=http://127.0.0.1:8000 bun run start
