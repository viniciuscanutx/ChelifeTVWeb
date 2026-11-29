import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';
import { MediaItem } from '../../../../shared/components/media-card/media-card';
import { ContentApiService } from '../../../../shared/data/content-api.service';
import { tmdbImage } from '../../../../shared/data/tmdb-image';
import { capitalizeFirstLetter } from '../../../../utils/utils';

const AUTOPLAY_INTERVAL_MS = 8000;

export interface HeroSlide {
  item: MediaItem;
  durationLabel: string | null;
  parentalRating: string | null;
  language: string | null;
}

// Carrossel de destaques: troca sozinho, pausa com mouse/foco e carrega o status do slide visível
@Component({
  selector: 'app-hero-carousel',
  imports: [RouterLink],
  templateUrl: './hero-carousel.html',
  styleUrl: './hero-carousel.css',
})
export class HeroCarousel {
  readonly slides = input.required<HeroSlide[]>();

  private readonly api = inject(ContentApiService);
  protected readonly tmdbImage = tmdbImage;
  readonly activeIndex = signal(0);
  readonly paused = signal(false);
  // Status do TMDB por título ("LANÇADO", "ENCERRADA"); null = sem status
  readonly statusById = signal<Record<string, string | null>>({});
  readonly logoFailed = signal<Record<string, boolean>>({});

  readonly activeSlide = computed(() => this.slides()[this.activeIndex()] ?? null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    const timer = setInterval(() => this.advance(), AUTOPLAY_INTERVAL_MS);
    destroyRef.onDestroy(() => clearInterval(timer));

    effect(() => {
      const slide = this.activeSlide();
      if (slide) this.loadStatus(slide.item);
    });
  }

  goTo(index: number): void {
    this.activeIndex.set(index);
  }

  // Só a imagem do slide atual e a dos vizinhos são montadas
  isNear(index: number): boolean {
    const total = this.slides().length;
    const distance = Math.abs(index - this.activeIndex());
    return distance <= 1 || distance === total - 1;
  }

  metaLine(slide: HeroSlide): string {
    const { item } = slide;
    const genre = item.genres[0] ? capitalizeFirstLetter(item.genres[0]) : null;
    return [item.type === 'movie' ? 'Filme' : 'Série', genre, slide.durationLabel, item.year || null]
      .filter(Boolean)
      .join(' • ');
  }

  logoUrl(item: MediaItem): string | null {
    if (this.logoFailed()[item.id]) return null;
    const url = this.api.resolveMediaUrl(item.logoUrl);
    return url ? tmdbImage(url, 'w500') : null;
  }

  onLogoError(item: MediaItem): void {
    this.logoFailed.update((failed) => ({ ...failed, [item.id]: true }));
  }

  private advance(): void {
    const total = this.slides().length;
    if (this.paused() || total < 2 || document.hidden) return;
    this.activeIndex.update((index) => (index + 1) % total);
  }

  private loadStatus(item: MediaItem): void {
    if (item.id in this.statusById()) return;
    this.statusById.update((statuses) => ({ ...statuses, [item.id]: null }));
    const details$: Observable<{ status?: string | null }> =
      item.type === 'movie' ? this.api.getMovieDetails(item.id) : this.api.getSeriesDetails(item.id);
    details$
      .pipe(
        map((details) => details?.status?.toUpperCase() ?? null),
        catchError(() => of(null)),
      )
      .subscribe((status) => this.statusById.update((statuses) => ({ ...statuses, [item.id]: status })));
  }
}
