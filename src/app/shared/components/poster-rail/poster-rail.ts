import { AfterViewInit, Component, ElementRef, OnDestroy, inject, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MediaItem } from '../media-card/media-card';
import { FavoriteButton } from '../favorite-button/favorite-button';
import { DragScrollDirective } from '../../directives/drag-scroll.directive';
import { ContentApiService } from '../../data/content-api.service';
import { tmdbImage } from '../../data/tmdb-image';

const HOVER_OPEN_DELAY_MS = 450;
const HOVER_CLOSE_DELAY_MS = 150;
const HOVER_CARD_WIDTH = 480;
const HOVER_CARD_HEIGHT = 480;
const VIEWPORT_MARGIN = 16;
// Abaixo da navbar fixa (68px), que fica por cima dos trilhos
const TOP_MARGIN = 84;

interface HoverCard {
  item: MediaItem;
  left: number;
  top: number;
}

// Trilho de pôsteres com nota e ano (ou cards horizontais com logo); opcionalmente ranking "#N Hoje", setas e card no hover
@Component({
  selector: 'app-poster-rail',
  imports: [RouterLink, DragScrollDirective, FavoriteButton],
  templateUrl: './poster-rail.html',
  styleUrl: './poster-rail.css',
  host: { '(window:scroll)': 'closeHoverCard()', '(window:resize)': 'updateScrollState()' },
})
export class PosterRail implements AfterViewInit, OnDestroy {
  readonly heading = input.required<string>();
  readonly headingId = input.required<string>();
  readonly items = input.required<MediaItem[]>();
  readonly ranked = input(false);
  readonly showArrows = input(false);
  readonly hoverPreview = input(false);
  // Cards 16:9 com a imagem de fundo e o logo do título, no lugar do pôster vertical
  readonly landscape = input(false);

  private readonly api = inject(ContentApiService);
  private readonly failedLogos = signal<ReadonlySet<string>>(new Set());
  protected readonly tmdbImage = tmdbImage;
  private readonly railRef = viewChild<ElementRef<HTMLElement>>('rail');
  readonly canScrollPrev = signal(false);
  readonly canScrollNext = signal(true);
  readonly hoverCard = signal<HoverCard | null>(null);
  private openTimer: ReturnType<typeof setTimeout> | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  logoOf(item: MediaItem): string | null {
    if (this.failedLogos().has(item.id)) return null;
    const url = this.api.resolveMediaUrl(item.logoUrl);
    return url ? tmdbImage(url, 'w500') : null;
  }

  // Logo quebrado cai no nome em texto
  onLogoError(item: MediaItem): void {
    this.failedLogos.update((failed) => new Set([...failed, item.id]));
  }

  updateScrollState(): void {
    const el = this.railRef()?.nativeElement;
    if (!el) return;
    this.canScrollPrev.set(el.scrollLeft > 4);
    this.canScrollNext.set(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }

  scrollPage(direction: -1 | 1): void {
    const el = this.railRef()?.nativeElement;
    if (!el) return;
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  // Card de hover só com mouse; toque segue direto para o título
  onItemEnter(item: MediaItem, event: MouseEvent): void {
    if (!this.hoverPreview() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    this.cancelClose();
    this.cancelOpen();
    const card = event.currentTarget as HTMLElement;
    this.openTimer = setTimeout(() => this.hoverCard.set({ item, ...this.cardPosition(card) }), HOVER_OPEN_DELAY_MS);
  }

  onItemLeave(): void {
    this.cancelOpen();
    this.scheduleClose();
  }

  onHoverCardEnter(): void {
    this.cancelClose();
  }

  closeHoverCard(): void {
    this.cancelOpen();
    this.cancelClose();
    this.hoverCard.set(null);
  }

  scheduleClose(): void {
    this.cancelClose();
    this.closeTimer = setTimeout(() => this.hoverCard.set(null), HOVER_CLOSE_DELAY_MS);
  }

  ngAfterViewInit(): void {
    this.updateScrollState();
  }

  ngOnDestroy(): void {
    this.cancelOpen();
    this.cancelClose();
  }

  // Centraliza o card sobre o pôster sem sair da tela
  private cardPosition(card: HTMLElement): { left: number; top: number } {
    const rect = card.getBoundingClientRect();
    const maxLeft = window.innerWidth - HOVER_CARD_WIDTH - VIEWPORT_MARGIN;
    const maxTop = window.innerHeight - HOVER_CARD_HEIGHT - VIEWPORT_MARGIN;
    const left = Math.min(maxLeft, Math.max(VIEWPORT_MARGIN, rect.left + rect.width / 2 - HOVER_CARD_WIDTH / 2));
    const top = Math.min(maxTop, Math.max(TOP_MARGIN, rect.top + rect.height / 2 - HOVER_CARD_HEIGHT / 2));
    return { left, top };
  }

  private cancelOpen(): void {
    if (this.openTimer) clearTimeout(this.openTimer);
    this.openTimer = null;
  }

  private cancelClose(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = null;
  }
}
