"""Tool settings API and the chat tool loop (decision D-19)."""

import json

from fastapi.testclient import TestClient

from app.service.ollama_service import ToolCallRequest
from tests.conftest import FakeOllama
from tests.integration.test_chat_api import ask, new_conversation, upload_ready


def test_tools_settings_round_trip(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.tool_capable = True
    body = client.get("/api/v1/tools").json()
    assert body["tools_enabled"] is True and body["internet_tools_enabled"] is False
    assert body["model_supports_tools"] is True and body["notice"] is None
    by_name = {t["name"]: t for t in body["tools"]}
    assert by_name["calculator"]["available"] and not by_name["get_news"]["available"]
    assert by_name["get_news"]["internet"] is True
    assert body["mcp_servers"] == [] and "/" not in body["mcp_config_file"] and "\\" not in body["mcp_config_file"]

    r = client.put("/api/v1/tools/settings", json={"tools_enabled": True, "internet_tools_enabled": True})
    assert r.status_code == 200 and r.json()["internet_tools_enabled"] is True
    assert {t["name"]: t for t in r.json()["tools"]}["get_news"]["available"] is True
    assert client.put("/api/v1/tools/settings", json={"tools_enabled": True}).status_code == 422


def test_tools_notice_for_models_without_tool_support(client: TestClient, fake_ollama: FakeOllama) -> None:
    body = client.get("/api/v1/tools").json()
    assert body["model_supports_tools"] is False and "cannot call tools" in body["notice"]
    assert not any(t["available"] for t in body["tools"])


def test_chat_runs_a_tool_then_answers(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.tool_capable = True
    upload_ready(client)
    fake_ollama.tool_script = [
        [ToolCallRequest(name="calculator", arguments={"expression": "6 * 7"})],
        ["The answer is 42 ", "[SOURCE 1]."],
    ]
    cid = new_conversation(client)
    status, events, _ = ask(client, cid, question="What is 6 times 7?")
    assert status == 200
    names = [e for e, _ in events]
    assert names[0] == "metadata" and events[0][1]["tools_enabled"] is True
    tool_events = [d for e, d in events if e == "tool"]
    assert [t["status"] for t in tool_events] == ["running", "done"]
    assert tool_events[-1]["name"] == "calculator" and tool_events[-1]["summary"] == "= 42"
    assert events[-1][0] == "done" and events[-1][1]["content"] == "The answer is 42 [SOURCE 1]."
    # Tool result went back fenced, and internet tools were not offered.
    second_round = fake_ollama.chat_calls[1]
    assert second_round[-1].role == "tool" and "<<<TOOL RESULT>>>" in second_round[-1].content
    assert "get_news" not in fake_ollama.tools_offered[0] and "calculator" in fake_ollama.tools_offered[0]

    message = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][-1]
    assert message["tool_calls"][0]["name"] == "calculator" and message["tool_calls"][0]["status"] == "done"


def test_tools_allow_chat_without_documents(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.tool_capable = True
    fake_ollama.tool_script = [["Hello! You have no documents yet."]]
    status, events, _ = ask(client, new_conversation(client), question="Hi there")
    assert status == 200 and events[0][1]["retrieval_count"] == 0
    assert events[-1][1]["content"] == "Hello! You have no documents yet."


def test_without_tools_no_documents_is_still_an_error(client: TestClient, fake_ollama: FakeOllama) -> None:
    status, _, r = ask(client, new_conversation(client))
    assert status == 422 and r.json()["error"]["code"] == "NO_READY_DOCUMENTS"


def test_tool_rounds_are_bounded(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.tool_capable = True
    loop = [ToolCallRequest(name="current_datetime", arguments={})]
    fake_ollama.tool_script = [loop] * 4 + [["Done."]]
    status, events, _ = ask(client, new_conversation(client), question="time?")
    assert status == 200 and events[-1][1]["content"] == "Done."
    assert len([1 for e, d in events if e == "tool" and d["status"] == "done"]) == 4
    assert fake_ollama.tools_offered[-1] == []  # final round offers no tools


def test_model_cannot_call_internet_tool_when_off(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.tool_capable = True
    fake_ollama.tool_script = [[ToolCallRequest(name="get_news", arguments={"topic": "x"})], ["ok"]]
    _, events, _ = ask(client, new_conversation(client), question="news?")
    done = next(d for e, d in events if e == "tool" and d["status"] != "running")
    assert done["status"] == "error" and "off" in done["summary"].lower()


def test_tool_calls_column_round_trips_as_json(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.tool_capable = True
    fake_ollama.tool_script = [[ToolCallRequest(name="list_documents", arguments={})], ["None yet."]]
    cid = new_conversation(client)
    ask(client, cid, question="What documents do I have?")
    calls = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][-1]["tool_calls"]
    assert calls[0]["summary"] == "No documents" and json.loads(calls[0]["arguments"]) == {}


def test_tool_json_written_in_the_answer_is_run_and_removed(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.tool_capable = True
    call_json = '{"name": "calculator", "arguments": {"expression": "6*7"}}'
    fake_ollama.tool_script = [
        [
            "I will use the calculator. ",
            call_json,
            ToolCallRequest("calculator", {"expression": "6*7"}, text=call_json),
        ],
        [" The result is 42."],
    ]
    _, events, _ = ask(client, new_conversation(client), question="6 times 7?")
    tool = [d for e, d in events if e == "tool" and d["status"] == "done"]
    assert tool and tool[0]["summary"] == "= 42"
    final = events[-1][1]["content"]
    assert '"name"' not in final and final.endswith("The result is 42.")
