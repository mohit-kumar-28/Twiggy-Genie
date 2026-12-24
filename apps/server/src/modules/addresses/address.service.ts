import type { Address, PrismaClient } from "@prisma/client";
import type { AddressCreateRequest, AddressUpdateRequest } from "@twiggy-genie/shared";
import { NotFoundError } from "../../utils/errors.js";

async function invalidatePendingConfirmations(
  tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
  userId: string
): Promise<void> {
  await tx.orderConfirmation.updateMany({
    where: { userId, consumedAt: null, invalidatedAt: null },
    data: { invalidatedAt: new Date(), invalidationReason: "ADDRESS_UPDATED" }
  });
}

export async function listAddresses(
  prisma: PrismaClient,
  userId: string
): Promise<Address[]> {
  return prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }]
  });
}

export async function getAddressById(
  prisma: PrismaClient,
  userId: string,
  addressId: string
): Promise<Address> {
  const address = await prisma.address.findFirst({
    where: { id: addressId, userId }
  });
  if (!address) {
    throw new NotFoundError("Address not found.");
  }
  return address;
}

export async function createAddress(
  prisma: PrismaClient,
  userId: string,
  input: AddressCreateRequest
): Promise<Address> {
  return prisma.$transaction(async (tx) => {
    const existingCount = await tx.address.count({ where: { userId } });
    const shouldBeDefault = existingCount === 0 || input.isDefault === true;

    if (shouldBeDefault) {
      await tx.address.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false }
      });
      await invalidatePendingConfirmations(tx, userId);
    }

    return tx.address.create({
      data: {
        userId,
        label: input.label,
        addressLine: input.addressLine,
        city: input.city,
        latitude: input.latitude,
        longitude: input.longitude,
        isDefault: shouldBeDefault
      }
    });
  });
}

export async function updateAddress(
  prisma: PrismaClient,
  userId: string,
  addressId: string,
  input: AddressUpdateRequest
): Promise<Address> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({
      where: { id: addressId, userId }
    });
    if (!existing) {
      throw new NotFoundError("Address not found.");
    }

    if (input.isDefault === true) {
      await tx.address.updateMany({
        where: { userId, isDefault: true, id: { not: addressId } },
        data: { isDefault: false }
      });
    }

    const updated = await tx.address.update({
      where: { id: addressId },
      data: {
        label: input.label,
        addressLine: input.addressLine,
        city: input.city,
        latitude: input.latitude,
        longitude: input.longitude,
        isDefault: input.isDefault
      }
    });

    if (existing.isDefault || input.isDefault === true) {
      await invalidatePendingConfirmations(tx, userId);
    }

    return updated;
  });
}

export async function setDefaultAddress(
  prisma: PrismaClient,
  userId: string,
  addressId: string
): Promise<Address> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({
      where: { id: addressId, userId }
    });
    if (!existing) {
      throw new NotFoundError("Address not found.");
    }

    await tx.address.updateMany({
      where: { userId, isDefault: true, id: { not: addressId } },
      data: { isDefault: false }
    });

    const updated = await tx.address.update({
      where: { id: addressId },
      data: { isDefault: true }
    });

    await invalidatePendingConfirmations(tx, userId);
    return updated;
  });
}

export async function deleteAddress(
  prisma: PrismaClient,
  userId: string,
  addressId: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({
      where: { id: addressId, userId }
    });
    if (!existing) {
      throw new NotFoundError("Address not found.");
    }

    await tx.address.delete({ where: { id: addressId } });

    if (existing.isDefault) {
      const replacement = await tx.address.findFirst({
        where: { userId },
        orderBy: { updatedAt: "desc" }
      });
      if (replacement) {
        await tx.address.update({
          where: { id: replacement.id },
          data: { isDefault: true }
        });
      }
      await invalidatePendingConfirmations(tx, userId);
    }
  });
}
