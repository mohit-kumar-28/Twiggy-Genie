import type {
  BrowserSpeechRecognitionLike,
  SpeechLanguageCode,
  SpeechRecognitionCtor
} from "./voice.types";

export function getSpeechRecognitionConstructor(
  win: Window = window
): SpeechRecognitionCtor | null {
  const w = win as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(win: Window = window): boolean {
  return getSpeechRecognitionConstructor(win) !== null;
}

export function mapSpeechError(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. You can still type your order normally.";
    case "audio-capture":
      return "No microphone was detected or it is currently unavailable.";
    case "no-speech":
      return "No speech was detected. Please try speaking again or type your request.";
    case "network":
      return "Speech recognition network error. Please check connectivity or type your request.";
    case "aborted":
      return "Voice input was cancelled.";
    default:
      return "Voice recognition could not complete. Please edit or type your message.";
  }
}

export interface SpeechSessionCallbacks {
  lang: SpeechLanguageCode;
  maxDurationSeconds?: number;
  onStateChange: (state: "listening" | "processing" | "transcript_ready" | "error") => void;
  onTranscript: (interim: string, finalText: string) => void;
  onError: (message: string) => void;
}

export class SpeechRecognitionController {
  private recognition: BrowserSpeechRecognitionLike | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private aborted = false;

  start(callbacks: SpeechSessionCallbacks, win: Window = window): boolean {
    const Ctor = getSpeechRecognitionConstructor(win);
    if (!Ctor) {
      callbacks.onError("Speech recognition is not supported in this browser.");
      return false;
    }

    this.cleanup();
    this.aborted = false;

    const rec = new Ctor();
    rec.lang = callbacks.lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let accumulatedFinal = "";

    rec.onstart = () => {
      callbacks.onStateChange("listening");
    };

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? "";
        if (res.isFinal) {
          accumulatedFinal = `${accumulatedFinal} ${text}`.trim();
        } else {
          interim = `${interim} ${text}`.trim();
        }
      }
      callbacks.onTranscript(interim, accumulatedFinal);
    };

    rec.onerror = (event) => {
      this.clearTimer();
      if (this.aborted || event.error === "aborted") {
        return;
      }
      callbacks.onStateChange("error");
      callbacks.onError(mapSpeechError(event.error));
    };

    rec.onend = () => {
      this.clearTimer();
      if (!this.aborted && accumulatedFinal.trim()) {
        callbacks.onStateChange("transcript_ready");
      }
    };

    this.recognition = rec;
    const maxSec = callbacks.maxDurationSeconds ?? 30;
    this.maxTimer = setTimeout(() => {
      this.stop();
    }, maxSec * 1000);

    rec.start();
    return true;
  }

  stop(): void {
    this.clearTimer();
    try {
      this.recognition?.stop();
    } catch {
      // Ignore already stopped state
    }
  }

  cancel(): void {
    this.aborted = true;
    this.clearTimer();
    try {
      this.recognition?.abort();
    } catch {
      // Ignore abort errors
    }
    this.recognition = null;
  }

  cleanup(): void {
    this.cancel();
  }

  private clearTimer(): void {
    if (this.maxTimer !== null) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
  }
}
