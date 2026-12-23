import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import type { AddressCreateRequest, AddressUpdateRequest } from "@twiggy-genie/shared";
import {
  createAddress,
  deleteAddress,
  getAddressById,
  listAddresses,
  setDefaultAddress,
  updateAddress
} from "./address.service.js";

export function createAddressController(prisma: PrismaClient) {
  return {
    list: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const addresses = await listAddresses(prisma, req.auth!.userId);
        res.status(200).json({ success: true, data: { addresses } });
      } catch (err) {
        next(err);
      }
    },

    getById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const address = await getAddressById(prisma, req.auth!.userId, String(req.params.id));
        res.status(200).json({ success: true, data: { address } });
      } catch (err) {
        next(err);
      }
    },

    create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const address = await createAddress(
          prisma,
          req.auth!.userId,
          req.body as AddressCreateRequest
        );
        res.status(201).json({ success: true, data: { address } });
      } catch (err) {
        next(err);
      }
    },

    update: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const address = await updateAddress(
          prisma,
          req.auth!.userId,
          String(req.params.id),
          req.body as AddressUpdateRequest
        );
        res.status(200).json({ success: true, data: { address } });
      } catch (err) {
        next(err);
      }
    },

    setDefault: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const address = await setDefaultAddress(
          prisma,
          req.auth!.userId,
          String(req.params.id)
        );
        res.status(200).json({ success: true, data: { address } });
      } catch (err) {
        next(err);
      }
    },

    remove: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        await deleteAddress(prisma, req.auth!.userId, String(req.params.id));
        res.status(200).json({ success: true, data: { deleted: true } });
      } catch (err) {
        next(err);
      }
    }
  };
}
