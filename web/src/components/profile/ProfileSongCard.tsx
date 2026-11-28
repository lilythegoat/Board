import { Music } from "lucide-react";
import type { ProfileSong } from "@/api/profileExtras";
import { AudioPlayer } from "@/components/chat/AudioPlayer";
import s from "./ProfileExtras.module.css";

import { t as tr_ } from "@/i18n";

/**
 * The one song on someone's profile: its title, played with the app's own
 * audio player (components/chat/AudioPlayer.tsx) — the same player voice
 * messages use — rather than a player of its own.
 */
export function ProfileSongCard({ song }: { song: ProfileSong }) {
  return (
    <div data-testid="profile-song">
      <div className={s.songHead}>
        <Music size={16} aria-hidden="true" /> {tr_("profile.profileSong.title")}
      </div>
      <AudioPlayer src={song.url} name={song.title} />
    </div>
  );
}
