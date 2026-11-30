import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FriendsSidebarService } from '../../services/friends-sidebar.service';
import { PartyShareService } from '../../services/party-share.service';
import { WatchPartyService, buildPartyLink } from '../../services/watch-party.service';

const COPY_FEEDBACK_MS = 2000;

@Component({
  selector: 'app-party-share-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './party-share-dialog.html',
  styleUrl: './party-share-dialog.css',
})
export class PartyShareDialog {
  readonly share = inject(PartyShareService);
  private readonly party = inject(WatchPartyService);
  private readonly friendsSidebar = inject(FriendsSidebarService);
  private readonly injector = inject(Injector);
  private readonly linkInput = viewChild<ElementRef<HTMLInputElement>>('linkInput');

  readonly room = this.party.room;
  readonly link = computed(() => {
    const room = this.room();
    return room ? buildPartyLink(room) : '';
  });
  readonly copied = signal(false);
  readonly canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  constructor() {
    effect(() => {
      if (!this.share.isOpen()) return;
      untracked(() => {
        this.copied.set(false);
        afterNextRender(() => this.linkInput()?.nativeElement.select(), { injector: this.injector });
      });
    });
    // Sala fechou com o modal aberto: some junto
    effect(() => {
      if (!this.room() && untracked(() => this.share.isOpen())) this.share.close();
    });
  }

  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), COPY_FEEDBACK_MS);
    } catch {
      this.linkInput()?.nativeElement.select();
    }
  }

  async nativeShare(): Promise<void> {
    const room = this.room();
    if (!room) return;
    try {
      await navigator.share({ title: 'Assistir junto no ChelifeTV', text: `Bora assistir ${room.title} junto?`, url: this.link() });
    } catch {
      // Cancelado pelo usuário
    }
  }

  inviteFriends(): void {
    this.share.close();
    this.friendsSidebar.open();
  }

  close(): void {
    this.share.close();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    this.close();
  }
}
