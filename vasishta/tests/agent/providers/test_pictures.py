"""A picture see kept goes in as an image to a model that reads pictures, else as a sentence."""

import json
from pathlib import Path

from langchain_core.messages import ToolMessage

from tests.world.fakes import Embedder, host_for
from vasishta.agent.providers.langchain.pictures import LEFT_OUT, Pictured
from vasishta.world.security.encryption import Encryption


async def test_a_picture_goes_in_as_an_image_or_as_a_sentence(
    encryption: Encryption, folder: Path
) -> None:
    host = host_for(Embedder().app, encryption, files=folder)
    (folder / "seen.png").write_bytes(b"\x89PNG")
    text = "[result#9801971717c5]\n" + json.dumps({"window": "plan", "picture": "/files/seen.png"})
    seen = ToolMessage(text, tool_call_id="s1", name="see")
    pictured = Pictured(host.config)
    shown = await pictured.message(seen, reads=True)
    assert isinstance(shown.content, list)
    assert shown.content[1] == {"type": "image", "base64": "iVBORw==", "mime_type": "image/png"}
    told = await pictured.message(seen, reads=False)
    assert told.content == f"{text}\n{LEFT_OUT}"
    other = ToolMessage(json.dumps({"picture": "/files/seen.png"}), tool_call_id="m1", name="mouse")
    assert await pictured.message(other, reads=True) is other
