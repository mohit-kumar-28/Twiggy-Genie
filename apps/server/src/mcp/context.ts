import type { ApiTokenType } from "@prisma/client";

export interface McpAuthContext {
  userId: string;
  tokenId: string;
  tokenType: ApiTokenType;
  isEvalUser: boolean;
  requestId: string;
}
