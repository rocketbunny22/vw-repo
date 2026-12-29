'use client';

import { Analytics } from '@vercel/analytics/next';
import { publicPageEvent } from '@/lib/metrics';

export default function PublicAnalytics() {
  return <Analytics beforeSend={publicPageEvent} />;
}
