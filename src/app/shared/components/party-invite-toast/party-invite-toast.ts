import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PartyInvite } from '../../models/watch-party.model';
import { WatchPartyService } from '../../services/watch-party.service';
import { ProfileAvatar } from '../profile-avatar/profile-avatar';

@Component({
  selector: 'app-party-invite-toast',
  imports: [ProfileAvatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './party-invite-toast.html',
  styleUrl: './party-invite-toast.css',
})
export class PartyInviteToast {
  private readonly party = inject(WatchPartyService);
  private readonly router = inject(Router);

  // Mostra o convite mais recente; os anteriores aparecem quando ele sai
  readonly invite = computed(() => this.party.invites().at(-1) ?? null);
  readonly joining = signal(false);
  readonly error = signal('');

  async accept(invite: PartyInvite): Promise<void> {
    if (this.joining()) return;
    this.joining.set(true);
    this.error.set('');
    try {
      await this.party.joinRoom(invite.roomId);
      await this.router.navigate(['/watch', invite.contentType, invite.contentId], {
        queryParams: { party: invite.roomId },
      });
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Não foi possível entrar na sala.');
    } finally {
      this.joining.set(false);
    }
  }

  decline(invite: PartyInvite): void {
    this.error.set('');
    this.party.dismissInvite(invite.roomId);
  }
}
