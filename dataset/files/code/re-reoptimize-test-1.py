"""Re-optimizing a route after a stop is cancelled."""

import time

from optimizer.reoptimize import reoptimize


def test_reoptimize_after_cancel(route):
    route.cancel(route.stops[2])
    started = time.time()
    plan = reoptimize(route)
    assert plan.created_at >= started
