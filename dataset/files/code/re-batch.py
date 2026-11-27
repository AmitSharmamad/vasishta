"""POST /v2/optimize/batch: many routes in one call, behind the batch_optimize flag."""

#: The flag that turns the endpoint on, off for everyone by default.
FLAG = "batch_optimize"
#: The most routes one call may plan.
MAX_ROUTES = 500
