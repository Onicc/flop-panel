import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSession } from "../api/client";

export function useSession() {
  return useQuery({
    queryKey: ["session"],
    queryFn: getSession,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: true,
  });
}

export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
