import { useRef, type KeyboardEvent } from "react";
import { Mic, MicOff, Send, Square, Volume2, VolumeX } from "lucide-react";
import type { VoiceListeningState } from "../../voice/voice.types";

interface ChatComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  suggestions: string[];
  onSelectSuggestion: (text: string) => void;
  voiceState?: VoiceListeningState;
  voiceElapsedSeconds?: number;
  voiceInterim?: string;
  voiceError?: string | null;
  voiceRepliesEnabled?: boolean;
  isSpeaking?: boolean;
  onStartVoice?: () => void;
  onStopVoice?: () => void;
  onCancelVoice?: () => void;
  onToggleVoiceReplies?: () => void;
  onStopSpeaking?: () => void;
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  suggestions,
  onSelectSuggestion,
  voiceState = "idle",
  voiceElapsedSeconds = 0,
  voiceInterim = "",
  voiceError = null,
  voiceRepliesEnabled = false,
  isSpeaking = false,
  onStartVoice,
  onStopVoice,
  onCancelVoice,
  onToggleVoiceReplies,
  onStopSpeaking
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!streaming && value.trim().length > 0) {
        onSend();
      }
    }
  };

  return (
    <div className="genie-composer-wrap">
      {suggestions.length > 0 && !streaming && (
        <div className="genie-suggestion-row" aria-label="Suggested follow-ups">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              className="chip"
              onClick={() => onSelectSuggestion(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        className="genie-composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (!streaming && value.trim().length > 0) onSend();
        }}
      >
        {(voiceState === "listening" || voiceState === "requesting_permission" || voiceError) && (
          <div
            role="status"
            style={{
              width: "100%",
              fontSize: "0.8rem",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.5rem",
              color: voiceError ? "#b91c1c" : "var(--text-secondary)"
            }}
          >
            <span>
              {voiceError
                ? voiceError
                : voiceState === "requesting_permission"
                  ? "Requesting microphone permission..."
                  : `Listening (${voiceElapsedSeconds}s)... ${voiceInterim}`}
            </span>
            {voiceState === "listening" && onCancelVoice && (
              <button type="button" className="chip" onClick={onCancelVoice}>
                Cancel
              </button>
            )}
          </div>
        )}
        <label htmlFor="genie-chat-input" className="sr-only">
          Message Genie
        </label>
        <textarea
          ref={textareaRef}
          id="genie-chat-input"
          className="genie-textarea"
          rows={1}
          maxLength={2000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Genie to find food, edit your cart or track an order..."
          aria-label="Ask Genie"
        />

        {onToggleVoiceReplies && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={isSpeaking && onStopSpeaking ? onStopSpeaking : onToggleVoiceReplies}
            aria-label={
              isSpeaking
                ? "Stop speaking"
                : voiceRepliesEnabled
                  ? "Disable voice replies"
                  : "Enable voice replies"
            }
            title={isSpeaking ? "Stop Voice" : voiceRepliesEnabled ? "Voice Replies On" : "Voice Replies Off"}
            data-testid="genie-voice-reply-toggle"
          >
            {voiceRepliesEnabled || isSpeaking ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
        )}

        {onStartVoice && voiceState !== "unsupported" && (
          <button
            type="button"
            className={`btn btn-sm ${voiceState === "listening" ? "btn-primary" : "btn-secondary"}`}
            onClick={voiceState === "listening" ? onStopVoice : onStartVoice}
            disabled={streaming}
            aria-label={voiceState === "listening" ? "Stop listening" : "Start voice input"}
            data-testid="genie-mic-btn"
          >
            {voiceState === "listening" ? <MicOff size={14} /> : <Mic size={14} />}
          </button>
        )}

        {streaming ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onStop}
            aria-label="Stop response"
            data-testid="genie-stop-btn"
          >
            <Square size={14} />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={value.trim().length === 0}
            aria-label="Send message"
            data-testid="genie-send-btn"
          >
            <Send size={15} />
            <span>Send</span>
          </button>
        )}
      </form>
    </div>
  );
}
