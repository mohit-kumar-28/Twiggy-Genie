import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, MapPin, Menu, ShoppingBag, Sparkles, X } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { TwiggyLogoMark } from "../components/brand/TwiggyLogo";
import { ChatComposer } from "../components/genie/ChatComposer";
import { ConversationSidebar } from "../components/genie/ConversationSidebar";
import { DishRecommendationCard } from "../components/genie/DishRecommendationCard";
import {
  AgentErrorCard,
  CancellationCard,
  HighValueApprovalCard,
  LiveOrderTrackingCard,
  OrderPreviewCard,
  OrderSuccessCard
} from "../components/genie/GenieActionCards";
import { GenieCartPanel } from "../components/genie/GenieCartPanel";
import { GenieWelcome } from "../components/genie/GenieWelcome";
import { SafeMarkdown } from "../components/genie/SafeMarkdown";
import { ToolActivity } from "../components/genie/ToolActivity";
import { Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useGenieChat } from "../hooks/useGenieChat";
import { useVoiceOrdering } from "../voice/useVoiceOrdering";

export function GeniePage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { auth } = useAuth();
  const { addItem, cart, itemCount, openDrawer } = useCart();

  const [input, setInput] = useState(() => {
    try {
      const draft = sessionStorage.getItem("twiggy_draft_prompt");
      if (draft) {
        sessionStorage.removeItem("twiggy_draft_prompt");
        return draft;
      }
    } catch {
      // ignore storage failure
    }
    return "";
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [voiceRepliesEnabled, setVoiceRepliesEnabled] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const voice = useVoiceOrdering({
    language: "en-IN",
    voiceRepliesEnabled,
    onTranscriptReady: (transcript) => setInput(transcript)
  });

  const {
    conversations,
    activeConversation,
    messages,
    convState,
    suggestions,
    loadingHistory,
    loadingConv,
    streaming,
    streamingText,
    liveTools,
    agentError,
    lastFailedInput,
    sendMessage,
    stopStreaming,
    archiveConversation
  } = useGenieChat(conversationId);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, streamingText, liveTools.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!auth) return null;

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || streaming) return;
    if (!overrideText) setInput("");
    setCartNotice(null);

    const newConvId = await sendMessage(text);
    if (newConvId && !conversationId) {
      navigate(`/genie/${encodeURIComponent(newConvId)}`, { replace: true });
    }
  };

  const handleAddDish = async (dishId: string) => {
    setAddingDishId(dishId);
    setCartNotice(null);
    try {
      const ok = await addItem({ dishId, quantity: 1 });
      if (ok) {
        setCartNotice("Added to your cart.");
      }
    } finally {
      setAddingDishId(null);
    }
  };

  const filteredSuggestions = useMemo(() => {
    if (agentError || streaming) return [];
    const lastAssistant = [...messages].reverse().find((m) => m.role === "ASSISTANT");
    const hasOrderableRecs = Boolean(
      lastAssistant?.recommendations?.some(
        (d) => d.can_order_now !== false && d.is_open !== false && d.is_available !== false
      )
    );
    const hasNonEmptyCart = Boolean(cart && cart.items.length > 0);
    const hasTrackableOrder = Boolean(lastAssistant?.trackingOrderId || lastAssistant?.placedOrder);

    return suggestions.filter((s) => {
      const lower = s.toLowerCase();
      if (/first|second|third|add the/.test(lower) && !hasOrderableRecs) return false;
      if (/(preview order|review order|make it two|view cart|edit cart)/.test(lower) && !hasNonEmptyCart) {
        return false;
      }
      if (/yes,?\s*(place|confirm)|confirm order/.test(lower) && convState !== "AWAITING_ORDER_CONFIRMATION" && convState !== "AWAITING_HIGH_VALUE_CONFIRMATION") {
        return false;
      }
      if (/track/.test(lower) && !hasTrackableOrder) return false;
      return true;
    });
  }, [agentError, streaming, messages, cart, suggestions, convState]);
  const copyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId((curr) => (curr === msgId ? null : curr)), 1800);
    } catch {
      // ignore clipboard unavailability
    }
  };

  return (
    <div className="genie-shell" data-testid="genie-page">
      {/* Desktop Left Sidebar */}
      <ConversationSidebar
        conversations={conversations}
        activeId={conversationId}
        loading={loadingHistory}
        userName={auth.user.name}
        userCity={auth.profile.city}
        userDiet={auth.profile.diet}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(true)}
        onNewChat={() => {
          setMobileDrawerOpen(false);
          navigate("/genie");
        }}
        onSelect={(id) => {
          setMobileDrawerOpen(false);
          navigate(`/genie/${encodeURIComponent(id)}`);
        }}
        onArchive={(id) => {
          void archiveConversation(id).then(() => {
            if (conversationId === id) navigate("/genie");
          });
        }}
      />

      {/* Mobile Conversation Drawer */}
      {mobileDrawerOpen && (
        <div
          className="modal-backdrop"
          style={{ justifyContent: "flex-start", padding: 0 }}
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="genie-mobile-drawer"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Conversations"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.75rem 1rem", borderBottom: "1px solid var(--border)" }}>
              <strong>Conversations</strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close conversations drawer"
              >
                <X size={16} />
              </button>
            </div>
            <ConversationSidebar
              conversations={conversations}
              activeId={conversationId}
              loading={loadingHistory}
              userName={auth.user.name}
              userCity={auth.profile.city}
              userDiet={auth.profile.diet}
              collapsed={false}
              onToggleCollapse={() => setMobileDrawerOpen(false)}
              onNewChat={() => {
                setMobileDrawerOpen(false);
                navigate("/genie");
              }}
              onSelect={(id) => {
                setMobileDrawerOpen(false);
                navigate(`/genie/${encodeURIComponent(id)}`);
              }}
              onArchive={(id) => void archiveConversation(id)}
            />
          </div>
        </div>
      )}

      {/* Center Conversation Area */}
      <div className="genie-main">
        <header className="genie-chat-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
            <button
              type="button"
              className="ui-icon-btn ui-icon-btn-secondary genie-mobile-only"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open conversations"
            >
              <Menu size={16} />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                className="ui-icon-btn ui-icon-btn-secondary genie-desktop-only"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand sidebar"
              >
                <Menu size={16} />
              </button>
            )}
            <Sparkles size={16} style={{ color: "var(--color-accent-text)", flexShrink: 0 }} aria-hidden="true" />
            <strong className="genie-header-title">
              {activeConversation?.title ?? "Genie AI"}
            </strong>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span className="tag-soft" style={{ fontSize: "0.78rem" }}>
              <MapPin size={12} aria-hidden="true" /> {auth.profile.city}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm genie-compact-cart-btn"
              onClick={openDrawer}
              aria-label="Open cart"
            >
              <ShoppingBag size={14} />
              <span>{itemCount}</span>
            </button>
          </div>
        </header>

        <div className="genie-messages" role="log" aria-live="polite" aria-relevant="additions">
          {loadingConv ? (
            <div style={{ display: "grid", gap: "0.75rem", padding: "1rem" }} role="status" aria-label="Loading conversation">
              <Skeleton height={24} width="60%" />
              <Skeleton height={68} width="85%" />
              <Skeleton height={24} width="45%" />
            </div>
          ) : messages.length === 0 && !streaming ? (
            <GenieWelcome
              userName={auth.user.name}
              city={auth.profile.city}
              diet={auth.profile.diet}
              allergens={auth.profile.allergens}
              budget={auth.profile.budget}
              onSelectPrompt={(p) => void handleSend(p)}
            />
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`genie-msg-row ${msg.role === "USER" ? "user" : "assistant"}`}
              >
                {msg.role === "ASSISTANT" && (
                  <div className="genie-assistant-avatar" aria-hidden="true">
                    <TwiggyLogoMark size={26} />
                  </div>
                )}

                <div className={`genie-bubble ${msg.role === "USER" ? "user" : "assistant"}`}>
                  {msg.role === "ASSISTANT" && msg.toolTrace && msg.toolTrace.length > 0 && (
                    <ToolActivity
                      items={msg.toolTrace.map((t) => ({
                        toolName: t.toolName,
                        label: t.label,
                        status: t.status,
                        durationMs: t.durationMs,
                        summary: t.summary
                      }))}
                    />
                  )}

                  <div className="genie-msg-text">
                    {msg.role === "ASSISTANT" ? (
                      <SafeMarkdown content={msg.content} />
                    ) : (
                      msg.content
                    )}
                  </div>

                  {msg.recommendations && msg.recommendations.length > 0 && (
                    <div className="genie-rec-grid">
                      {msg.recommendations.map((dish) => (
                        <DishRecommendationCard
                          key={dish.dish_id}
                          dish={dish}
                          adding={addingDishId === dish.dish_id}
                          onAdd={(id) => void handleAddDish(id)}
                        />
                      ))}
                    </div>
                  )}

                  {msg.orderPreview && convState === "AWAITING_ORDER_CONFIRMATION" && (
                    <OrderPreviewCard
                      preview={msg.orderPreview}
                      disabled={streaming}
                      onConfirm={() => void handleSend("Yes, place it")}
                      onRefreshPreview={() => void handleSend("Preview my order")}
                      onCancel={() => void handleSend("Cancel")}
                    />
                  )}

                  {msg.highValueMessage && convState === "AWAITING_HIGH_VALUE_CONFIRMATION" && (
                    <HighValueApprovalCard
                      message={msg.highValueMessage}
                      disabled={streaming}
                      onConfirm={() => void handleSend("Yes, confirm")}
                      onCancel={() => void handleSend("No")}
                    />
                  )}

                  {msg.placedOrder && <OrderSuccessCard order={msg.placedOrder} />}

                  {msg.trackingOrderId && (
                    <LiveOrderTrackingCard
                      orderId={msg.trackingOrderId}
                      onRequestCancel={() => void handleSend("Cancel my order")}
                    />
                  )}

                  {convState === "AWAITING_CANCELLATION_CONFIRMATION" &&
                    msg === messages[messages.length - 1] && (
                      <CancellationCard
                        disabled={streaming}
                        onConfirm={() => void handleSend("Yes")}
                        onKeep={() => void handleSend("No")}
                      />
                    )}

                  {msg.role === "ASSISTANT" && (
                    <div className="genie-msg-foot">
                      <span className="muted" style={{ fontSize: "0.72rem" }}>
                        {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <button
                        type="button"
                        className="genie-copy-btn"
                        onClick={() => void copyMessage(msg.id, msg.content)}
                        aria-label="Copy response"
                      >
                        {copiedMsgId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {streaming && (
            <div className="genie-msg-row assistant">
              <div className="genie-assistant-avatar" aria-hidden="true">
                <TwiggyLogoMark size={26} />
              </div>
              <div className="genie-bubble assistant" data-testid="genie-streaming-bubble">
                {liveTools.length > 0 && <ToolActivity items={liveTools} />}
                <div className="genie-msg-text">
                  {streamingText ? (
                    <SafeMarkdown content={streamingText} />
                  ) : (
                    <span className="genie-thinking-dots">Checking verified options…</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {cartNotice && (
            <div className="alert alert-success" role="status" style={{ padding: "0.55rem 0.85rem" }}>
              {cartNotice}
            </div>
          )}

          {agentError && (
            <AgentErrorCard
              code={agentError.code}
              message={agentError.message}
              retryAfterSeconds={agentError.retryAfterSeconds}
              onRetry={lastFailedInput ? () => void handleSend(lastFailedInput) : undefined}
            />
          )}

          <div ref={bottomRef} />
        </div>

        <ChatComposer
          value={input}
          onChange={setInput}
          onSend={() => void handleSend()}
          onStop={stopStreaming}
          streaming={streaming}
          suggestions={filteredSuggestions}
          onSelectSuggestion={(s) => void handleSend(s)}
          voiceState={voice.state}
          voiceElapsedSeconds={voice.elapsedSeconds}
          voiceInterim={voice.interimTranscript}
          voiceError={voice.errorMessage}
          voiceRepliesEnabled={voiceRepliesEnabled}
          isSpeaking={voice.isSpeaking}
          onStartVoice={voice.startListening}
          onStopVoice={voice.stopListening}
          onCancelVoice={voice.cancelListening}
          onToggleVoiceReplies={() => setVoiceRepliesEnabled((v) => !v)}
          onStopSpeaking={voice.stopPlayback}
        />
      </div>

      {/* Desktop Right Cart Panel */}
      <GenieCartPanel
        reviewDisabled={streaming}
        onReviewOrder={() => void handleSend("Checkout")}
      />
    </div>
  );
}
