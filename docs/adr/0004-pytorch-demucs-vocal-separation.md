---
type: Architecture Decision Record
title: 'ADR-0004: PyTorch Demucs for Local Vocal Separation (superseded by ADR-0006)'
description: Decision to run Facebook's Demucs AI model locally on the companion server for offline karaoke vocal isolation.
resource: server/
tags: [adr, ai, demucs, audio-separation, pytorch]
status: deprecated
generated:
  at: 2026-09-27T10:00:00Z
  by: previous-agent
verified:
  by: claude-code
  at: 2026-10-18T00:00:00Z
  method: 'compared with server/src/plugins/melodiq/services/separator.ts; model has drifted, see Status note'
---

# ADR-0004: Use PyTorch/Demucs (audio-separator) for On-Device Vocal Separation

## Status

**Superseded by [ADR-0006](0006-audio-separator-onnx-whisper-alignment.md)** (2026-11-15). Kept for history.

> The core decision (local `audio-separator` subprocess, no cloud API) still holds. The model is no longer Demucs: the server runs `audio-separator[cpu]` with the ONNX model `UVR-MDX-NET-Inst_HQ_3.onnx`, and lyric alignment uses `whisper-timestamped`. ADR-0006 records that stack.

## Context

Melodiq requires separated vocal and instrumental audio tracks for karaoke gameplay. Most songs are downloaded as mixed stereo files (via yt-dlp). Running vocal separation on a cloud service would require internet access, introduce per-use costs, and violate the offline-first design goal.

## Decision

Use the **`audio-separator`** Python package (which wraps Facebook's Demucs model via PyTorch) executed by the companion server as a local subprocess. The model runs entirely on the host machine's CPU (or GPU if available).

## Alternatives Considered

- **Cloud separation APIs (e.g., Spleeter API, Moises)**: Require internet, have usage limits, and introduce cost and privacy concerns.
- **Spleeter (local)**: Older architecture with lower separation quality than Demucs; less actively maintained.
- **WASM-based models**: WebAssembly audio separation models exist but are far too slow (minutes per song) and cannot match Demucs quality.

## Consequences

**Positive**:

- High-quality separation (Demucs HTDemucs model produces near-professional results).
- Fully offline; no API keys or internet required after initial model download.
- Compatible with GPU acceleration (CUDA, MPS on macOS) for faster processing.

**Negative**:

- First-run requires downloading the PyTorch model (~1 GB).
- CPU-only processing is slow (3–10 minutes per song on typical hardware).
- Requires a Python 3.10+ virtual environment on the host machine.
- Server must manage subprocess lifecycle and handle process crashes gracefully.
