import { NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CollectionPartResponse } from '../../../../shared/data/content-api.types';
import { tmdbImage } from '../../../../shared/data/tmdb-image';
import { DragScrollDirective } from '../../../../shared/directives/drag-scroll.directive';

// Filmes da coleção; só abre os que estão no catálogo
@Component({
  selector: 'app-collection-rail',
  imports: [NgTemplateOutlet, RouterLink, DragScrollDirective],
  templateUrl: './collection-rail.html',
  styleUrl: './collection-rail.css',
})
export class CollectionRail {
  readonly name = input.required<string>();
  readonly parts = input.required<CollectionPartResponse[]>();
  protected readonly tmdbImage = tmdbImage;
}
