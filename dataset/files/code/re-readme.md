# route-engine

Route optimization, ETAs and the dispatch API behind Loomhaul.

- `src/optimizer/`: the route optimizer behind `POST /v2/optimize`.
- `src/eta/`: the ETA model.
- `src/geocoding/`: the client for Meridian Maps.
- `migrations/`: database migrations, run at deploy.
- `alarms/`: alarm rules. Each pages the on-call.
