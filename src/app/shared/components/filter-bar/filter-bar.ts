import { Component, computed, input, model } from '@angular/core';
import { FilterOption } from '../../models/filter-option.model';
import { SelectComponent } from '../select/select';

// Reexportado: Filmes e Séries importam o tipo daqui
export type { FilterOption } from '../../models/filter-option.model';

@Component({
  selector: 'app-filter-bar',
  imports: [SelectComponent],
  templateUrl: './filter-bar.html',
  styleUrl: './filter-bar.css',
})
export class FilterBar {
  readonly title = input<string>('');
  readonly count = input<number | null>(null);
  readonly countLabel = input<string>('títulos');

  readonly options = input.required<FilterOption[]>();
  readonly selected = model<string>('all');
  readonly allValue = input<string>('all');
  readonly allLabel = input<string>('Todos os gêneros');

  readonly searchable = input<boolean>(false);
  readonly searchTerm = model<string>('');
  readonly searchPlaceholder = input<string>('Buscar...');

  readonly sortOptions = input<FilterOption[]>([]);
  readonly sortValue = model<string>('');

  readonly genreOptions = computed<FilterOption[]>(() => [
    { value: this.allValue(), label: this.allLabel() },
    ...this.options(),
  ]);

  onSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  clearSearch(): void {
    this.searchTerm.set('');
  }
}
