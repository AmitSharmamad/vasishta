"""The model's reasoning read off a message, wherever the provider put it."""

from langchain_core.messages import AIMessage

from vasishta.agent.http.events import thinking


def test_reasoning_is_read_from_its_field_and_from_its_blocks() -> None:
    blocks: list[str | dict[str, object]] = [
        {"type": "thinking", "thinking": "look first"},
        {"type": "reasoning", "reasoning": "then ask"},
        {"type": "reasoning", "reasoning": " "},
        {"type": "text", "text": "hello"},
    ]
    assert thinking(AIMessage(content=blocks)) == "look first\nthen ask"
    field = AIMessage(content="hello", additional_kwargs={"reasoning_content": "weigh it"})
    assert thinking(field) == "weigh it"
    assert thinking(AIMessage(content="hello")) == ""
