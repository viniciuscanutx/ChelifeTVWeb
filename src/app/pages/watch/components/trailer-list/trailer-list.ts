import { Component, computed, effect, input, signal } from '@angular/core';
import { TrailerResponse } from '../../../../shared/data/content-api.types';
import { DragScrollDirective } from '../../../../shared/directives/drag-scroll.directive';
import { SelectComponent } from '../../../../shared/components/select/select';
import { FilterOption } from '../../../../shared/models/filter-option.model';

const TYPE_LABELS: Record<string, string> = {
  Trailer: 'Trailer',
  Teaser: 'Teaser',
  Clip: 'Clipe',
  Featurette: 'Featurette',
  'Behind the Scenes': 'Bastidores',
  Bloopers: 'Erros de gravação',
  'Opening Credits': 'Abertura',
};

@Component({
  selector: 'app-trailer-list',
  imports: [DragScrollDirective, SelectComponent],
  templateUrl: './trailer-list.html',
  styleUrl: './trailer-list.css',
})
export class TrailerList {
  readonly trailers = input.required<TrailerResponse[]>();
  readonly selectedType = signal('');

  readonly types = computed(() => [...new Set(this.trailers().map((trailer) => trailer.type))]);
  readonly typeOptions = computed<FilterOption[]>(() =>
    this.types().map((type) => ({ value: type, label: this.typeLabel(type) })),
  );
  readonly visibleTrailers = computed(() => this.trailers().filter((trailer) => trailer.type === this.selectedType()));

  constructor() {
    // Outro título volta para o primeiro tipo (Trailer vem primeiro da API)
    effect(() => this.selectedType.set(this.types()[0] ?? ''));
  }

  typeLabel(type: string): string {
    return TYPE_LABELS[type] ?? type;
  }

  thumbnail(trailer: TrailerResponse): string {
    return `https://i.ytimg.com/vi/${trailer.youtubeId}/mqdefault.jpg`;
  }

  watchUrl(trailer: TrailerResponse): string {
    return `https://www.youtube.com/watch?v=${trailer.youtubeId}`;
  }

  year(trailer: TrailerResponse): string {
    return trailer.publishedAt?.slice(0, 4) ?? '';
  }
}
