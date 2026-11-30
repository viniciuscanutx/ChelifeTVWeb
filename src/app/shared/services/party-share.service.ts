import { Injectable, signal } from '@angular/core';

// Modal com o link da sala, aberto logo depois de criar
@Injectable({ providedIn: 'root' })
export class PartyShareService {
  private readonly openState = signal(false);
  readonly isOpen = this.openState.asReadonly();

  open(): void {
    this.openState.set(true);
  }

  close(): void {
    this.openState.set(false);
  }
}
