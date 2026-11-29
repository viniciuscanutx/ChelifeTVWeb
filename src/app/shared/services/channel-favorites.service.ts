import { Injectable, computed, signal } from '@angular/core';

const STORAGE_KEY = 'chelifetv.channel-favorites';

function readStoredIds(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

// Canais favoritos ficam no navegador: a API de favoritos da conta só aceita filme e série
@Injectable({ providedIn: 'root' })
export class ChannelFavoritesService {
  private readonly ids = signal<string[]>(readStoredIds());
  readonly favoriteIds = computed(() => new Set(this.ids()));

  isFavorite(channelId: string): boolean {
    return this.favoriteIds().has(channelId);
  }

  toggle(channelId: string): void {
    const next = this.isFavorite(channelId)
      ? this.ids().filter((id) => id !== channelId)
      : [...this.ids(), channelId];
    this.ids.set(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Sem armazenamento (aba anônima/bloqueio): favorito vale só nesta visita
    }
  }
}
