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
import { AuthService } from '../../../../shared/services/auth.service';
import { PARTY_CHAT_MAX_LENGTH, WatchPartyService } from '../../../../shared/services/watch-party.service';

@Component({
  selector: 'app-watch-party-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './watch-party-chat.html',
  styleUrl: './watch-party-chat.css',
})
export class WatchPartyChat {
  private readonly party = inject(WatchPartyService);
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  readonly maxLength = PARTY_CHAT_MAX_LENGTH;
  readonly messages = computed(() => this.party.room()?.chat ?? []);
  readonly currentUserId = computed(() => this.auth.currentUser()?.id ?? null);
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly error = signal('');
  readonly canSend = computed(() => this.draft().trim().length > 0 && !this.sending());

  constructor() {
    // Mensagem nova rola a lista até o fim
    effect(() => {
      this.messages().length;
      untracked(() => afterNextRender(() => this.scrollToEnd(), { injector: this.injector }));
    });
  }

  async send(event?: Event): Promise<void> {
    event?.preventDefault();
    const text = this.draft().trim();
    if (!text || this.sending()) return;
    this.sending.set(true);
    this.error.set('');
    try {
      await this.party.sendChat(text);
      this.draft.set('');
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Não foi possível enviar.');
    } finally {
      this.sending.set(false);
    }
  }

  formatTime(value: string): string {
    const date = new Date(value);
    return isNaN(date.getTime()) ? '' : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  private scrollToEnd(): void {
    const list = this.list()?.nativeElement;
    if (list) list.scrollTop = list.scrollHeight;
  }
}
