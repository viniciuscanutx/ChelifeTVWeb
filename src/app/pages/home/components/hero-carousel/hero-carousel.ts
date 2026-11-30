import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MediaItem } from '../../../../shared/components/media-card/media-card';
import { FavoriteButton } from '../../../../shared/components/favorite-button/favorite-button';
import { ContentApiService } from '../../../../shared/data/content-api.service';
import { tmdbImage } from '../../../../shared/data/tmdb-image';

const AUTOPLAY_INTERVAL_MS = 8000;

export interface HeroSlide {
  item: MediaItem;
}

// Carrossel de destaques: troca sozinho e pausa com mouse/foco
@Component({
  selector: 'app-hero-carousel',
  imports: [RouterLink, FavoriteButton],
  templateUrl: './hero-carousel.html',
  styleUrl: './hero-carousel.css',
})
export class HeroCarousel {
  readonly slides = input.required<HeroSlide[]>();

  private readonly api = inject(ContentApiService);
  protected readonly tmdbImage = tmdbImage;
  readonly activeIndex = signal(0);
  readonly paused = signal(false);
  readonly logoFailed = signal<Record<string, boolean>>({});

  readonly activeSlide = computed(() => this.slides()[this.activeIndex()] ?? null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    const timer = setInterval(() => this.advance(), AUTOPLAY_INTERVAL_MS);
    destroyRef.onDestroy(() => clearInterval(timer));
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
}
