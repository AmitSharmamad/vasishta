# The four parts, each run from its own folder: the database on 5436, the server on 8000
# (config.py), the UI on 3000, and the desktop over its own UI on 5454.
.PHONY: db server ui desktop store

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

# The UI on 5454 in its own process group, taken down when the window closes.
desktop:
	set -m; cd frontend && VASISHTA_AGENT_URL=http://127.0.0.1:8000 bun run dev --port 5454 & \
	trap 'kill -- -$$!' EXIT; \
	cd desktop && VASISHTA_WEB_PORT=5454 VASISHTA_API_URL=http://127.0.0.1:8000 bun run start
