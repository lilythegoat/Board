import { api } from "./client";
import type { PublicUser, Relationship, Snowflake } from "./types";

/**
 * Board 40 batch 3 (Profiles & social): the profile pieces that live on the
 * account row rather than in PublicUser (internal/api/board40_profiles.go) —
 * a birthday (month and day only, never a year), one profile song, and a
 * favorite server — plus close friends and friend suggestions.
 */

export interface ProfileSong {
  title: string;
  url: string;
}

export interface ProfileExtras {
  /** 0 when no birthday is set. */
  birthday_month: number;
  /** 0 when no birthday is set. */
  birthday_day: number;
  profile_song: ProfileSong | null;
  /** Null when no favorite server is picked. */
  favorite_server_id: Snowflake | null;
}

export interface FriendBirthday {
  user_id: Snowflake;
  month: number;
  day: number;
  days_until: number;
  is_today: boolean;
}

export interface FriendSuggestion {
  user: PublicUser;
  shared_servers: number;
}

/** What PATCH /users/@me/profile-extras takes; null clears that piece. */
export type ProfileExtrasPatch = Partial<{
  birthday_month: number | null;
  birthday_day: number | null;
  profile_song: ProfileSong | null;
  favorite_server_id: Snowflake | null;
}>;

export const profileExtras = {
  /** The caller's own profile extras. */
  mine(): Promise<ProfileExtras> {
    return api.request<ProfileExtras>("GET", "/users/@me/profile-extras");
  },
  patchMine(patch: ProfileExtrasPatch): Promise<ProfileExtras> {
    return api.request<ProfileExtras>("PATCH", "/users/@me/profile-extras", patch);
  },
  /** Someone else's profile extras: birthday as month and day, song, favorite server. */
  of(id: Snowflake): Promise<ProfileExtras> {
    return api.request<ProfileExtras>("GET", `/users/${id}/profile-extras`);
  },
  /** Friends' birthdays in the next 30 days, soonest first. */
  birthdays(): Promise<{ birthdays: FriendBirthday[] }> {
    return api.request<{ birthdays: FriendBirthday[] }>("GET", "/users/@me/friends/birthdays");
  },
  /** People the caller shares servers with but is not friends with yet. */
  suggestions(): Promise<{ suggestions: FriendSuggestion[] }> {
    return api.request<{ suggestions: FriendSuggestion[] }>("GET", "/users/@me/friends/suggestions");
  },
  /** Stars (POST) or unstars (DELETE) a friend; answers with the updated relationship. */
  setCloseFriend(id: Snowflake, close: boolean): Promise<Relationship> {
    return api.request<Relationship>(close ? "POST" : "DELETE", `/users/@me/friends/${id}/close`);
  },
};
