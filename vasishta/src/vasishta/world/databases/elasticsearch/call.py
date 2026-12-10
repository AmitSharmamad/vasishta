"""An Elasticsearch call as the agent writes it: a service by name, and one request to its API."""

from typing import Literal

from pydantic import BaseModel, Field, JsonValue


class ElasticsearchCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] = Field(
        description="The method the API names for the request."
    )
    path: str = Field(
        description="The API's path, starting with '/': '/tasks/_search', '/_query' for ES|QL, "
        "'/_bulk'."
    )
    query: dict[str, str] = Field(
        default_factory=dict, description="The query parameters, as {'size': '20'}."
    )
    body: JsonValue = Field(
        default=None,
        description="The body as the API takes it: {'query': {'match': {'title': 'milk'}}}. For "
        "_bulk and _msearch a list, each item sent on a line of its own.",
    )
