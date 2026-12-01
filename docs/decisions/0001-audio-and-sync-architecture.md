# ADR-0001: Dual-Deck Web Audio Engine, True Peak Headroom & Hybrid Display Sync

- **Status:** Active
- **Date:** 2026-11-30

## Decision
1. Separate pure deterministic state machine (`src/engine/stateMachine.ts`) from Web Audio execution (`src/engine/audioEngine.ts`).
2. Use 2 persistent `<audio>` elements for songs + 2 for background via `MediaElementAudioSourceNode`, and pre-decoded `AudioBuffer` for jingles.
3. Clamp EBU R128 normalization gain by True Peak headroom: `gainDb = min(-16 - inputI, -1.5 - inputTp)`.
4. Guard master bus with an `AudioWorklet` 4ms Lookahead Peak Limiter (automatic fallback to safe `DynamicsCompressorNode`).
5. Sync `/console` and `/display` via instant `BroadcastChannel` (state + 30Hz EQ) backed by local Express WebSocket (reload snapshot + optional 2nd-device fallback).

## Invariants (Do Not Break)
- State machine never imports DOM or Web Audio globals.
- `/display` never creates an `AudioContext` or plays audio.
- `show.json` and `game-state.json` are always written atomically.
- `/media/*` and `/theme/*` enforce strict base-directory path confinement.
