import type { PrismaClient } from "@prisma/client";
import {
  AddGroupCartItemSchema,
  CreateGroupInviteSchema,
  CreateGroupOrderSchema,
  JoinGroupOrderSchema,
  PlaceGroupOrderSchema,
  UpdateGroupCartItemSchema,
  UpdateGroupOrderSchema
} from "@twiggy-genie/shared";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import { groupEventBus, type PublishedGroupEvent } from "./groupEvents.service.js";
import {
  addGroupCartItem,
  createGroupInvite,
  createGroupOrder,
  getGroupOrderDetails,
  getInvitePreview,
  joinGroupOrder,
  listUserGroups,
  lockOrUnlockGroupOrder,
  placeGroupOrder,
  previewGroupOrder,
  removeGroupCartItem,
  removeGroupMember,
  revokeGroupInvite,
  setGroupMemberReady,
  updateGroupCartItem,
  updateGroupOrderSettings
} from "./groupOrder.service.js";

export function createGroupRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post("/", validateBody(CreateGroupOrderSchema), async (req, res, next) => {
    try {
      const data = await createGroupOrder(prisma, req.auth!.userId, req.body, clock);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get("/", async (req, res, next) => {
    try {
      const groups = await listUserGroups(prisma, req.auth!.userId);
      res.status(200).json({ success: true, data: { groups } });
    } catch (err) {
      next(err);
    }
  });

  router.get("/invite/:token", async (req, res, next) => {
    try {
      const data = await getInvitePreview(prisma, String(req.params.token), clock);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post("/join", validateBody(JoinGroupOrderSchema), async (req, res, next) => {
    try {
      const data = await joinGroupOrder(
        prisma,
        req.auth!.userId,
        req.body.inviteToken,
        req.body.personalBudgetRupees,
        clock
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:groupId", async (req, res, next) => {
    try {
      const data = await getGroupOrderDetails(prisma, req.auth!.userId, String(req.params.groupId), clock);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/:groupId", validateBody(UpdateGroupOrderSchema), async (req, res, next) => {
    try {
      const data = await updateGroupOrderSettings(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        req.body,
        clock
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:groupId/invites", validateBody(CreateGroupInviteSchema), async (req, res, next) => {
    try {
      const data = await createGroupInvite(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        req.body,
        clock
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/:groupId/invites/:inviteId", async (req, res, next) => {
    try {
      await revokeGroupInvite(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        String(req.params.inviteId),
        clock
      );
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:groupId/items", validateBody(AddGroupCartItemSchema), async (req, res, next) => {
    try {
      const data = await addGroupCartItem(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        req.body,
        clock
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/:groupId/items/:itemId", validateBody(UpdateGroupCartItemSchema), async (req, res, next) => {
    try {
      const data = await updateGroupCartItem(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        String(req.params.itemId),
        req.body.quantity,
        clock
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/:groupId/items/:itemId", async (req, res, next) => {
    try {
      const data = await removeGroupCartItem(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        String(req.params.itemId),
        clock
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:groupId/ready", validateBody(z.object({ ready: z.boolean().default(true) })), async (req, res, next) => {
    try {
      const data = await setGroupMemberReady(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        req.body.ready,
        clock
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/:groupId/members/:memberId", async (req, res, next) => {
    try {
      await removeGroupMember(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        String(req.params.memberId),
        clock
      );
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:groupId/lock", async (req, res, next) => {
    try {
      const data = await lockOrUnlockGroupOrder(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        true,
        clock
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:groupId/unlock", async (req, res, next) => {
    try {
      const data = await lockOrUnlockGroupOrder(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        false,
        clock
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:groupId/preview", async (req, res, next) => {
    try {
      const data = await previewGroupOrder(prisma, req.auth!.userId, String(req.params.groupId), clock);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:groupId/place", validateBody(PlaceGroupOrderSchema), async (req, res, next) => {
    try {
      const data = await placeGroupOrder(
        prisma,
        req.auth!.userId,
        String(req.params.groupId),
        req.body,
        clock
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:groupId/events", async (req, res, next) => {
    const userId = req.auth!.userId;
    const groupId = String(req.params.groupId);
    try {
      const snapshot = await getGroupOrderDetails(prisma, userId, groupId, clock);
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const lastSeq = snapshot.activities[0]?.eventSequence ?? 0;
      res.write(`id: ${lastSeq}\nevent: group.snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);

      const unsubscribe = groupEventBus.subscribe(groupId, (evt: PublishedGroupEvent) => {
        if (res.writableEnded) return;
        if (evt.eventType === "group.member_removed" && evt.removedUserId === userId) {
          cleanup();
          return;
        }
        res.write(
          `id: ${evt.eventSequence}\nevent: ${evt.eventType}\ndata: ${JSON.stringify(evt.payload)}\n\n`
        );
      });

      const hb = setInterval(() => {
        if (!res.writableEnded) res.write(`: heartbeat ${Date.now()}\n\n`);
      }, 15_000);
      hb.unref();

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        clearInterval(hb);
        unsubscribe();
        if (!res.writableEnded) res.end();
      };
      req.on("close", cleanup);
      res.on("close", cleanup);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
