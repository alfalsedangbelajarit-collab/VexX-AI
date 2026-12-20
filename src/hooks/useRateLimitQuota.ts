import { useEffect, useState } from 'react';
import { setRateLimitObserver } from '../utils/geminiClient';
import {
  formatRateLimitResetSeconds,
  type RateLimitSnapshot,
} from '../utils/rateLimitHeaders';

export function useRateLimitQuota(): {
  quota: RateLimitSnapshot | null;
  resetInSeconds: number;
} {
  const [quota, setQuota] = useState<RateLimitSnapshot | null>(null);
  const [resetInSeconds, setResetInSeconds] = useState(0);

  useEffect(() => {
    setRateLimitObserver((snapshot) => {
      setQuota(snapshot);
    });
    return () => {
      setRateLimitObserver(null);
    };
  }, []);

  useEffect(() => {
    if (!quota?.resetAt) {
      setResetInSeconds(0);
      return;
    }
    const tick = () => {
      setResetInSeconds(formatRateLimitResetSeconds(quota.resetAt));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [quota?.resetAt]);

  return { quota, resetInSeconds };
}
