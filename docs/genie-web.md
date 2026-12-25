# Genie Web Application Architecture

The Genie web interface (`/genie` and `/genie/:conversationId`) provides a responsive three-column conversational food ordering workspace integrated with Twiggy Genie's live cart, checkout, and SSE order tracking systems.

## 1. Complete Genie Web Architecture

```mermaid
flowchart LR
    U["User Browser (/genie)"] --> SIDE["ConversationSidebar (History & Search)"]
    U --> CHAT["GeniePage Main Chat (Stream + Cards + Composer)"]
    U --> CART["GenieCartPanel (CartContext + Budget Bar)"]
    CHAT -->|"POST /api/genie/chat/stream"| API["Express SSE Stream"]
    CHAT -->|"EventSource /api/orders/:id/events"| TRACK["LiveOrderTrackingCard"]
    CART <-->|"REST + BroadcastChannel"| CARTAPI["/api/cart"]
```

## 2. Responsive Breakpoints & Layout
- **Desktop (`>= 1200px`)**: Three-column grid (`260px` collapsible `ConversationSidebar`, flexible main chat column, `330px` `GenieCartPanel`) with independent scroll regions and sticky bottom `ChatComposer`.
- **Tablet (`768px - 1199px`)**: Collapsible conversation sidebar + main chat column + compact cart drawer button.
- **Mobile (`< 768px`)**: Full-width conversation, slide-out `ConversationSidebar` drawer, `CartDrawer`, and safe-area sticky `ChatComposer`.

## 3. Live Cart & SSE Order Synchronization

```mermaid
flowchart TD
    M["MCP Tool (add_to_cart / place_order)"] -->|"cart.updated / order.placed"| HOOK["useGenieChat"]
    HOOK -->|"refreshCart()"| CTX["CartContext"]
    HOOK -->|"BroadcastChannel"| TAB["Other Browser Tabs"]
    HOOK -->|"orderId"| CARD["LiveOrderTrackingCard"]
    CARD -->|"EventSource /api/orders/:id/events"| SSE["Phase 7 Order Simulator SSE"]
```

## 4. Standard & High-Value Inline Approval Flows

```mermaid
sequenceDiagram
    participant U as User
    participant UI as OrderPreviewCard / HighValueApprovalCard
    participant API as POST /api/genie/chat/stream
    U->>UI: Click "Confirm & Place Order"
    UI->>API: Send "Yes, place it"
    alt Total <= ₹2,000
        API-->>UI: order.placed -> OrderSuccessCard + LiveOrderTrackingCard
    else Total > ₹2,000
        API-->>UI: order.additional_confirmation_required -> HighValueApprovalCard
        U->>UI: Click "Confirm High-Value Order"
        UI->>API: Send "Yes, confirm"
        API-->>UI: order.placed -> OrderSuccessCard + LiveOrderTrackingCard
    end
```

## 5. Accessibility & Safety
- Keyboard navigation (`Enter` to send, `Shift + Enter` for newline, `Escape` to close drawers), semantic buttons, accessible quantity labels, `aria-live="polite"` on the message log, and `prefers-reduced-motion` support.
- Untrusted model text is rendered as plain text (never `dangerouslySetInnerHTML`), and raw confirmation credentials never reach the browser.
