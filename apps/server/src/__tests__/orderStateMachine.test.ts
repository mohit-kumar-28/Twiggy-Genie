import { describe, expect, it } from "vitest";
import {
  canCancelOrder,
  canTransition,
  getCancellationReason,
  getNextStatus,
  getOrderProgress,
  isTerminalStatus
} from "../modules/orders/orderStateMachine.service.js";
import { getSimulatorConfig } from "../modules/simulator/simulatorConfig.js";

describe("order state machine and simulator config", () => {
  it("enforces allowed progression and cancellation transitions", () => {
    expect(canTransition("PLACED", "ACCEPTED")).toBe(true);
    expect(canTransition("PLACED", "CANCELLED")).toBe(true);
    expect(canTransition("ACCEPTED", "PREPARING")).toBe(true);
    expect(canTransition("ACCEPTED", "CANCELLED")).toBe(true);
    expect(canTransition("PREPARING", "OUT_FOR_DELIVERY")).toBe(true);
    expect(canTransition("OUT_FOR_DELIVERY", "DELIVERED")).toBe(true);

    expect(getNextStatus("PLACED")).toBe("ACCEPTED");
    expect(getNextStatus("ACCEPTED")).toBe("PREPARING");
    expect(getNextStatus("PREPARING")).toBe("OUT_FOR_DELIVERY");
    expect(getNextStatus("OUT_FOR_DELIVERY")).toBe("DELIVERED");
    expect(getNextStatus("DELIVERED")).toBeNull();
    expect(getNextStatus("CANCELLED")).toBeNull();
  });

  it("rejects stage skipping, backward transitions, duplicate transitions, and terminal exits", () => {
    expect(canTransition("PLACED", "PREPARING")).toBe(false);
    expect(canTransition("PLACED", "DELIVERED")).toBe(false);
    expect(canTransition("PREPARING", "ACCEPTED")).toBe(false);
    expect(canTransition("PREPARING", "CANCELLED")).toBe(false);
    expect(canTransition("OUT_FOR_DELIVERY", "CANCELLED")).toBe(false);
    expect(canTransition("DELIVERED", "CANCELLED")).toBe(false);
    expect(canTransition("CANCELLED", "ACCEPTED")).toBe(false);
    expect(canTransition("PLACED", "PLACED")).toBe(false);

    expect(isTerminalStatus("DELIVERED")).toBe(true);
    expect(isTerminalStatus("CANCELLED")).toBe(true);
    expect(isTerminalStatus("PREPARING")).toBe(false);
  });

  it("computes cancellation eligibility and stage progress accurately", () => {
    expect(canCancelOrder("PLACED")).toBe(true);
    expect(canCancelOrder("ACCEPTED")).toBe(true);
    expect(canCancelOrder("PREPARING")).toBe(false);
    expect(getCancellationReason("PREPARING")).toContain("preparation has started");

    expect(getOrderProgress("PLACED")).toBe(10);
    expect(getOrderProgress("ACCEPTED")).toBe(25);
    expect(getOrderProgress("PREPARING")).toBe(50);
    expect(getOrderProgress("OUT_FOR_DELIVERY")).toBe(80);
    expect(getOrderProgress("DELIVERED")).toBe(100);
    expect(getOrderProgress("CANCELLED")).toBe(0);
  });

  it("validates simulator config and rejects invalid values", () => {
    const valid = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "eta", ORDER_ACCEPT_DELAY_SECONDS: "10" });
    expect(valid.mode).toBe("eta");
    expect(valid.acceptDelaySeconds).toBe(10);

    expect(() => getSimulatorConfig({ ORDER_SIMULATOR_MODE: "turbo" })).toThrow();
    expect(() => getSimulatorConfig({ ORDER_ACCEPT_DELAY_SECONDS: "0" })).toThrow();
  });
});
