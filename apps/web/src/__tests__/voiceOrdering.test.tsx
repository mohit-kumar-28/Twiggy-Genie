import { describe, expect, it, vi } from "vitest";
import {
  isSpeechRecognitionSupported,
  mapSpeechError,
  SpeechRecognitionController
} from "../voice/speechRecognition.service";
import {
  pickPreferredVoice,
  sanitizeSpokenText,
  speakAssistantReply,
  stopSpeaking
} from "../voice/speechSynthesis.service";

describe("Phase 12C Voice Ordering (Mocked Browser Speech APIs)", () => {
  it("detects unsupported browser speech recognition gracefully", () => {
    const fakeWin = {} as Window;
    expect(isSpeechRecognitionSupported(fakeWin)).toBe(false);
    const ctrl = new SpeechRecognitionController();
    const onError = vi.fn();
    const started = ctrl.start(
      {
        lang: "en-IN",
        onStateChange: vi.fn(),
        onTranscript: vi.fn(),
        onError
      },
      fakeWin
    );
    expect(started).toBe(false);
    expect(onError).toHaveBeenCalled();
  });

  it("handles interim & final transcripts, en-IN/hi-IN config, stop, cancel & cleanup", () => {
    const instances: Array<{
      lang: string;
      onstart: (() => void) | null;
      onresult: ((e: unknown) => void) | null;
      onerror: ((e: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    }> = [];

    class MockSpeechRecognition {
      lang = "";
      interimResults = false;
      continuous = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn(() => {
        this.onstart?.();
      });
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
    }

    const fakeWin = { SpeechRecognition: MockSpeechRecognition } as unknown as Window;
    expect(isSpeechRecognitionSupported(fakeWin)).toBe(true);

    const ctrl = new SpeechRecognitionController();
    const states: string[] = [];
    const transcripts: Array<[string, string]> = [];

    ctrl.start(
      {
        lang: "hi-IN",
        onStateChange: (s) => states.push(s),
        onTranscript: (i, f) => transcripts.push([i, f]),
        onError: vi.fn()
      },
      fakeWin
    );

    const rec = instances[0]!;
    expect(rec.lang).toBe("hi-IN");
    expect(states).toContain("listening");

    // Interim transcript does not trigger transcript_ready
    rec.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: false, 0: { transcript: "Mujhe paneer", confidence: 0.8 } }]
    });
    expect(states).not.toContain("transcript_ready");

    // Final transcript populates editable transcript
    rec.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: "Mujhe paneer wrap chahiye", confidence: 0.95 } }]
    });
    rec.stop();
    expect(transcripts.at(-1)?.[1]).toBe("Mujhe paneer wrap chahiye");
    expect(states).toContain("transcript_ready");

    ctrl.cleanup();
    expect(rec.abort).toHaveBeenCalled();
  });

  it("maps microphone permission denial cleanly", () => {
    expect(mapSpeechError("not-allowed")).toMatch(/permission was denied/i);
    expect(mapSpeechError("audio-capture")).toMatch(/no microphone/i);
  });

  it("sanitizes spoken replies and supports voice selection & stopSpeaking", () => {
    expect(sanitizeSpokenText("Token tg_secret_123 **Total ₹250**")).toBe("Token Total 250 rupees");

    const speakMock = vi.fn();
    const cancelMock = vi.fn();
    const fakeVoices = [
      { name: "En US", lang: "en-US" },
      { name: "Hi IN", lang: "hi-IN" }
    ] as unknown as SpeechSynthesisVoice[];
    expect(pickPreferredVoice(fakeVoices, "hi-IN")?.name).toBe("Hi IN");

    const fakeWin = {
      speechSynthesis: {
        speak: speakMock,
        cancel: cancelMock,
        getVoices: () => fakeVoices
      }
    } as unknown as Window;

    const origUtterance = globalThis.SpeechSynthesisUtterance;
    globalThis.SpeechSynthesisUtterance = class {
      text: string;
      lang = "";
      rate = 1;
      voice: unknown = null;
      constructor(t: string) {
        this.text = t;
      }
    } as unknown as typeof SpeechSynthesisUtterance;

    try {
      const ok = speakAssistantReply("Your total is ₹300", { lang: "hi-IN", rate: 1.1 }, fakeWin);
      expect(ok).toBe(true);
      expect(cancelMock).toHaveBeenCalled();
      expect(speakMock).toHaveBeenCalled();
      stopSpeaking(fakeWin);
      expect(cancelMock).toHaveBeenCalledTimes(2);
    } finally {
      globalThis.SpeechSynthesisUtterance = origUtterance;
    }
  });
});
