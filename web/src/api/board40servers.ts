import { api } from "./client";
import type { PublicUser, Snowflake } from "./types";

/** One day's worth of joins or messages, at UTC midnight in Unix ms. */
export interface DayCount {
  day: number;
  count: number;
}

/** One channel's share of a server's messages. */
export interface ChannelCount {
  channel_id: Snowflake;
  name: string;
  count: number;
}

/** One member's share of a server's messages. */
export interface MemberCount {
  user_id: Snowflake;
  count: number;
}

/** A server's growth and activity. */
export interface ServerInsights {
  member_count: number;
  joined_per_day: DayCount[];
  messages_per_day: DayCount[];
  top_channels: ChannelCount[];
  top_members: MemberCount[];
  users: PublicUser[];
}

/** How an event's RSVPs split. */
export interface RSVPCounts {
  going: number;
  interested: number;
  not_going: number;
}

/** A scheduled event on a server. ends_at 0 is none, channel_id "0" is none. */
export interface ServerEvent {
  id: Snowflake;
  server_id: Snowflake;
  creator_id: Snowflake;
  title: string;
  description: string;
  starts_at: number;
  ends_at: number;
  channel_id: Snowflake;
  created_at: number;
  rsvp: RSVPCounts;
  my_rsvp: "" | "going" | "interested" | "not_going";
}

export type RSVPStatus = "going" | "interested" | "not_going";

/** A server's welcome message: its text, and the channel it is posted in. */
export interface ServerWelcome {
  text: string;
  channel_id: Snowflake | null;
}

/** A moderator's private note on one member of a server. */
export interface MemberNote {
  server_id: Snowflake;
  user_id: Snowflake;
  author_id: Snowflake;
  text: string;
  updated_at: number;
}

/** One member's answer to one screening question. */
export interface JoinAnswer {
  user_id: Snowflake;
  position: number;
  answer: string;
  updated_at: number;
}

/** One member and when they accepted a server's rules: 0 while they have not. */
export interface RulesAcceptanceRow {
  user_id: Snowflake;
  accepted_at: number;
}

/** A server's members and their rules acceptance. */
export interface RulesAcceptanceList {
  total: number;
  accepted: number;
  rows: RulesAcceptanceRow[];
  users: PublicUser[];
}

/** The Board 40 backend (api/board40_servers.go). */
export const board40Servers = {
  insights(serverId: Snowflake, days = 30): Promise<ServerInsights> {
    return api.request("GET", `/servers/${serverId}/insights?days=${days}`);
  },

  events(serverId: Snowflake): Promise<{ events: ServerEvent[] }> {
    return api.request("GET", `/servers/${serverId}/events`);
  },

  createEvent(serverId: Snowflake, body: { title: string; description: string; starts_at: number; ends_at: number; channel_id: string }): Promise<ServerEvent> {
    return api.request("POST", `/servers/${serverId}/events`, body);
  },

  updateEvent(serverId: Snowflake, eventId: Snowflake, body: { title: string; description: string; starts_at: number; ends_at: number; channel_id: string }): Promise<ServerEvent> {
    return api.request("PUT", `/servers/${serverId}/events/${eventId}`, body);
  },

  deleteEvent(serverId: Snowflake, eventId: Snowflake): Promise<{ deleted: boolean }> {
    return api.request("DELETE", `/servers/${serverId}/events/${eventId}`);
  },

  rsvp(serverId: Snowflake, eventId: Snowflake, status: RSVPStatus): Promise<{ rsvp: RSVPCounts; my_rsvp: RSVPStatus }> {
    return api.request("POST", `/servers/${serverId}/events/${eventId}/rsvp`, { status });
  },

  welcome(serverId: Snowflake): Promise<ServerWelcome> {
    return api.request("GET", `/servers/${serverId}/welcome`);
  },

  setWelcome(serverId: Snowflake, body: { text: string; channel_id: string | null }): Promise<ServerWelcome> {
    return api.request("PUT", `/servers/${serverId}/welcome`, body);
  },

  memberNote(serverId: Snowflake, userId: Snowflake): Promise<MemberNote> {
    return api.request("GET", `/servers/${serverId}/members/${userId}/note`);
  },

  setMemberNote(serverId: Snowflake, userId: Snowflake, text: string): Promise<MemberNote> {
    return api.request("PUT", `/servers/${serverId}/members/${userId}/note`, { text });
  },

  joinQuestions(serverId: Snowflake): Promise<{ questions: string[] }> {
    return api.request("GET", `/servers/${serverId}/join-questions`);
  },

  setJoinQuestions(serverId: Snowflake, questions: string[]): Promise<{ questions: string[] }> {
    return api.request("PUT", `/servers/${serverId}/join-questions`, { questions });
  },

  joinAnswers(serverId: Snowflake): Promise<{ answers: JoinAnswer[]; users: PublicUser[] }> {
    return api.request("GET", `/servers/${serverId}/join-answers`);
  },

  joinAnswersMine(serverId: Snowflake): Promise<{ answers: JoinAnswer[] }> {
    return api.request("GET", `/servers/${serverId}/join-answers/mine`);
  },

  saveJoinAnswers(serverId: Snowflake, answers: { position: number; answer: string }[]): Promise<{ saved: boolean }> {
    return api.request("POST", `/servers/${serverId}/join-answers`, { answers });
  },

  rulesAcceptance(serverId: Snowflake): Promise<{ accepted: boolean; accepted_at: number }> {
    return api.request("GET", `/servers/${serverId}/rules-acceptance`);
  },

  acceptRules(serverId: Snowflake): Promise<{ accepted: boolean; accepted_at: number }> {
    return api.request("POST", `/servers/${serverId}/rules-acceptance`);
  },

  rulesAcceptanceMembers(serverId: Snowflake): Promise<RulesAcceptanceList> {
    return api.request("GET", `/servers/${serverId}/rules-acceptance/members`);
  },
};
