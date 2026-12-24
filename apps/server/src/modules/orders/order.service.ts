import type { OrderStatus, PrismaClient } from "@prisma/client";
import type { OrderDetailView, OrderListQuery, OrderSummaryView } from "@twiggy-genie/shared";
import { NotFoundError } from "../../utils/errors.js";
import {
  canCancelOrder,
  getOrderProgress,
  isTerminalStatus
} from "./orderStateMachine.service.js";

export async function listOrders(
  prisma: PrismaClient,
  userId: string,
  query: OrderListQuery,
  now: Date = new Date()
): Promise<{
  orders: Array<
    OrderSummaryView & {
      remainingSeconds: number;
      progressPercentage: number;
      canCancel: boolean;
    }
  >;
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  let statusFilter: { status?: OrderStatus | { in: OrderStatus[] } } = {};
  if (query.status) {
    statusFilter = { status: query.status };
  } else if (query.scope === "active") {
    statusFilter = { status: { in: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"] } };
  } else if (query.scope === "delivered") {
    statusFilter = { status: "DELIVERED" };
  } else if (query.scope === "cancelled") {
    statusFilter = { status: "CANCELLED" };
  }

  const where = {
    userId,
    ...statusFilter
  };

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: [{ placedAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        restaurant: { select: { id: true, name: true, cuisine: true, city: true } },
        items: { select: { dishName: true, quantity: true } }
      }
    })
  ]);

  const orders = rows.map((o) => {
    const restSnap = (o.restaurantSnapshot as {
      id: string;
      name: string;
      cuisine?: string;
      city?: string;
    } | null) ?? o.restaurant;

    const targetDelivery = o.simulatedDeliveryAt ?? o.estimatedDeliveryAt;
    const remainingSeconds =
      isTerminalStatus(o.status) || !targetDelivery
        ? 0
        : Math.max(0, Math.ceil((targetDelivery.getTime() - now.getTime()) / 1000));

    return {
      orderId: o.id,
      status: o.status,
      restaurant: restSnap,
      itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      itemSummary: o.items.map((i) => `${i.quantity}x ${i.dishName}`).join(", "),
      pricing: {
        subtotalPaise: o.subtotalPaise,
        deliveryFeePaise: o.deliveryFeePaise,
        packagingFeePaise: o.packagingFeePaise,
        taxPaise: o.taxPaise,
        discountPaise: o.discountPaise,
        totalAmountPaise: o.totalAmountPaise
      },
      estimatedDeliveryMinutes: o.estimatedDeliveryMinutes,
      placedAt: o.placedAt.toISOString(),
      remainingSeconds,
      progressPercentage: getOrderProgress(o.status),
      canCancel: canCancelOrder(o.status)
    };
  });

  return {
    orders,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function getOrderDetails(
  prisma: PrismaClient,
  userId: string,
  orderId: string
): Promise<OrderDetailView> {
  const o = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: {
      restaurant: { select: { id: true, name: true, cuisine: true, city: true } },
      items: true,
      statusHistory: { orderBy: { timestamp: "asc" } }
    }
  });

  if (!o) {
    throw new NotFoundError("Order not found.", "ORDER_NOT_FOUND");
  }

  const restSnap = (o.restaurantSnapshot as {
    id: string;
    name: string;
    cuisine?: string;
    city?: string;
  } | null) ?? o.restaurant;

  const addrSnap = o.deliveryAddressSnapshot as {
    city: string;
    label: string;
    addressLine?: string | null;
    isApproximate?: boolean;
  };

  return {
    orderId: o.id,
    status: o.status,
    restaurant: restSnap,
    itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
    itemSummary: o.items.map((i) => `${i.quantity}x ${i.dishName}`).join(", "),
    pricing: {
      subtotalPaise: o.subtotalPaise,
      deliveryFeePaise: o.deliveryFeePaise,
      packagingFeePaise: o.packagingFeePaise,
      taxPaise: o.taxPaise,
      discountPaise: o.discountPaise,
      totalAmountPaise: o.totalAmountPaise
    },
    estimatedDeliveryMinutes: o.estimatedDeliveryMinutes,
    placedAt: o.placedAt.toISOString(),
    deliveryAddress: {
      city: addrSnap.city,
      label: addrSnap.label,
      addressLine: addrSnap.addressLine ?? null,
      isApproximate: Boolean(addrSnap.isApproximate)
    },
    items: o.items.map((item) => {
      const snap = item.dishSnapshot as {
        vegType?: string;
        jainFriendly?: boolean;
        spiceLevel?: number;
        allergens?: string[];
      };
      return {
        id: item.id,
        dishId: item.dishId,
        name: item.dishName,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        lineTotalPaise: item.totalPricePaise,
        vegType: snap.vegType ?? "veg",
        jainFriendly: Boolean(snap.jainFriendly),
        spiceLevel: snap.spiceLevel ?? 0,
        allergens: Array.isArray(snap.allergens) ? snap.allergens : []
      };
    }),
    statusHistory: o.statusHistory.map((h) => ({
      id: h.id,
      status: h.status,
      timestamp: h.timestamp.toISOString(),
      notes: h.notes
    }))
  };
}
