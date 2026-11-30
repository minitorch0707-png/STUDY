# Local AI benchmark · November 23, 2026

**Verified on this Mac:** Apple M4 MacBook Air, 16 GB unified memory, Ollama 0.40.17 on Metal. The installed Qwen3 4B and nomic-embed-text models ran through a temporary service bound to loopback, with Ollama cloud disabled. No paid inference API was involved. The repo's managed and external Ollama engine URLs also use loopback. Downloads, paid entitlement checks and any eventual sync have separate infrastructure considerations.

| Synthetic task | First streamed text | Total time | Output speed | Result |
| --- | ---: | ---: | ---: | --- |
| Tutor, cold | 6.16 s | 24.95 s | 6.65 tokens/s | Hit 125-token cap before delivering the requested answer |
| Syllabus, warm | 1.09 s | 19.03 s | 6.97 tokens/s | Hit cap before returning JSON |
| Feedback, warm | 0.97 s | 18.85 s | 6.99 tokens/s | Hit cap before returning the weighted result |
| Embedding, first call | — | 2.68 s | — | 768 dimensions |

A repeat with Qwen's explicit /no_think directive and the same 125-token cap also truncated all three answers. The model was already loaded on that repeat, including the first task. First streamed text arrived in 0.86–1.12 s and generation ran at 7.22–7.46 tokens/s. The second embedding request took 0.077 s.

**Interpretation:** The 4B model fits and runs locally. The short test cap reproduced a reliability problem worth investigating with LectureLab’s real prompts and model configuration. Measure time to the first useful answer, completion rate, citation correctness, structured output validity and GPU placement with the actual app. Check what comes back in content versus thinking, try structured JSON for syllabus extraction, and use deterministic grade math. The installed vision model directory did not include Gemma, so photo understanding was not benchmarked. These direct-engine tests did not measure full document ingestion, retrieval, or tutor resume.

See the included JSONL files for raw timings and benchmark.py for the repeatable synthetic workload. No course material was sent to the model.
