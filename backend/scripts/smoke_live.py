"""Live smoke test against a running backend and REAL Ollama models (not part of pytest).

Usage (backend already running, e.g. on port 8010):
    uv run python scripts/smoke_live.py --base http://127.0.0.1:8010 [--internet]

It uploads a small generated PDF, waits for indexing, asks a question, a follow-up,
a calculator question, and (with --internet) a news question. Prints a short report.
"""

import argparse
import json
import sys
import time
from typing import Any

import httpx
import pymupdf

TEXT = (
    "Project Akkhara policy handbook.\n\n"
    "The internal ticket code for laptop repairs is XQ-7731. Repairs are approved by the IT desk within two days.\n\n"
    "Dependency injection supplies objects from outside a class, which makes classes easier to test."
)


def make_pdf() -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_textbox(pymupdf.Rect(50, 50, 550, 800), TEXT, fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


def stream(client: httpx.Client, url: str, body: dict[str, Any] | None) -> dict[str, Any]:
    result: dict[str, Any] = {"tokens": "", "tools": [], "events": []}
    with client.stream("POST", url, json=body, timeout=300) as response:
        if response.headers.get("content-type", "").startswith("application/json"):
            response.read()
            return {"error": response.json(), "status": response.status_code}
        event = None
        for line in response.iter_lines():
            if line.startswith("event: "):
                event = line[7:]
            elif line.startswith("data: ") and event:
                data = json.loads(line[6:])
                result["events"].append(event)
                if event == "token":
                    result["tokens"] += data["content"]
                elif event == "tool" and data["status"] != "running":
                    result["tools"].append(f"{data['name']}:{data['status']}:{data['summary']}")
                elif event in ("done", "cancelled", "error", "metadata", "sources"):
                    result[event] = data
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:8000")
    parser.add_argument("--internet", action="store_true")
    args = parser.parse_args()
    api = f"{args.base}/api/v1"
    ok = True
    with httpx.Client(timeout=60) as client:
        status = client.get(f"{api}/system/status").json()
        print("status:", status["ollama"]["status"], status["chat_model"], status["embedding_model"]["availability"])
        tools = client.put(
            f"{api}/tools/settings", json={"tools_enabled": True, "internet_tools_enabled": args.internet}
        ).json()
        print("tools: model_supports_tools =", tools["model_supports_tools"], "| notice:", tools["notice"])

        up = client.post(
            f"{api}/documents/upload", files=[("files", ("akkhara-smoke.pdf", make_pdf(), "application/pdf"))]
        ).json()
        doc_id = up["items"][0]["id"]
        for _ in range(120):
            doc = client.get(f"{api}/documents/{doc_id}").json()
            if doc["status"] != "PROCESSING":
                break
            time.sleep(1)
        print("document:", doc["status"], "chunks =", doc.get("chunk_count"), doc.get("error_message") or "")
        ok &= doc["status"] == "READY"

        cid = client.post(f"{api}/conversations", json={}).json()["id"]
        url = f"{api}/conversations/{cid}/messages"
        base = {"document_scope": "all", "document_ids": []}

        checks = [
            ("RAG", {"question": "What is the ticket code for laptop repairs?", **base}),
            ("follow-up", {"question": "Who approves them?", **base}),
            ("calculator", {"question": "What is 15% of 2400?", **base}),
        ]
        if args.internet:
            news = "What is the latest news about artificial intelligence?"
            checks.append(("news", {"question": news, **base}))

        for name, body in checks:
            started = time.perf_counter()
            r = stream(client, url, body)
            seconds = time.perf_counter() - started
            if "error" in r and "events" not in r:
                print(f"[{name}] HTTP error:", r)
                ok = False
                continue
            sources = [
                (s["label"], s.get("match_type"), round(s["cosine_distance"], 3))
                for s in r.get("sources", {}).get("items", [])
            ]
            final = r.get("done") or r.get("cancelled") or r.get("error")
            print(f"\n[{name}] {seconds:.1f}s  tools={r['tools']}  sources={sources}")
            print("  answer:", (final or {}).get("content", final)[:400] if isinstance(final, dict) else final)
            ok &= "done" in r

        retrieval = client.get(f"{api}/messages/{client.get(url).json()['items'][1]['id']}/retrieval").json()
        print(
            "\ninspector:",
            retrieval["retrieved_count"],
            "chunks,",
            [(c["rank"], c["match_type"]) for c in retrieval["chunks"]],
        )
        client.delete(f"{api}/documents/{doc_id}")
        client.delete(f"{api}/conversations/{cid}")
    print("\nRESULT:", "PASS" if ok else "CHECK OUTPUT")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
