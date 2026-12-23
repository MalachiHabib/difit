import { useEffect, useState } from 'react';

import type { ReviewSubmissions } from '../../utils/agentStatus';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

/** What the server knows about the sends so far and the agent working on them. */
export function useReviewSubmissions() {
  const reviewUrl = useReviewUrl();
  const [submissions, setSubmissions] = useState<ReviewSubmissions | null>(null);

  // Polls whether the agent is still working on the latest "Send to agent".
  useEffect(() => {
    const poll = async () => {
      try {
        const response = await fetch(reviewUrl('/api/review-submissions'));
        if (!response.ok) return;
        const data = (await response.json()) as ReviewSubmissions;
        setSubmissions(data);
      } catch {
        // The server is gone. The page reconnects when it's back.
      }
    };
    void poll();
    const interval = setInterval(() => void poll(), 2000);
    return () => clearInterval(interval);
  }, [reviewUrl]);

  return { submissions, setSubmissions };
}
