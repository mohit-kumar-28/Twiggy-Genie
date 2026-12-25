import { useCallback, useEffect, useRef, useState } from "react";
import {
  isSpeechRecognitionSupported,
  SpeechRecognitionController
} from "./speechRecognition.service";
import {
  isSpeechSynthesisSupported,
  speakAssistantReply,
  stopSpeaking
} from "./speechSynthesis.service";
import {
  VOICE_MAX_DURATION_SECONDS,
  type SpeechLanguageCode,
  type VoiceListeningState
} from "./voice.types";

export function useVoiceOrdering(options: {
  language: SpeechLanguageCode;
  voiceRepliesEnabled: boolean;
  speechRate?: number;
  preferredVoiceName?: string | null;
  onTranscriptReady: (transcript: string) => void;
}) {
  const recognitionSupported = isSpeechRecognitionSupported();
  const synthesisSupported = isSpeechSynthesisSupported();

  const [state, setState] = useState<VoiceListeningState>(
    recognitionSupported ? "idle" : "unsupported"
  );
  const [interimTranscript, setInterimTranscript] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const controllerRef = useRef<SpeechRecognitionController | null>(null);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current !== null) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearElapsedTimer();
    controllerRef.current?.stop();
  }, [clearElapsedTimer]);

  const cancelListening = useCallback(() => {
    clearElapsedTimer();
    controllerRef.current?.cancel();
    setInterimTranscript("");
    setElapsedSeconds(0);
    setState(recognitionSupported ? "idle" : "unsupported");
  }, [clearElapsedTimer, recognitionSupported]);

  const startListening = useCallback(() => {
    if (!recognitionSupported) {
      setState("unsupported");
      return;
    }
    // Safety invariant: stop assistant playback before opening microphone
    stopSpeaking();
    setIsSpeaking(false);
    setErrorMessage(null);
    setInterimTranscript("");
    setElapsedSeconds(0);
    setState("requesting_permission");

    if (!controllerRef.current) {
      controllerRef.current = new SpeechRecognitionController();
    }

    const started = controllerRef.current.start({
      lang: options.language,
      maxDurationSeconds: VOICE_MAX_DURATION_SECONDS,
      onStateChange: (next) => {
        setState(next);
        if (next === "listening") {
          clearElapsedTimer();
          elapsedTimerRef.current = setInterval(() => {
            setElapsedSeconds((prev) => prev + 1);
          }, 1000);
        } else {
          clearElapsedTimer();
        }
      },
      onTranscript: (interim, finalText) => {
        setInterimTranscript(interim || finalText);
        if (finalText) {
          options.onTranscriptReady(finalText);
        }
      },
      onError: (msg) => {
        clearElapsedTimer();
        setErrorMessage(msg);
      }
    });

    if (!started) {
      setState("unsupported");
    }
  }, [clearElapsedTimer, options, recognitionSupported]);

  const speak = useCallback(
    (text: string) => {
      if (!options.voiceRepliesEnabled || !synthesisSupported) return;
      // Never speak while microphone is active
      if (state === "listening" || state === "requesting_permission") return;
      speakAssistantReply(text, {
        lang: options.language,
        rate: options.speechRate,
        preferredVoiceName: options.preferredVoiceName,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false)
      });
    },
    [options.language, options.preferredVoiceName, options.speechRate, options.voiceRepliesEnabled, state, synthesisSupported]
  );

  const stopPlayback = useCallback(() => {
    stopSpeaking();
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      clearElapsedTimer();
      controllerRef.current?.cleanup();
      stopSpeaking();
    };
  }, [clearElapsedTimer]);

  return {
    recognitionSupported,
    synthesisSupported,
    state,
    interimTranscript,
    errorMessage,
    elapsedSeconds,
    isSpeaking,
    startListening,
    stopListening,
    cancelListening,
    speak,
    stopPlayback
  };
}
