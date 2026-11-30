import { ChangeDetectionStrategy, Component } from '@angular/core';

const RAIL_COUNT = 3;
const POSTERS_PER_RAIL = 10;
const HERO_DOT_COUNT = 5;

// Esqueleto da Início: hero de destaque + trilhos de pôster com as medidas reais
@Component({
  selector: 'app-home-skeleton',
  templateUrl: './home-skeleton.html',
  styleUrl: './home-skeleton.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSkeleton {
  protected readonly rails = Array.from({ length: RAIL_COUNT }, (_, index) => index);
  protected readonly posters = Array.from({ length: POSTERS_PER_RAIL }, (_, index) => index);
  protected readonly dots = Array.from({ length: HERO_DOT_COUNT }, (_, index) => index);
}
