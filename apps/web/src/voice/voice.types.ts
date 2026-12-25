export type VoiceListeningState =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "processing"
  | "transcript_ready"
  | "error"
  | "unsupported";

export type SpeechLanguageCode = "en-IN" | "hi-IN";

export interface VoiceTranscriptResult {
  interimTranscript: string;
  finalTranscript: string;
  isFinal: boolean;
}

export interface BrowserSpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface SpeechRecognitionResultEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string; confidence: number };
  }>;
}

export type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionLike;

export const VOICE_MAX_DURATION_SECONDS = 30;
