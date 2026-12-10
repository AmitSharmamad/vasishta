"""Before anything is sent: the service is BigQuery's, signed in with Google, its host allowed."""

import json
from dataclasses import dataclass
from urllib.parse import quote

from pydantic import BaseModel, JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.bigquery.call import BigqueryCall, Param
from vasishta.world.databases.bigquery.config import BigqueryConfig
from vasishta.world.security.api.calling import Request, check_url
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.auth import Auth

#: Where every project's queries go.
API = "https://bigquery.googleapis.com/bigquery/v2/projects/"
#: The rows one page carries: a page is read whole before the cap is counted, so it stays small.
PAGE_ROWS = 1000
#: The longest the first answer is held: short, so the job is known before any deadline.
FIRST_MS = 1000


@dataclass(frozen=True)
class Prepared:
    """The call with its checks behind it: the request, the sign-in, the project, the timeouts."""

    request: Request
    #: The Google sign-in, which attaches the user's token to every ask.
    scheme: OAuth
    #: The project's address, under which a job is polled and cancelled.
    project: str
    timeouts: Timeouts


def parameter(param: Param) -> JsonValue:
    """One named value, always as text, a truth in lower case; a NULL has no value at all."""
    given = param.value
    written = json.dumps(given) if isinstance(given, bool) else str(given)
    value: JsonValue = {} if given is None else {"value": written}
    return {"name": param.name, "parameterType": {"type": param.type}, "parameterValue": value}


def waiting_ms(timeouts: Timeouts) -> int:
    """How long one ask waits on the server for the job before it answers unfinished."""
    return round(timeouts.read_s * 1000)


def check(call: BigqueryCall, config: BaseModel, auth: Auth) -> Prepared:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, BigqueryConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a BigQuery project")
    if not isinstance(auth.config, OAuth):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no Google sign-in")
    project = API + quote(config.project, safe=":")
    check_url(project, auth.config.allowed_hosts)
    body: JsonValue = {
        "query": call.statement,
        "useLegacySql": False,
        "parameterMode": "NAMED",
        "queryParameters": [parameter(one) for one in call.params],
        "timeoutMs": min(FIRST_MS, round(config.timeouts.total_s * 1000)),
        "maxResults": PAGE_ROWS,
        "formatOptions": {"useInt64Timestamp": True},
    }
    request = Request(
        method="POST",
        url=f"{project}/queries",
        headers={"content-type": "application/json"},
        body=json.dumps(body, ensure_ascii=False).encode(),
    )
    return Prepared(request, auth.config, project, config.timeouts)
