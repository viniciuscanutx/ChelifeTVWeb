import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MediaItem } from '../../../../shared/components/media-card/media-card';
import { capitalizeFirstLetter } from '../../../../utils/utils';

// Pôster da grade de Busca: selo de novidade, gênero e nota sobre a imagem
@Component({
  selector: 'app-discover-card',
  imports: [RouterLink],
  template: `
    <a class="discover-card" [routerLink]="['/watch', item().type, item().id]" [attr.aria-label]="'Abrir ' + item().title">
      <span class="discover-card__image">
        <img [src]="item().poster" [alt]="item().title" loading="lazy" width="222" height="333" />
        @if (isNew()) {
          <span class="discover-card__badge">{{ item().type === 'movie' ? 'Novo Filme' : 'Nova Série' }}</span>
        }
        @if (genre() || item().rating > 0) {
          <span class="discover-card__facts">
            {{ genre() }}@if (genre() && item().rating > 0) { • }@if (item().rating > 0) {<i class="bi bi-star-fill" aria-hidden="true"></i> {{ item().rating.toFixed(1) }}}
          </span>
        }
      </span>
      <span class="discover-card__title">{{ item().title }}</span>
      @if (item().year) {
        <span class="discover-card__year">{{ item().year }}</span>
      }
    </a>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .discover-card {
      display: flex;
      flex-direction: column;
      gap: 4px;
      color: inherit;
      text-decoration: none;
      border-radius: 12px;
    }
    .discover-card:focus-visible {
      outline: 2px solid #ffffff;
      outline-offset: 4px;
    }
    .discover-card__image {
      position: relative;
      display: block;
      aspect-ratio: 2 / 3;
      margin-bottom: 8px;
      border-radius: 12px;
      overflow: hidden;
      background-color: rgba(255, 255, 255, 0.08);
    }
    .discover-card__image img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.3s ease;
    }
    .discover-card:hover .discover-card__image img {
      transform: scale(1.04);
    }
    .discover-card__badge {
      position: absolute;
      top: 0;
      left: 50%;
      padding: 3px 10px;
      border-radius: 0 0 8px 8px;
      background: var(--color-accent);
      color: #ffffff;
      font-size: 13px;
      font-weight: 800;
      white-space: nowrap;
      transform: translateX(-50%);
    }
    .discover-card__facts {
      position: absolute;
      inset: auto 0 0;
      padding: 44px 8px 10px;
      background: linear-gradient(to top, rgba(0, 0, 0, 0.8), transparent);
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .discover-card__facts i {
      color: #f5c518;
      font-size: 11px;
    }
    .discover-card__title {
      font-size: 20px;
      font-weight: 600;
      line-height: 1.25;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .discover-card__year {
      font-size: 17px;
      color: rgba(255, 255, 255, 0.6);
    }
    @media (prefers-reduced-motion: reduce) {
      .discover-card__image img {
        transition: none;
      }
    }
    @media (max-width: 576px) {
      .discover-card__title {
        font-size: 15px;
      }
      .discover-card__year {
        font-size: 13px;
      }
      .discover-card__badge,
      .discover-card__facts {
        font-size: 11px;
      }
    }
  `,
})
export class DiscoverCard {
  readonly item = input.required<MediaItem>();

  // "Novo" = lançado neste ano (o catálogo não guarda data de cadastro)
  readonly isNew = computed(() => this.item().year >= new Date().getFullYear());
  readonly genre = computed(() => {
    const first = this.item().genres[0];
    return first ? capitalizeFirstLetter(first) : '';
  });
}
