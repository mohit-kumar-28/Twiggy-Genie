# Collaborative Group Ordering (Phase 12D)

## Group Lifecycle & Secure Checkout

```mermaid
flowchart TD
  Create["Host Creates Group (OPEN)"] --> Invite["32-byte Opaque Invite (SHA-256 stored)"]
  Invite --> Join["Participants Join (Row-Locked Capacity Check)"]
  Join --> Add["Per-Member Diet/Allergen/Budget Add (OPEN)"]
  Add --> Lock["Host Locks Group (LOCKED)"]
  Lock --> Preview["Host Previews (Revalidates Every Member)"]
  Preview --> Place["Host Places Order (+ >₹2,000 2nd Approval) -> ORDERED"]
```

## Security & Concurrency
- **Role Isolation**: Only `HOST` can invite, revoke, remove members, lock/unlock, preview, and place; `MEMBER`s can only edit their own items.
- **Privacy**: Member allergies, emails, and host addresses are never exposed in shared group views or SSE events.
- **Real-Time SSE**: `GET /api/groups/:groupId/events` streams post-commit updates and immediately disconnects removed members.
- **Verification**: `npm run verify:groups` (36 scenarios covered).
