"""Run synthetic LectureLab workloads against an existing loopback Ollama server."""
import argparse
import json
import time
import urllib.request

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=11434)
parser.add_argument("--no-think", action="store_true")
args = parser.parse_args()
base = f"http://127.0.0.1:{args.port}"

def post(path, data):
    request = urllib.request.Request(
        base + path, json.dumps(data).encode(),
        {"Content-Type": "application/json"},
    )
    return urllib.request.urlopen(request, timeout=180)

cases = [
    ("tutor_cold", "Source [Slide 12]: price rises 5%; quantity demanded falls 10%. "
     "Calculate the absolute elasticity, classify demand, and cite the slide. "
     "Answer in two sentences."),
    ("syllabus_warm", "Extract JSON with assignment, due_date, weight_percent and reading "
     "from: Problem Set 3 is due November 27, 2026 and worth 10%. "
     "Read chapter 5 by November 26, 2026. Keep the reading distinct."),
    ("feedback_warm", "Student scored 16/20 on an assignment worth 10%. "
     "Instructor feedback: use the midpoint formula and label your axes. "
     "Give the weighted contribution in percentage points and two review tasks."),
]
for label, prompt in cases:
    start = time.monotonic()
    first = None
    reply = []
    with post("/api/chat", {
        "model": "qwen3:4b", "messages": [{"role": "user", "content": ("/no_think\n" if args.no_think else "") + prompt}],
        "stream": True, "think": False, "options": {"temperature": 0, "num_predict": 125},
    }) as response:
        for line in response:
            result = json.loads(line)
            chunk = result.get("message", {}).get("content", "")
            if chunk and first is None:
                first = time.monotonic() - start
            reply.append(chunk)
    tokens = result.get("eval_count", 0)
    duration = result.get("eval_duration", 0)
    print(json.dumps({
        "case": label, "first_text_s": round(first, 3) if first is not None else None,
        "wall_s": round(time.monotonic() - start, 3), "tokens": tokens,
        "tokens_per_s": round(tokens * 1e9 / duration, 2) if duration else None,
        "load_s": round(result.get("load_duration", 0) / 1e9, 3),
        "done_reason": result.get("done_reason"), "output": "".join(reply).strip(),
    }), flush=True)
start = time.monotonic()
with post("/api/embed", {"model": "nomic-embed-text", "input": ["Elasticity measures responsiveness."]}) as response:
    result = json.load(response)
print(json.dumps({"case": "embedding", "wall_s": round(time.monotonic() - start, 3),
                  "dimensions": len(result["embeddings"][0])}), flush=True)
