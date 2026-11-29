import { Component, ElementRef, computed, effect, inject, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LoadingSpinner } from '../../shared/components/loading-spinner/loading-spinner';
import { SelectComponent } from '../../shared/components/select/select';
import { ContentApiService } from '../../shared/data/content-api.service';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { DiscoverCard } from './components/discover-card/discover-card';
import { FiltersSidebar } from './components/filters-sidebar/filters-sidebar';
import {
  DEFAULT_FILTERS,
  DiscoverEntry,
  DiscoverFilters,
  DiscoverSort,
  SORT_OPTIONS,
  interleave,
  matchesFilters,
  matchesType,
  movieToEntry,
  seriesToEntry,
  sortEntries,
  toCategoryOptions,
} from './discover-filters';

type CatalogType = 'movie' | 'series';

const PAGE_SIZE = 48;
// Mesmo limite das antigas abas de Filmes (0 = catálogo inteiro) e Séries
const SERIES_FETCH_LIMIT = 500;

@Component({
  selector: 'app-search',
  imports: [DiscoverCard, LoadingSpinner, SelectComponent, FiltersSidebar],
  templateUrl: './search.html',
  styleUrl: './search.css',
})
export class SearchPage {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ContentApiService);

  readonly sortOptions = SORT_OPTIONS;

  // Busca por texto
  readonly queryTerm = signal('');
  readonly searching = signal(false);
  private readonly searchEntries = signal<DiscoverEntry[]>([]);

  // Catálogo de cada tipo; null = ainda não chegou
  private readonly catalogs = signal<Record<CatalogType, DiscoverEntry[] | null>>({ movie: null, series: null });
  // Evita pedir de novo um catálogo que ainda está chegando
  private readonly requestedCatalogs = new Set<CatalogType>();

  readonly filters = signal<DiscoverFilters>(DEFAULT_FILTERS);
  readonly sort = signal<DiscoverSort>('popular');
  readonly filtersOpen = signal(false);

  private readonly resultsSection = viewChild<ElementRef<HTMLElement>>('resultsSection');
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('loadMoreSentinel');

  private readonly neededCatalogs = computed<CatalogType[]>(() => {
    const type = this.filters().type;
    return type === 'all' ? ['movie', 'series'] : [type];
  });

  readonly loading = computed(() =>
    this.queryTerm() ? this.searching() : this.neededCatalogs().some((type) => this.catalogs()[type] === null),
  );

  private readonly sourceEntries = computed(() => {
    if (this.queryTerm()) return this.searchEntries();
    const { movie, series } = this.catalogs();
    const type = this.filters().type;
    if (type === 'movie') return movie ?? [];
    if (type === 'series') return series ?? [];
    return interleave(movie ?? [], series ?? []);
  });

  readonly categoryOptions = computed(() => {
    const { type, categories } = this.filters();
    const ofType = this.sourceEntries().filter((entry) => matchesType(entry, type));
    return toCategoryOptions(ofType, categories);
  });

  readonly results = computed(() => {
    const filters = this.filters();
    const filtered = this.sourceEntries().filter((entry) => matchesFilters(entry, filters));
    return sortEntries(filtered, this.sort());
  });

  // Volta para a primeira página quando muda busca, filtro ou ordenação
  private readonly visibleCount = linkedSignal({
    source: () => [this.queryTerm(), this.filters(), this.sort()],
    computation: () => PAGE_SIZE,
  });

  readonly visibleItems = computed(() => this.results().slice(0, this.visibleCount()).map((entry) => entry.item));
  readonly hasMore = computed(() => this.visibleCount() < this.results().length);

  readonly emptyMessage = computed(() => {
    const term = this.queryTerm();
    return term && this.searchEntries().length === 0
      ? `Nenhum resultado encontrado para "${term}".`
      : 'Nenhum título encontrado com esses filtros.';
  });

  constructor() {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('q')?.trim() ?? ''),
        switchMap((term) => {
          this.queryTerm.set(term);
          if (!term) {
            this.searchEntries.set([]);
            this.searching.set(false);
            return of(null);
          }
          this.searching.set(true);
          return this.api.search(term).pipe(catchError(() => of(null)));
        }),
      )
      .subscribe((res: any) => {
        this.searching.set(false);
        const movies = (res?.movies || res?.items?.movies || []).map(movieToEntry);
        const series = (res?.series || res?.items?.series || []).map(seriesToEntry);
        this.searchEntries.set(interleave(movies, series));
      });

    // Catálogo de cada tipo carrega uma vez, na primeira vez que é preciso
    effect(() => {
      if (this.queryTerm()) return;
      const types = this.neededCatalogs();
      untracked(() => types.forEach((type) => this.loadCatalog(type)));
    });

    // Mais pôsteres entram quando o fim da grade aparece; recria a cada página para não travar se o fim seguir visível
    effect((onCleanup) => {
      this.visibleItems();
      const el = this.sentinel()?.nativeElement;
      if (!el) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) this.visibleCount.update((count) => count + PAGE_SIZE);
        },
        { rootMargin: '600px' },
      );
      observer.observe(el);
      onCleanup(() => observer.disconnect());
    });
  }

  setFilters(filters: DiscoverFilters): void {
    this.filters.set(filters);
    this.scrollToResultsStart();
  }

  setSort(value: string): void {
    this.sort.set((SORT_OPTIONS.find((option) => option.value === value)?.value ?? 'popular') as DiscoverSort);
    this.scrollToResultsStart();
  }

  // Lista reinicia do começo: se a grade já passou do topo da tela, volta para o início dela
  private scrollToResultsStart(): void {
    const section = this.resultsSection()?.nativeElement;
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ block: 'start' });
  }

  private loadCatalog(type: CatalogType): void {
    if (this.requestedCatalogs.has(type)) return;
    this.requestedCatalogs.add(type);
    const request$: Observable<DiscoverEntry[]> =
      type === 'movie'
        ? this.api.getMovies(0).pipe(map((list) => list.map(movieToEntry)))
        : this.api.getSeries(SERIES_FETCH_LIMIT).pipe(map((list) => list.map(seriesToEntry)));

    request$.pipe(catchError(() => of([] as DiscoverEntry[]))).subscribe((entries) => {
      this.catalogs.update((catalogs) => ({ ...catalogs, [type]: entries }));
    });
  }
}
