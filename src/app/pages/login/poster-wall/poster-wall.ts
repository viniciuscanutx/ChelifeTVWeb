import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

const ROW_COUNT = 6;
const POSTERS_PER_ROW = 14;

// Parede de pôsteres inclinada que desliza devagar (fileiras em sentidos alternados)
@Component({
  selector: 'app-poster-wall',
  templateUrl: './poster-wall.html',
  styleUrl: './poster-wall.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class.is-ready]': 'isReady()' },
})
export class PosterWall {
  readonly posters = input<string[]>([]);

  private readonly loadedCount = signal(0);

  // Cada fileira começa num ponto diferente da lista para não repetir a mesma sequência
  readonly rows = computed<string[][]>(() => {
    const posters = this.posters();
    if (posters.length === 0) return [];
    return Array.from({ length: ROW_COUNT }, (_, row) =>
      Array.from({ length: POSTERS_PER_ROW }, (_, index) => posters[(index + row * 3) % posters.length]),
    );
  });

  // Só aparece quando a primeira leva de imagens carregou, para não piscar vazio
  readonly isReady = computed(() => this.loadedCount() >= Math.min(6, this.posters().length));

  onPosterSettled(): void {
    this.loadedCount.update((count) => count + 1);
  }
}
