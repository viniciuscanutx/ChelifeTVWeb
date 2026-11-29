import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ElementRef, afterRenderEffect, inject, input, model, viewChild } from '@angular/core';
import { SelectComponent } from '../../../../shared/components/select/select';
import type { FilterOption } from '../../../../shared/components/filter-bar/filter-bar';
import {
  DEFAULT_FILTERS,
  DURATION_OPTIONS,
  DiscoverFilters,
  DiscoverType,
  IMDB_OPTIONS,
  PARENTAL_RATING_OPTIONS,
  SEASON_OPTIONS,
  TYPE_OPTIONS,
  YEAR_OPTIONS,
} from '../../discover-filters';

type ListFilterKey = 'categories' | 'parentalRatings';
type RangeFilterKey = 'year' | 'imdb' | 'seasons' | 'duration';

// Sidebar de filtros da Busca: <dialog> modal prende o foco e fecha no Esc
@Component({
  selector: 'app-filters-sidebar',
  imports: [SelectComponent],
  templateUrl: './filters-sidebar.html',
  styleUrl: './filters-sidebar.css',
})
export class FiltersSidebar {
  readonly open = model(false);
  readonly filters = model.required<DiscoverFilters>();
  readonly categoryOptions = input.required<FilterOption[]>();
  readonly categoriesLoading = input(false);
  readonly resultCount = input(0);

  readonly typeOptions = TYPE_OPTIONS;
  readonly parentalRatingOptions = PARENTAL_RATING_OPTIONS;
  readonly yearOptions = YEAR_OPTIONS;
  readonly imdbOptions = IMDB_OPTIONS;
  readonly seasonOptions = SEASON_OPTIONS;
  readonly durationOptions = DURATION_OPTIONS;

  private readonly document = inject(DOCUMENT);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private previousOverflow: string | null = null;

  constructor() {
    afterRenderEffect(() => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog) return;
      if (this.open() && !dialog.open) {
        this.previousOverflow = this.document.body.style.overflow;
        this.document.body.style.overflow = 'hidden';
        dialog.showModal();
      } else if (!this.open() && dialog.open) {
        dialog.close();
      }
    });
    inject(DestroyRef).onDestroy(() => this.restoreScrolling());
  }

  close(): void {
    this.dialog()?.nativeElement.close();
  }

  onClosed(): void {
    this.open.set(false);
    this.restoreScrolling();
  }

  // Clique no fundo escurecido cai no próprio <dialog>, fora do painel
  onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog()?.nativeElement) this.close();
  }

  setType(type: string): void {
    this.patch('type', type as DiscoverType);
  }

  setRange(key: RangeFilterKey, value: string): void {
    this.patch(key, value);
  }

  isChecked(key: ListFilterKey, value: string): boolean {
    return this.filters()[key].includes(value);
  }

  toggle(key: ListFilterKey, value: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const current = this.filters()[key].filter((item) => item !== value);
    this.patch(key, checked ? [...current, value] : current);
  }

  clear(): void {
    this.filters.set(DEFAULT_FILTERS);
  }

  private patch<K extends keyof DiscoverFilters>(key: K, value: DiscoverFilters[K]): void {
    this.filters.set({ ...this.filters(), [key]: value });
  }

  private restoreScrolling(): void {
    if (this.previousOverflow === null) return;
    this.document.body.style.overflow = this.previousOverflow;
    this.previousOverflow = null;
  }
}
