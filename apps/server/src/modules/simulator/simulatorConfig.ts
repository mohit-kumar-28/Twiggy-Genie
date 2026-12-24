export type SimulatorMode = "demo" | "eta";

export interface SimulatorConfig {
  enabled: boolean;
  mode: SimulatorMode;
  pollIntervalMs: number;
  acceptDelaySeconds: number;
  preparingDelaySeconds: number;
  outForDeliveryDelaySeconds: number;
  deliveredDelaySeconds: number;
  batchSize: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw === "") return fallback;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid ${name}: "${raw}". Must be a positive integer.`);
  }
  return num;
}

export function getSimulatorConfig(env: NodeJS.ProcessEnv = process.env): SimulatorConfig {
  const modeRaw = (env.ORDER_SIMULATOR_MODE ?? "demo").trim().toLowerCase();
  if (modeRaw !== "demo" && modeRaw !== "eta") {
    throw new Error(`Invalid ORDER_SIMULATOR_MODE: "${modeRaw}". Must be "demo" or "eta".`);
  }

  return {
    enabled: (env.ORDER_SIMULATOR_ENABLED ?? "true").trim().toLowerCase() !== "false",
    mode: modeRaw,
    pollIntervalMs: parsePositiveInt(
      env.ORDER_SIMULATOR_POLL_INTERVAL_MS,
      2000,
      "ORDER_SIMULATOR_POLL_INTERVAL_MS"
    ),
    acceptDelaySeconds: parsePositiveInt(
      env.ORDER_ACCEPT_DELAY_SECONDS,
      15,
      "ORDER_ACCEPT_DELAY_SECONDS"
    ),
    preparingDelaySeconds: parsePositiveInt(
      env.ORDER_PREPARING_DELAY_SECONDS,
      30,
      "ORDER_PREPARING_DELAY_SECONDS"
    ),
    outForDeliveryDelaySeconds: parsePositiveInt(
      env.ORDER_OUT_FOR_DELIVERY_DELAY_SECONDS,
      60,
      "ORDER_OUT_FOR_DELIVERY_DELAY_SECONDS"
    ),
    deliveredDelaySeconds: parsePositiveInt(
      env.ORDER_DELIVERED_DELAY_SECONDS,
      45,
      "ORDER_DELIVERED_DELAY_SECONDS"
    ),
    batchSize: parsePositiveInt(env.ORDER_SIMULATOR_BATCH_SIZE, 25, "ORDER_SIMULATOR_BATCH_SIZE")
  };
}
