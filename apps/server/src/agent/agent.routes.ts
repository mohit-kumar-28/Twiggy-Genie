import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  CreateConversationRequestSchema,
  GenieChatRequestSchema,
  sanitizeStreamEvent
} from "@twiggy-genie/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { requireAuth } from "../middleware/authenticate.js";
import { AppError } from "../utils/errors.js";
import {
  createConversation,
  deleteConversation,
  getConversationDetail,
  listConversations
} from "./conversation/conversation.service.js";
import { runGenieChatTurn } from "./execution/agentRunner.js";

export function createGenieRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post("/conversations", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = CreateConversationRequestSchema.parse(req.body ?? {});
      const conversation = await createConversation(prisma, req.auth!.userId, body.title);
      res.status(201).json({ success: true, data: { conversation } });
    } catch (err) {
      next(err);
    }
  });

  router.get("/conversations", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const conversations = await listConversations(prisma, req.auth!.userId);
      res.status(200).json({ success: true, data: { conversations } });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/conversations/:conversationId",
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const conversation = await getConversationDetail(
          prisma,
          req.auth!.userId,
          String(req.params.conversationId)
        );
        res.status(200).json({ success: true, data: { conversation } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/conversations/:conversationId",
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await deleteConversation(
          prisma,
          req.auth!.userId,
          String(req.params.conversationId)
        );
        res.status(200).json({ success: true, data: { deleted: true } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post("/chat", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = GenieChatRequestSchema.parse(req.body ?? {});
      const data = await runGenieChatTurn({ prisma, clock }, req.auth!.userId, body);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post("/chat/stream", async (req: Request, res: Response, next: NextFunction) => {
    let body;
    try {
      body = GenieChatRequestSchema.parse(req.body ?? {});
    } catch (err) {
      next(err);
      return;
    }

    // Verify conversation ownership before opening SSE stream
    if (body.conversationId) {
      try {
        await getConversationDetail(prisma, req.auth!.userId, body.conversationId);
      } catch (err) {
        next(err);
        return;
      }
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const abortController = new AbortController();
    let closed = false;
    req.on("close", () => {
      closed = true;
      abortController.abort();
    });

    const writeEvent = (eventName: string, id: number, payload: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${eventName}\nid: ${id}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const heartbeat = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(": heartbeat\n\n");
      }
    }, 15_000);

    try {
      const result = await runGenieChatTurn(
        {
          prisma,
          clock,
          stream: true,
          abortSignal: abortController.signal,
          onEvent: (ev) => writeEvent(ev.type, ev.sequence, ev)
        },
        req.auth!.userId,
        body
      );

      // For deterministic pending-action paths that don't invoke streamText, ensure text & cards emit cleanly
      if (result.order) {
        const ev = sanitizeStreamEvent({
          type: "order.placed",
          eventId: randomUUID(),
          conversationId: result.conversationId,
          messageId: result.messageId,
          sequence: 900,
          timestamp: new Date().toISOString(),
          data: { order: result.order }
        });
        writeEvent(ev.type, ev.sequence, ev);
      } else if (result.state === "AWAITING_HIGH_VALUE_CONFIRMATION") {
        const ev = sanitizeStreamEvent({
          type: "order.additional_confirmation_required",
          eventId: randomUUID(),
          conversationId: result.conversationId,
          messageId: result.messageId,
          sequence: 900,
          timestamp: new Date().toISOString(),
          data: { message: result.message.content }
        });
        writeEvent(ev.type, ev.sequence, ev);
      } else if (result.state === "ORDER_CANCELLED") {
        const ev = sanitizeStreamEvent({
          type: "order.cancelled",
          eventId: randomUUID(),
          conversationId: result.conversationId,
          messageId: result.messageId,
          sequence: 900,
          timestamp: new Date().toISOString(),
          data: { message: result.message.content }
        });
        writeEvent(ev.type, ev.sequence, ev);
      }

      if (result.usage.modelRequests === 0) {
        const textEv = sanitizeStreamEvent({
          type: "assistant.text.completed",
          eventId: randomUUID(),
          conversationId: result.conversationId,
          messageId: result.messageId,
          sequence: 901,
          timestamp: new Date().toISOString(),
          data: { text: result.message.content }
        });
        writeEvent(textEv.type, textEv.sequence, textEv);

        const doneEv = sanitizeStreamEvent({
          type: "agent.completed",
          eventId: randomUUID(),
          conversationId: result.conversationId,
          messageId: result.messageId,
          sequence: 902,
          timestamp: new Date().toISOString(),
          data: {
            conversationId: result.conversationId,
            messageId: result.messageId,
            state: result.state,
            suggestions: result.suggestions,
            usage: result.usage
          }
        });
        writeEvent(doneEv.type, doneEv.sequence, doneEv);
      }
    } catch (err) {
      if (!closed) {
        const appErr =
          err instanceof AppError
            ? err
            : new AppError(500, "AGENT_ERROR", "Unable to complete request.");
        const errEv = sanitizeStreamEvent({
          type: "agent.error",
          eventId: randomUUID(),
          conversationId: body.conversationId ?? "unknown",
          sequence: 999,
          timestamp: new Date().toISOString(),
          data: {
            code: appErr.code,
            message: appErr.message,
            ...(appErr.details?.retryAfterSeconds !== undefined
              ? { retryAfterSeconds: appErr.details.retryAfterSeconds }
              : {})
          }
        });
        writeEvent(errEv.type, errEv.sequence, errEv);
      }
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) res.end();
    }
  });

  return router;
}
