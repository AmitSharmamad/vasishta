"""The pictures see took, put in beside their results before each model call that reads them."""

import asyncio
import base64
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.messages import AnyMessage, ToolMessage

from vasishta.agent.providers.langchain.pointers import unstamped, words
from vasishta.agent.tools.computer_use import see
from vasishta.config import Config
from vasishta.world.sandbox.files import read

#: Said in a picture's place to a model that reads none.
LEFT_OUT = "The picture is left out: this model reads no pictures. Call see with image false."


def kept(message: AnyMessage) -> str | None:
    """Where the picture a see's result names is kept; none for any other message."""
    if not isinstance(message, ToolMessage) or message.name != see.NAME:
        return None
    answered = json.loads(unstamped(words(message.content)))
    picture = answered.get("picture") if isinstance(answered, dict) else None
    return picture if isinstance(picture, str) else None


@dataclass(frozen=True)
class Pictured:
    config: Config

    async def message(self, message: AnyMessage, *, reads: bool) -> AnyMessage:
        """A see's result with its picture as an image, or with a sentence in its place."""
        path = kept(message)
        if path is None:
            return message
        text = words(message.content)
        if not reads:
            return message.model_copy(update={"content": f"{text}\n{LEFT_OUT}"})
        data = base64.b64encode(await asyncio.to_thread(read, self.config, path)).decode()
        image = {"type": "image", "base64": data, "mime_type": "image/png"}
        return message.model_copy(update={"content": [{"type": "text", "text": text}, image]})


class Pictures(AgentMiddleware[AgentState[None], None, None]):
    """Before each model call, each picture see kept goes in as an image the model reads.

    The checkpoint keeps the picture's path, never the image.
    """

    def __init__(self, config: Config) -> None:
        super().__init__()
        self.pictured = Pictured(config)

    async def awrap_model_call(
        self,
        request: ModelRequest[None],
        handler: Callable[[ModelRequest[None]], Awaitable[ModelResponse[None]]],
    ) -> ModelResponse[None]:
        profile = request.model.profile or {}
        reads = bool(profile.get("image_tool_message"))
        messages = [await self.pictured.message(one, reads=reads) for one in request.messages]
        return await handler(request.override(messages=messages))
