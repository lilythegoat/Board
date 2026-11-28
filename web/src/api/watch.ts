import { api } from "./client";
import type { Snowflake } from "./types";

/** One video in a call's watch-together queue. */
export interface WatchQueueItem {
  video_id: string;
  /** What the adder called it; empty shows the video id instead. */
  title: string;
  added_by: Snowflake;
  added_at: number;
}

/** A call's queue and what is playing from it. */
export interface WatchQueueState {
  queue: WatchQueueItem[];
  current: WatchQueueItem | null;
}

/** The watch-together backend (internal/api/watch_together.go). */
export const watchApi = {
  get(channelId: Snowflake): Promise<WatchQueueState> {
    return api.request("GET", `/channels/${channelId}/watch`);
  },
  add(channelId: Snowflake, videoId: string, title: string): Promise<WatchQueueState> {
    return api.request("POST", `/channels/${channelId}/watch`, { video_id: videoId, title });
  },
  play(channelId: Snowflake, videoId: string): Promise<WatchQueueState> {
    return api.request("POST", `/channels/${channelId}/watch/play`, { video_id: videoId });
  },
  remove(channelId: Snowflake, videoId: string): Promise<WatchQueueState> {
    return api.request("DELETE", `/channels/${channelId}/watch/${encodeURIComponent(videoId)}`);
  },
};
