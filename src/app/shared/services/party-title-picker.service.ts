import { Injectable, signal } from '@angular/core';
import { Friend } from '../models/friend.model';

// Amigo que vai receber o convite enquanto o modal de título está aberto
@Injectable({ providedIn: 'root' })
export class PartyTitlePickerService {
  private readonly targetState = signal<Friend | null>(null);
  readonly target = this.targetState.asReadonly();

  open(friend: Friend): void {
    this.targetState.set(friend);
  }

  close(): void {
    this.targetState.set(null);
  }
}
