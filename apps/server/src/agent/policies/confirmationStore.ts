export interface StoredConfirmationCredential {
  userId: string;
  conversationId: string;
  cartVersion: number;
  confirmationId: string;
  additionalConfirmationId?: string;
  expiresAtMs: number;
}

/**
 * In-memory server-side store keeping raw MCP confirmation credentials strictly
 * outside LLM prompts, Conversation/Message DB rows, and public chat responses.
 * On process restart, pending previews expire safely and require a fresh preview.
 */
class ConfirmationCredentialStore {
  private readonly store = new Map<string, StoredConfirmationCredential>();

  private key(userId: string, conversationId: string): string {
    return `${userId}:${conversationId}`;
  }

  set(entry: StoredConfirmationCredential): void {
    this.store.set(this.key(entry.userId, entry.conversationId), entry);
  }

  get(userId: string, conversationId: string, nowMs: number = Date.now()): StoredConfirmationCredential | null {
    const k = this.key(userId, conversationId);
    const entry = this.store.get(k);
    if (!entry) return null;
    if (nowMs >= entry.expiresAtMs) {
      this.store.delete(k);
      return null;
    }
    return entry;
  }

  delete(userId: string, conversationId: string): void {
    this.store.delete(this.key(userId, conversationId));
  }
}

export const confirmationCredentialStore = new ConfirmationCredentialStore();
