"use client";

import { useEffect, useState } from "react";
import AthleteCoaching, { type Payload } from "@/components/app/AthleteCoaching";

/** Shared loader: both coaching detail routes differ only in what they fetch. */
export function useCoaching(url: string) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          if (!cancelled) setError(d.error || `Failed to load (${res.status})`);
          return null;
        }
        return res.json();
      })
      .then((d) => { if (!cancelled) { if (d) setData(d); setLoading(false); } })
      .catch(() => { if (!cancelled) { setError("Failed to load"); setLoading(false); } });
    return () => { cancelled = true; };
  }, [url]);

  return { data, loading, error };
}

export { AthleteCoaching };
