import { useCallback, useEffect, useRef, useState } from "react";
import type { OrderSseEventPayload, OrderTrackingView } from "@twiggy-genie/shared";
import { ApiClientError, trackingApi } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export type TrackingConnectionState =
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING"
  | "DISCONNECTED"
  | "COMPLETED";

export function useOrderTracking(orderId: string | undefined) {
  const { auth } = useAuth();
  const [tracking, setTracking] = useState<OrderTrackingView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionState, setConnectionState] =
    useState<TrackingConnectionState>("CONNECTING");

  const lastVersionRef = useRef(0);
  const sseRef = useRef<EventSource | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    if (sseRef.current) {
      sseRef.current.close();
      sseRef.current = null;
    }
  }, []);

  const fetchSnapshot = useCallback(async () => {
    if (!orderId || !auth) return null;
    try {
      const data = await trackingApi.track(orderId);
      if (data.statusVersion >= lastVersionRef.current) {
        lastVersionRef.current = data.statusVersion;
        setTracking(data);
        if (data.isTerminal) {
          setConnectionState("COMPLETED");
          stopStream();
          stopPolling();
        }
      }
      setError(null);
      return data;
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load tracking.");
      return null;
    } finally {
      setLoading(false);
    }
  }, [orderId, auth, stopStream, stopPolling]);

  const startPollingFallback = useCallback(() => {
    if (pollTimerRef.current !== null) return;
    pollTimerRef.current = setInterval(() => {
      void fetchSnapshot();
    }, 4000);
  }, [fetchSnapshot]);

  useEffect(() => {
    lastVersionRef.current = 0;
    if (!orderId || !auth) {
      stopStream();
      stopPolling();
      setTracking(null);
      setConnectionState("DISCONNECTED");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setConnectionState("CONNECTING");

    void fetchSnapshot().then((initial) => {
      if (cancelled || !initial || initial.isTerminal) return;

      if (typeof EventSource === "undefined") {
        setConnectionState("RECONNECTING");
        startPollingFallback();
        return;
      }

      const es = new EventSource(`/api/orders/${encodeURIComponent(orderId)}/events`, {
        withCredentials: true
      });
      sseRef.current = es;

      es.onopen = () => {
        if (cancelled) return;
        setConnectionState("CONNECTED");
        stopPolling();
      };

      es.addEventListener("order.snapshot", (event) => {
        if (cancelled) return;
        const snap = JSON.parse((event as MessageEvent).data) as OrderTrackingView;
        if (snap.statusVersion >= lastVersionRef.current) {
          lastVersionRef.current = snap.statusVersion;
          setTracking(snap);
        }
        if (snap.isTerminal) {
          setConnectionState("COMPLETED");
          es.close();
          stopPolling();
        } else {
          setConnectionState("CONNECTED");
          stopPolling();
        }
      });

      const handleUpdate = (event: Event) => {
        if (cancelled) return;
        const evt = JSON.parse((event as MessageEvent).data) as OrderSseEventPayload;
        if (evt.statusVersion <= lastVersionRef.current) return;
        lastVersionRef.current = evt.statusVersion;

        // Fetch full snapshot so timeline timestamps stay authoritative
        void fetchSnapshot();

        if (evt.isTerminal) {
          setConnectionState("COMPLETED");
          es.close();
          stopPolling();
        }
      };

      es.addEventListener("order.status_changed", handleUpdate);
      es.addEventListener("order.cancelled", handleUpdate);
      es.addEventListener("order.delivered", handleUpdate);

      es.onerror = () => {
        if (cancelled) return;
        if (es.readyState === EventSource.CLOSED) {
          setConnectionState("DISCONNECTED");
        } else {
          setConnectionState("RECONNECTING");
        }
        startPollingFallback();
      };
    });

    return () => {
      cancelled = true;
      stopStream();
      stopPolling();
    };
  }, [orderId, auth, fetchSnapshot, startPollingFallback, stopPolling, stopStream]);

  const applyImmediateUpdate = useCallback(
    (updated: OrderTrackingView) => {
      if (updated.statusVersion >= lastVersionRef.current) {
        lastVersionRef.current = updated.statusVersion;
        setTracking(updated);
      }
      if (updated.isTerminal) {
        setConnectionState("COMPLETED");
        stopStream();
        stopPolling();
      }
    },
    [stopPolling, stopStream]
  );

  return {
    tracking,
    loading,
    error,
    connectionState,
    refresh: fetchSnapshot,
    applyImmediateUpdate
  };
}
