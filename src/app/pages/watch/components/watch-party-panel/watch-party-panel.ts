import { ChangeDetectionStrategy, Component, computed, effect, inject, output, signal } from '@angular/core';
import { ProfileAvatar } from '../../../../shared/components/profile-avatar/profile-avatar';
import { FriendsSidebarService } from '../../../../shared/services/friends-sidebar.service';
import { WatchPartyService } from '../../../../shared/services/watch-party.service';
import { WatchPartyChat } from '../watch-party-chat/watch-party-chat';

const COPY_FEEDBACK_MS = 2000;

@Component({
  selector: 'app-watch-party-panel',
  imports: [ProfileAvatar, WatchPartyChat],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './watch-party-panel.html',
  styleUrl: './watch-party-panel.css',
})
export class WatchPartyPanel {
  readonly party = inject(WatchPartyService);
  private readonly friendsSidebar = inject(FriendsSidebarService);

  readonly leave = output<void>();

  readonly collapsed = signal(false);
  readonly copied = signal(false);
  readonly members = computed(() => this.party.room()?.members ?? []);
  readonly guests = computed(() => this.members().filter((member) => !member.isHost));
  readonly readyGuests = computed(() => this.guests().filter((member) => member.ready && member.online).length);

  // Mensagens que chegaram com o painel recolhido
  private readonly chatCount = computed(() => this.party.room()?.chat?.length ?? 0);
  private readonly seenChatCount = signal(0);
  readonly unreadChat = computed(() => (this.collapsed() ? Math.max(0, this.chatCount() - this.seenChatCount()) : 0));

  readonly statusLabel = computed(() => {
    if (!this.party.isHost()) return 'O anfitrião controla o vídeo';
    const guests = this.guests();
    if (guests.length === 0) return 'Aguardando os convidados entrarem';
    if (this.readyGuests() === guests.length) return 'Todos prontos, é só dar play';
    return `${this.readyGuests()} de ${guests.length} pronto${guests.length > 1 ? 's' : ''}`;
  });

  constructor() {
    effect(() => {
      if (!this.collapsed()) this.seenChatCount.set(this.chatCount());
    });
  }

  toggleCollapsed(): void {
    this.collapsed.update((value) => !value);
  }

  inviteFriends(): void {
    this.friendsSidebar.open();
  }

  async copyLink(): Promise<void> {
    const room = this.party.room();
    if (!room) return;
    const link = `${location.origin}/watch/${room.contentType}/${room.contentId}?party=${room.id}`;
    try {
      await navigator.clipboard.writeText(link);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), COPY_FEEDBACK_MS);
    } catch {
      this.copied.set(false);
    }
  }
}
