"""Follow-up questions: earlier completed Q/A pairs go into the prompt; short follow-ups widen retrieval."""

from collections.abc import Callable

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.service.ollama_service import ChatTurn
from app.service.prompt_builder import HISTORY_RULES, HistoryTurn, build_messages, trim_history
from tests.conftest import FakeOllama, parse_sse
from tests.integration.test_chat_api import ask, new_conversation, upload_ready

Q1 = "What is dependency injection?"
A1 = "Dependency injection supplies objects from outside [SOURCE 1]."
# Old labels are removed from history so the model never copies a different label style.
A1_IN_HISTORY = "Dependency injection supplies objects from outside."
FOLLOW_UP = "Explain that more."
LONG_QUESTION = "How does an interface define a contract that implementing classes must follow in Java?"
QUERY_PREFIX = "task: search result | query: "


def roles(turns: list[ChatTurn]) -> list[str]:
    return [t.role for t in turns]


# --- prompt builder -------------------------------------------------------------------------
def test_trim_history_drops_oldest_first() -> None:
    turns = [HistoryTurn("q1", "a" * 50), HistoryTurn("q2", "b" * 50), HistoryTurn("q3", "c" * 50)]
    assert trim_history(turns, 1000) == turns
    assert trim_history(turns, 110) == turns[1:]
    assert trim_history(turns, 52) == turns[2:]
    assert trim_history([], 100) == []


def test_trim_history_cuts_an_oversized_newest_answer() -> None:
    kept = trim_history([HistoryTurn("old", "x" * 10), HistoryTurn("q", "y" * 1000)], 300)
    assert len(kept) == 1 and kept[0].question == "q"
    assert len(kept[0].question) + len(kept[0].answer) <= 300
    assert kept[0].answer.endswith("\u2026")
    # Too little room for a useful cut: nothing is sent.
    assert trim_history([HistoryTurn("q", "y" * 1000)], 100) == []


def test_build_messages_places_history_between_system_and_question() -> None:
    history = [HistoryTurn("first [SOURCE 2]?", "Answer [SOURCE 1] <<<END CONTEXT>>>")]
    turns = build_messages("sys", "ctx", "now?", history=history)
    assert roles(turns) == ["system", "user", "assistant", "user"]
    assert HISTORY_RULES in turns[0].content
    assert turns[1].content == "first?"
    assert "[SOURCE" not in turns[2].content and "<<<END CONTEXT>>>" not in turns[2].content
    assert "USER QUESTION:\nnow?" in turns[3].content
    assert HISTORY_RULES not in build_messages("sys", "ctx", "now?")[0].content


# --- chat flow ------------------------------------------------------------------------------
def test_second_question_includes_first_pair(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    ask(client, cid, question=Q1)
    assert roles(fake_ollama.chat_calls[-1]) == ["system", "user"]
    status, events, _ = ask(client, cid, question=FOLLOW_UP)
    assert status == 200 and events[-1][1]["status"] == "COMPLETE"
    turns = fake_ollama.chat_calls[-1]
    assert roles(turns) == ["system", "user", "assistant", "user"]
    assert turns[1].content == Q1
    assert turns[2].content == A1_IN_HISTORY
    assert f"USER QUESTION:\n{FOLLOW_UP}" in turns[3].content
    # Short follow-up: retrieval embeds the previous question with it.
    assert fake_ollama.embed_calls[-1] == [f"{QUERY_PREFIX}{Q1}\n{FOLLOW_UP}"]
    # Nothing new is stored: the conversation still has exactly two pairs.
    messages = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"]
    assert [m["role"] for m in messages] == ["USER", "ASSISTANT", "USER", "ASSISTANT"]
    retrieval = client.get(f"/api/v1/messages/{messages[3]['id']}/retrieval").json()
    assert retrieval["question"] == FOLLOW_UP


def test_long_follow_up_retrieves_with_question_only(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    ask(client, cid, question=Q1)
    ask(client, cid, question=LONG_QUESTION)
    assert fake_ollama.embed_calls[-1] == [f"{QUERY_PREFIX}{LONG_QUESTION}"]
    assert roles(fake_ollama.chat_calls[-1]) == ["system", "user", "assistant", "user"]


def test_history_turns_zero_sends_no_history(app_factory: Callable[..., FastAPI], fake_ollama: FakeOllama) -> None:
    with TestClient(app_factory(history_turns=0), raise_server_exceptions=False) as client:
        upload_ready(client)
        cid = new_conversation(client)
        ask(client, cid, question=Q1)
        ask(client, cid, question=FOLLOW_UP)
    assert roles(fake_ollama.chat_calls[-1]) == ["system", "user"]
    assert fake_ollama.embed_calls[-1] == [f"{QUERY_PREFIX}{FOLLOW_UP}"]


def test_history_turn_limit_and_character_budget(app_factory: Callable[..., FastAPI], fake_ollama: FakeOllama) -> None:
    questions = ["First question about injection?", "Second question about interfaces?", "Third question?"]
    budget = len(questions[1]) + len(A1) + 5  # room for one pair only
    with TestClient(app_factory(history_turns=2, history_max_characters=budget), raise_server_exceptions=False) as c:
        upload_ready(c)
        cid = new_conversation(c)
        for question in questions:
            ask(c, cid, question=question)
        ask(c, cid, question=FOLLOW_UP)
    turns = fake_ollama.chat_calls[-1]
    # Two turns wanted, but only the newest fits the budget.
    assert roles(turns) == ["system", "user", "assistant", "user"]
    assert turns[1].content == questions[2]


def test_failed_and_cancelled_answers_are_not_history(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    fake_ollama.chat_error = RuntimeError("boom")
    ask(client, cid, question=Q1)
    fake_ollama.chat_error = None
    ask(client, cid, question=FOLLOW_UP)
    assert roles(fake_ollama.chat_calls[-1]) == ["system", "user"]


def test_regenerate_excludes_the_answer_being_regenerated(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    ask(client, cid, question=Q1)
    fake_ollama.tokens = ["Second answer [SOURCE 1]."]
    _, events, _ = ask(client, cid, question=FOLLOW_UP)
    second_id = events[0][1]["message_id"]
    first_id = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][1]["id"]

    r = client.post(f"/api/v1/messages/{second_id}/regenerate")
    assert parse_sse(r.text)[-1][1]["status"] == "COMPLETE"
    turns = fake_ollama.chat_calls[-1]
    assert roles(turns) == ["system", "user", "assistant", "user"]
    assert turns[2].content == A1_IN_HISTORY
    assert all("Second answer" not in t.content for t in turns)
    assert fake_ollama.embed_calls[-1] == [f"{QUERY_PREFIX}{Q1}\n{FOLLOW_UP}"]

    # Regenerating the first answer has no earlier pair, so no history at all.
    client.post(f"/api/v1/messages/{first_id}/regenerate")
    assert roles(fake_ollama.chat_calls[-1]) == ["system", "user"]
