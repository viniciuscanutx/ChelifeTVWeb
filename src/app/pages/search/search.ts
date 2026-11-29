import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MediaItem } from '../../shared/components/media-card/media-card';
import { LoadingSpinner } from '../../shared/components/loading-spinner/loading-spinner';
import { SelectComponent } from '../../shared/components/select/select';
import { FilterOption } from '../../shared/components/filter-bar/filter-bar';
import { ContentApiService } from '../../shared/data/content-api.service';
import { seriesToMediaItem, toMediaItem } from '../../shared/data/content-api.mapper';
import { capitalizeFirstLetter } from '../../utils/utils';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { DiscoverCard } from './components/discover-card/discover-card';

type DiscoverType = 'movie' | 'series';
type DiscoverSort = 'popular' | 'recent' | 'rating' | 'az';

const TYPE_OPTIONS: FilterOption[] = [
  { value: 'movie', label: 'Filmes' },
  { value: 'series', label: 'Séries' },
];
const SORT_OPTIONS: { value: DiscoverSort; label: string }[] = [
  { value: 'popular', label: 'Populares' },
  { value: 'recent', label: 'Mais recentes' },
  { value: 'rating', label: 'Mais bem avaliados' },
  { value: 'az', label: 'A-Z' },
];
const PAGE_SIZE = 48;
// Mesmo limite das antigas abas de Filmes (0 = catálogo inteiro) e Séries
const SERIES_FETCH_LIMIT = 500;

// "Populares" mantém a ordem do catálogo (mesma regra da Início)
function sortItems(items: MediaItem[], sort: DiscoverSort): MediaItem[] {
  if (sort === 'popular') return items;
  return [...items].sort((a, b) => {
    if (sort === 'az') return a.title.localeCompare(b.title, 'pt-BR');
    if (sort === 'rating') return b.rating - a.rating;
    return b.year - a.year;
  });
}

@Component({
  selector: 'app-search',
  imports: [DiscoverCard, LoadingSpinner, SelectComponent],
  templateUrl: './search.html',
  styleUrl: './search.css',
})
export class SearchPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ContentApiService);

  readonly typeOptions = TYPE_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;

  // Busca por texto
  readonly queryTerm = signal('');
  readonly searching = signal(false);
  readonly searchResults = signal<MediaItem[]>([]);

  // Descobrir
  readonly discoverType = signal<DiscoverType>('movie');
  readonly discoverSort = signal<DiscoverSort>('popular');
  readonly discoverGenre = signal('all');
  // null = catálogo daquele tipo ainda não chegou
  private readonly catalogs = signal<Record<DiscoverType, MediaItem[] | null>>({ movie: null, series: null });
  readonly catalogLoading = computed(() => this.catalogs()[this.discoverType()] === null);
  readonly visibleCount = signal(PAGE_SIZE);

  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('loadMoreSentinel');

  readonly catalog = computed(() => this.catalogs()[this.discoverType()] ?? []);

  readonly genres = computed(() => {
    const unique = new Set(this.catalog().flatMap((item) => item.genres.map((genre) => genre.toLowerCase())));
    return [...unique].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  });

  readonly genreOptions = computed<FilterOption[]>(() => [
    { value: 'all', label: 'Todos os gêneros' },
    ...this.genres().map((genre) => ({ value: genre, label: capitalizeFirstLetter(genre) })),
  ]);

  readonly discoverItems = computed(() => {
    const genre = this.discoverGenre();
    const filtered =
      genre === 'all'
        ? this.catalog()
        : this.catalog().filter((item) => item.genres.some((g) => g.toLowerCase() === genre));
    return sortItems(filtered, this.discoverSort());
  });

  readonly visibleItems = computed(() => this.discoverItems().slice(0, this.visibleCount()));

  constructor() {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('q')?.trim() ?? ''),
        switchMap((term) => {
          this.queryTerm.set(term);
          if (!term) {
            this.searchResults.set([]);
            this.searching.set(false);
            return of(null);
          }
          this.searching.set(true);
          return this.api.search(term).pipe(catchError(() => of(null)));
        }),
      )
      .subscribe((res: any) => {
        this.searching.set(false);
        const movies = (res?.movies || res?.items?.movies || []).map(toMediaItem);
        const series = (res?.series || res?.items?.series || []).map(seriesToMediaItem);
        this.searchResults.set([...movies, ...series]);
      });

    // Catálogo de cada tipo carrega uma vez, na primeira vez que é escolhido
    effect(() => {
      const type = this.discoverType();
      if (this.catalogs()[type] === null) this.loadCatalog(type);
    });

    // Mais pôsteres entram quando o fim da grade aparece na tela
    effect((onCleanup) => {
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

  onSearchInput(event: Event): void {
    const term = (event.target as HTMLInputElement).value;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: term || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setType(value: string): void {
    this.discoverType.set(value === 'series' ? 'series' : 'movie');
    this.discoverGenre.set('all');
    this.visibleCount.set(PAGE_SIZE);
  }

  setSort(value: string): void {
    this.discoverSort.set((SORT_OPTIONS.find((option) => option.value === value)?.value ?? 'popular'));
    this.visibleCount.set(PAGE_SIZE);
  }

  setGenre(value: string): void {
    this.discoverGenre.set(value);
    this.visibleCount.set(PAGE_SIZE);
  }

  private loadCatalog(type: DiscoverType): void {
    const request$: Observable<MediaItem[]> =
      type === 'movie'
        ? this.api.getMovies(0).pipe(map((list) => list.map(toMediaItem)))
        : this.api.getSeries(SERIES_FETCH_LIMIT).pipe(map((list) => list.map(seriesToMediaItem)));

    request$.pipe(catchError(() => of([] as MediaItem[]))).subscribe((items) => {
      this.catalogs.update((catalogs) => ({ ...catalogs, [type]: items }));
    });
  }
}
