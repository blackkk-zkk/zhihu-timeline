import type { Api } from './index';
import type { Timeline, TopicSummary } from '../types';

interface PreviewData {
  topics: TopicSummary[];
  timelines: Record<string, Timeline>;
}

export function loadPortableApi(): Api | undefined {
  const data = document.getElementById('offline-demo-data')?.textContent;
  if (!data) return undefined;
  const { topics, timelines } = JSON.parse(data) as PreviewData;

  return {
    async listTopics() {
      return topics;
    },
    async getTimeline(id) {
      const timeline = timelines[id];
      if (!timeline) throw new Error('找不到这个案例。');
      return timeline;
    },
  };
}
