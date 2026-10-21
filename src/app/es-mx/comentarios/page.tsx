import type { Metadata } from 'next';
import FeedbackPage from '@/app/feedback/page';

export const metadata: Metadata = { title: 'Comentarios' };
export default function SpanishFeedbackPage() { return <FeedbackPage />; }
