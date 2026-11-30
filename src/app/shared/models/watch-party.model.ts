export type PartyContentType = 'movie' | 'series';
export type PartyAudio = 'dub' | 'sub';

export interface PartyMember {
  id: string;
  name: string;
  avatarUrl: string | null;
  avatarGiphyId?: string | null;
  isHost: boolean;
  ready: boolean;
  online: boolean;
}

export interface PartyPlayback {
  state: 'paused' | 'playing';
  position: number;
  updatedAtUtc: string;
}

export interface PartyRoom {
  id: string;
  hostId: string;
  contentType: PartyContentType;
  contentId: string;
  title: string;
  poster: string | null;
  season: number | null;
  episodeId: string | null;
  audio: PartyAudio;
  playback: PartyPlayback;
  members: PartyMember[];
  chat: PartyChatMessage[];
  serverTimeUtc: string;
}

export interface PartyChatMessage {
  id: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  avatarGiphyId?: string | null;
  text: string;
  sentAtUtc: string;
}

export interface PartyInvite {
  roomId: string;
  hostId: string;
  hostName: string;
  hostAvatarUrl: string | null;
  hostAvatarGiphyId?: string | null;
  contentType: PartyContentType;
  contentId: string;
  title: string;
  poster: string | null;
}

export interface CreatePartyContent {
  contentType: PartyContentType;
  contentId: string;
  title: string;
  poster?: string | null;
  season?: number | null;
  episodeId?: string | null;
  audio: PartyAudio;
}

export type PartyConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

// Estado da sala no momento em que chegou (relógio local), para o convidado calcular onde deveria estar
export interface PartySyncTarget {
  state: 'paused' | 'playing';
  position: number;
  receivedAt: number;
}

// Status de um amigo: online e, se estiver numa sala, o que está assistindo
export interface FriendActivity {
  roomId: string;
  title: string;
  contentType: PartyContentType;
  contentId: string;
}

export interface FriendPresence {
  userId: string;
  online: boolean;
  activity: FriendActivity | null;
}
