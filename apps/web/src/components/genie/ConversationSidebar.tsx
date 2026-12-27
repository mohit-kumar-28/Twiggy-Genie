import { useMemo, useState } from "react";
import { Archive, MessageSquarePlus, PanelLeftClose, Search } from "lucide-react";
import type { GenieConversationSummary } from "@twiggy-genie/shared";
import { TwiggyLogoMark } from "../brand/TwiggyLogo";
import { Avatar, Skeleton } from "../ui";

interface ConversationSidebarProps {
  conversations: GenieConversationSummary[];
  activeId?: string;
  loading: boolean;
  userName: string;
  userCity: string;
  userDiet: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onArchive: (id: string) => void;
}

function getDateBucket(iso: string): "Today" | "Yesterday" | "Previous 7 days" | "Earlier" {
  const d = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.floor((startToday - startTarget) / 86_400_000);
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays <= 7) return "Previous 7 days";
  return "Earlier";
}

export function ConversationSidebar({
  conversations,
  activeId,
  loading,
  userName,
  userCity,
  userDiet,
  collapsed,
  onToggleCollapse,
  onNewChat,
  onSelect,
  onArchive
}: ConversationSidebarProps) {
  const [search, setSearch] = useState("");

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? conversations.filter((c) => (c.title ?? "New Genie Chat").toLowerCase().includes(q))
      : conversations;

    const buckets: Record<string, GenieConversationSummary[]> = {
      Today: [],
      Yesterday: [],
      "Previous 7 days": [],
      Earlier: []
    };
    for (const c of filtered) {
      buckets[getDateBucket(c.lastMessageAt)].push(c);
    }
    return buckets;
  }, [conversations, search]);

  if (collapsed) {
    return null;
  }

  return (
    <aside className="genie-sidebar" aria-label="Conversation history">
      <div className="genie-sidebar-brand-row">
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", fontWeight: 700, fontSize: "0.92rem" }}>
          <TwiggyLogoMark size={24} />
          <span>Genie Chats</span>
        </span>
        <button
          type="button"
          className="ui-icon-btn ui-icon-btn-ghost"
          onClick={onToggleCollapse}
          aria-label="Collapse conversation sidebar"
        >
          <PanelLeftClose size={16} />
        </button>
      </div>

      <button
        type="button"
        className="btn btn-primary"
        style={{ width: "100%" }}
        onClick={onNewChat}
        data-testid="new-chat-btn"
      >
        <MessageSquarePlus size={16} aria-hidden="true" />
        <span>New Conversation</span>
      </button>

      <div className="genie-sidebar-search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          aria-label="Search conversations"
          placeholder="Search chats..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="genie-conv-list">
        {loading ? (
          <div style={{ display: "grid", gap: "0.5rem", padding: "0.35rem" }}>
            <Skeleton height={34} />
            <Skeleton height={34} />
            <Skeleton height={34} />
          </div>
        ) : conversations.length === 0 ? (
          <p className="muted" style={{ padding: "0.6rem 0.4rem", fontSize: "0.84rem", margin: 0 }}>
            No saved chats yet. Start a conversation to keep track of picks and orders.
          </p>
        ) : (
          (["Today", "Yesterday", "Previous 7 days", "Earlier"] as const).map((bucket) => {
            const list = grouped[bucket];
            if (!list || list.length === 0) return null;
            return (
              <div key={bucket} style={{ marginBottom: "0.85rem" }}>
                <div className="genie-conv-group-label">{bucket}</div>
                {list.map((c) => {
                  const isActive = c.id === activeId;
                  return (
                    <div
                      key={c.id}
                      className={`genie-conv-item ${isActive ? "active" : ""}`}
                    >
                      <button
                        type="button"
                        className="genie-conv-select"
                        onClick={() => onSelect(c.id)}
                      >
                        <span className="genie-conv-title">{c.title ?? "New Genie Chat"}</span>
                      </button>
                      <button
                        type="button"
                        className="genie-conv-archive"
                        onClick={(e) => {
                          e.stopPropagation();
                          onArchive(c.id);
                        }}
                        aria-label={`Archive ${c.title ?? "conversation"}`}
                        title="Archive chat"
                      >
                        <Archive size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>

      <div className="genie-sidebar-footer">
        <Avatar name={userName} size="sm" />
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: "block", fontSize: "0.83rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {userName}
          </strong>
          <span className="muted" style={{ fontSize: "0.75rem" }}>
            {userCity} · {userDiet}
          </span>
        </div>
      </div>
    </aside>
  );
}
