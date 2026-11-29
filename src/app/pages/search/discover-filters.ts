import type { MediaItem } from '../../shared/components/media-card/media-card';
import type { FilterOption } from '../../shared/components/filter-bar/filter-bar';
import type { MovieResponse, SeriesSummaryResponse } from '../../shared/data/content-api.types';
import { seriesToMediaItem, toMediaItem } from '../../shared/data/content-api.mapper';
import { capitalizeFirstLetter } from '../../utils/utils';

export type DiscoverType = 'all' | 'movie' | 'series';
export type DiscoverSort = 'popular' | 'recent' | 'rating' | 'az';

// Título da grade com os campos da API que o MediaItem não carrega
export interface DiscoverEntry {
  item: MediaItem;
  parentalRating: string;
  durationSeconds: number;
  totalSeasons: number;
}

export interface DiscoverFilters {
  type: DiscoverType;
  categories: string[];
  parentalRatings: string[];
  year: string;
  imdb: string;
  seasons: string;
  duration: string;
}

// Faixa [min, max) usada pelos selects de ano, nota, temporadas e duração
export interface RangeOption extends FilterOption {
  min: number;
  max: number;
}

const ANY = 'any';
const ANY_RANGE = { value: ANY, min: -Infinity, max: Infinity };

export const DEFAULT_FILTERS: DiscoverFilters = {
  type: 'all',
  categories: [],
  parentalRatings: [],
  year: ANY,
  imdb: ANY,
  seasons: ANY,
  duration: ANY,
};

export const TYPE_OPTIONS: FilterOption[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'movie', label: 'Filmes' },
  { value: 'series', label: 'Séries' },
];

export const SORT_OPTIONS: FilterOption[] = [
  { value: 'popular', label: 'Populares' },
  { value: 'recent', label: 'Mais recentes' },
  { value: 'rating', label: 'Mais bem avaliados' },
  { value: 'az', label: 'A-Z' },
];

// A API manda "L" para livre e o número da idade nas demais
export const PARENTAL_RATING_OPTIONS: FilterOption[] = [
  { value: 'L', label: 'Livre' },
  { value: '10', label: '10 anos' },
  { value: '12', label: '12 anos' },
  { value: '14', label: '14 anos' },
  { value: '16', label: '16 anos' },
  { value: '18', label: '18 anos' },
];

export const YEAR_OPTIONS: RangeOption[] = [
  { ...ANY_RANGE, label: 'Qualquer ano' },
  { value: '2020', label: 'Anos 2020', min: 2020, max: Infinity },
  { value: '2010', label: 'Anos 2010', min: 2010, max: 2020 },
  { value: '2000', label: 'Anos 2000', min: 2000, max: 2010 },
  { value: '1990', label: 'Anos 1990', min: 1990, max: 2000 },
  { value: 'older', label: 'Antes de 1990', min: 1, max: 1990 },
];

export const IMDB_OPTIONS: RangeOption[] = [
  { ...ANY_RANGE, label: 'Qualquer nota' },
  ...[9, 8, 7, 6, 5].map((min) => ({ value: String(min), label: `${min} ou mais`, min, max: Infinity })),
];

export const SEASON_OPTIONS: RangeOption[] = [
  { ...ANY_RANGE, label: 'Qualquer quantidade' },
  { value: '1', label: '1 temporada', min: 1, max: 2 },
  { value: '2', label: '2 a 3 temporadas', min: 2, max: 4 },
  { value: '4', label: '4 ou mais', min: 4, max: Infinity },
];

// Em minutos
export const DURATION_OPTIONS: RangeOption[] = [
  { ...ANY_RANGE, label: 'Qualquer duração' },
  { value: 'short', label: 'Até 1h30', min: 1, max: 90 },
  { value: 'medium', label: '1h30 a 2h', min: 90, max: 120 },
  { value: 'long', label: 'Mais de 2h', min: 120, max: Infinity },
];

export function movieToEntry(movie: MovieResponse): DiscoverEntry {
  return {
    item: toMediaItem(movie),
    parentalRating: String(movie.parentalRating ?? ''),
    durationSeconds: Number(movie.durationSeconds) || 0,
    totalSeasons: 0,
  };
}

export function seriesToEntry(series: SeriesSummaryResponse): DiscoverEntry {
  return {
    item: seriesToMediaItem(series),
    parentalRating: String(series.parentalRating ?? ''),
    durationSeconds: 0,
    totalSeasons: Number(series.totalSeasons) || 0,
  };
}

function inRange(value: number, options: RangeOption[], selected: string): boolean {
  const range = options.find((option) => option.value === selected);
  return !range || (value >= range.min && value < range.max);
}

export function matchesType(entry: DiscoverEntry, type: DiscoverType): boolean {
  return type === 'all' || entry.item.type === type;
}

// Categorias e classificações valem se o título tiver qualquer uma das marcadas
export function matchesFilters(entry: DiscoverEntry, filters: DiscoverFilters): boolean {
  const { item } = entry;
  const genres = item.genres.map((genre) => genre.toLowerCase());
  return (
    matchesType(entry, filters.type) &&
    (filters.categories.length === 0 || filters.categories.some((category) => genres.includes(category))) &&
    (filters.parentalRatings.length === 0 || filters.parentalRatings.includes(entry.parentalRating)) &&
    inRange(item.year, YEAR_OPTIONS, filters.year) &&
    inRange(item.rating, IMDB_OPTIONS, filters.imdb) &&
    (item.type !== 'series' || inRange(entry.totalSeasons, SEASON_OPTIONS, filters.seasons)) &&
    (item.type !== 'movie' || inRange(entry.durationSeconds / 60, DURATION_OPTIONS, filters.duration))
  );
}

// "Populares" mantém a ordem do catálogo (mesma regra da Início)
export function sortEntries(entries: DiscoverEntry[], sort: DiscoverSort): DiscoverEntry[] {
  if (sort === 'popular') return entries;
  return [...entries].sort(({ item: a }, { item: b }) => {
    if (sort === 'az') return a.title.localeCompare(b.title, 'pt-BR');
    if (sort === 'rating') return b.rating - a.rating;
    return b.year - a.year;
  });
}

// Alterna filmes e séries para "Tudo" não começar com o catálogo inteiro de um tipo só
export function interleave<T>(first: T[], second: T[]): T[] {
  return Array.from({ length: Math.max(first.length, second.length) }, (_, index) =>
    [first[index], second[index]].filter((value): value is T => value !== undefined),
  ).flat();
}

// Categorias disponíveis + as já marcadas, para nenhuma marcada sumir da lista
export function toCategoryOptions(entries: DiscoverEntry[], selected: string[]): FilterOption[] {
  const available = entries.flatMap(({ item }) => item.genres.map((genre) => genre.toLowerCase()));
  const unique = [...new Set([...available, ...selected])];
  return unique
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((category) => ({ value: category, label: capitalizeFirstLetter(category) }));
}
