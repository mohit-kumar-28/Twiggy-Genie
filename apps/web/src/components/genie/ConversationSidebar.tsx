import { useMemo, useState } from "react";
import { Archive, Compass, MessageSquarePlus, PanelLeftClose, Receipt, Search, User } from "lucide-react";
import { Link } from "react-router-dom";
import type { GenieConversationSummary } from "@twiggy-genie/shared";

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
      <div className="genie-sidebar-top">
        <button
          type="button"
          className="btn btn-primary"
          style={{ flex: 1 }}
          onClick={onNewChat}
          data-testid="new-chat-btn"
        >
          <MessageSquarePlus size={16} />
          <span>New Chat</span>
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onToggleCollapse}
          aria-label="Collapse conversation sidebar"
        >
          <PanelLeftClose size={16} />
        </button>
      </div>

      <div className="genie-sidebar-search">
        <Search size={14} color="#6b7280" />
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
          <p className="muted" style={{ padding: "0.5rem" }}>Loading chats...</p>
        ) : conversations.length === 0 ? (
          <p className="muted" style={{ padding: "0.5rem", fontSize: "0.84rem" }}>
            No recent chats yet. Start a conversation!
          </p>
        ) : (
          (["Today", "Yesterday", "Previous 7 days", "Earlier"] as const).map((bucket) => {
            const list = grouped[bucket];
            if (!list || list.length === 0) return null;
            return (
              <div key={bucket} style={{ marginBottom: "0.75rem" }}>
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
                        aria-current={isActive ? "page" : undefined}
                      >
                        <span className="genie-conv-title">
                          {c.title ?? "New Genie Chat"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="genie-conv-archive"
                        onClick={() => onArchive(c.id)}
                        aria-label={`Archive conversation ${c.title ?? "chat"}`}
                        title="Archive conversation"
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
        <div className="genie-sidebar-links">
          <Link to="/discover" className="genie-side-link">
            <Compass size={14} /> Discover
          </Link>
          <Link to="/orders" className="genie-side-link">
            <Receipt size={14} /> Orders
          </Link>
          <Link to="/profile" className="genie-side-link">
            <User size={14} /> Profile
          </Link>
        </div>
        <div className="muted" style={{ fontSize: "0.78rem", marginTop: "0.4rem" }}>
          {userName} · {userCity} · {userDiet}
        </div>
      </div>
    </aside>
  );
}
