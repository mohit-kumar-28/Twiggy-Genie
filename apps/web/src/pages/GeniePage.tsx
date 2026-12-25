import { useEffect, useRef, useState } from "react";
import { MapPin, Menu, ShoppingBag, Sparkles, X } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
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
import { ToolActivity } from "../components/genie/ToolActivity";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useGenieChat } from "../hooks/useGenieChat";
import { useVoiceOrdering } from "../voice/useVoiceOrdering";

export function GeniePage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { auth } = useAuth();
  const { addItem, itemCount, openDrawer } = useCart();

  const [input, setInput] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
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
              className="btn btn-secondary btn-sm genie-mobile-only"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open conversations"
            >
              <Menu size={16} />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                className="btn btn-secondary btn-sm genie-desktop-only"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand sidebar"
              >
                <Menu size={16} />
              </button>
            )}
            <Sparkles size={17} color="#ff6b35" />
            <strong className="genie-header-title">
              {activeConversation?.title ?? "Genie AI"}
            </strong>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span className="tag-soft" style={{ fontSize: "0.78rem" }}>
              <MapPin size={12} style={{ verticalAlign: "middle" }} /> {auth.profile.city}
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
            <p className="muted" style={{ textAlign: "center", padding: "2rem" }}>
              Loading conversation...
            </p>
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

                  <div className="genie-msg-text">{msg.content}</div>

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
                </div>
              </div>
            ))
          )}

          {streaming && (
            <div className="genie-msg-row assistant">
              <div className="genie-bubble assistant" data-testid="genie-streaming-bubble">
                {liveTools.length > 0 && <ToolActivity items={liveTools} />}
                <div className="genie-msg-text">
                  {streamingText || "Thinking..."}
                </div>
              </div>
            </div>
          )}

          {cartNotice && (
            <div className="alert alert-success" role="status" style={{ padding: "0.5rem 0.75rem" }}>
              {cartNotice}
            </div>
          )}

          {agentError && (
            <AgentErrorCard
              code={agentError.code}
              message={agentError.message}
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
          suggestions={suggestions}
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
