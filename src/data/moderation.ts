import type { Comment, Feedback } from '@/types';
import { mutateJsonValue, runRedis } from '@/lib/redis';

export async function getComments(guideId?: string): Promise<Comment[]> {
  // Each guide loads its thread separately. Keep other threads and moderation
  // flags in Redis. Only the admin queue needs the full collection.
  if (guideId !== undefined) {
    return runRedis(redis => redis.evalRo<string[], Comment[]>(`
      local rows = {}
      for _, comment in ipairs(cjson.decode(redis.call('GET', KEYS[1]) or '[]')) do
        if comment.guideId == ARGV[1] then
          comment.reported = nil
          comment.reportedAt = nil
          comment.moderationStatus = nil
          table.insert(rows, cjson.encode(comment))
        end
      end
      return rows
    `, ['comments'], [guideId]));
  }
  const comments = await runRedis((redis) => redis.get<Comment[]>('comments'));
  return Array.isArray(comments) ? comments : [];
}

export async function mutateComments(updater: (comments: Comment[]) => Comment[]): Promise<Comment[]> {
  return mutateJsonValue('comments', () => [], updater);
}

export async function getFeedback(): Promise<Feedback[]> {
  const feedback = await runRedis((redis) => redis.get<Feedback[]>('feedback'));
  return Array.isArray(feedback) ? feedback : [];
}

export async function mutateFeedback(updater: (feedback: Feedback[]) => Feedback[]): Promise<Feedback[]> {
  return mutateJsonValue('feedback', () => [], updater);
}
