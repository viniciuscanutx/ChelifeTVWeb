import { ProfileBadge } from './profile.model';

export type FriendRelation = 'none' | 'friend' | 'incoming' | 'outgoing';

export interface Friend {
  id: string;
  name: string;
  avatarUrl: string | null;
  avatarGiphyId?: string | null;
  selectedBadge?: ProfileBadge | null;
  since: string;
}

export interface FriendsList {
  friends: Friend[];
  incoming: Friend[];
  outgoing: Friend[];
}

export interface FriendSearchResult extends Omit<Friend, 'since'> {
  relation: FriendRelation;
}
