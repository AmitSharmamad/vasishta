"""Re-optimizing a route after a stop is cancelled."""

from optimizer.reoptimize import reoptimize


def test_reoptimize_after_cancel(route, clock):
    route.cancel(route.stops[2])
    plan = reoptimize(route, now=clock.now)
    assert plan.created_at == clock.now()
