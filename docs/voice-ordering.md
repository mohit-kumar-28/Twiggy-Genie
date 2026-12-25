# Voice Ordering & Safety (Phase 12C)

## Voice Input & Output Flow

```mermaid
flowchart LR
  Mic["Explicit Mic Click"] --> StopTTS["Stop Speech Synthesis"]
  StopTTS --> SR["SpeechRecognition (en-IN / hi-IN, max 30s)"]
  SR --> Composer["Editable ChatComposer Transcript"]
  Composer --> Send["Explicit User Send -> /api/genie/chat/stream"]
  Send --> Reply["Validated Assistant Reply"]
  Reply --> TTS["Optional speechSynthesis (Sanitized)"]
```

## Safety & Compatibility
- **No Auto-Listen / No Auto-Submit**: Microphone activates only on explicit button click; transcripts populate the editable composer and require explicit submission.
- **No Voice Playback Loop**: `useVoiceOrdering` stops `speechSynthesis` before starting recognition.
- **Verification**: `npm run verify:voice` (4 mocked browser Speech API test suites). Real hardware microphone verification requires an interactive browser session with microphone permission.
