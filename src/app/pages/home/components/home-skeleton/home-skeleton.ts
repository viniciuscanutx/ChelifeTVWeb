import { ChangeDetectionStrategy, Component } from '@angular/core';

const POSTERS_PER_RAIL = 10;
const HERO_DOT_COUNT = 5;
// Mesma ordem da Início: rankings em pôster vertical, depois categorias em card horizontal
const RAILS = [
  { id: 'popular-movies', landscape: false },
  { id: 'popular-series', landscape: false },
  { id: 'category', landscape: true },
] as const;

// Esqueleto da Início: hero de destaque + trilhos de pôster com as medidas reais
@Component({
  selector: 'app-home-skeleton',
  templateUrl: './home-skeleton.html',
  styleUrl: './home-skeleton.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSkeleton {
  protected readonly rails = RAILS;
  protected readonly posters = Array.from({ length: POSTERS_PER_RAIL }, (_, index) => index);
  protected readonly dots = Array.from({ length: HERO_DOT_COUNT }, (_, index) => index);
}
