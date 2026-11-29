export interface MovieResponse {
  id: string;
  title: string;
  categories: string[];
  posterURL: string;
  bannerURL: string;
  /** Transparent title wordmark shown over the hero banner. */
  logoURL?: string;
  parentalRating: string;
  releaseYear: number;
  synopsis: string;
  ratingImdb: number;
  duration: string;
  durationSeconds: number;
  /** ISO 3166-1 country code (ex: "US") or an already readable name. */
  countryOfOrigin?: string;
  /** ISO 639-1 language code (ex: "en") or an already readable name. */
  originalLanguage?: string;
  videoResolverURL: string | null;
  alternativeVideoResolverURL?: string | null;
  subtitleURL?: string;
  trailerVideoYoutubeId?: string;
  highQuality?: boolean;
}

export interface CastMemberResponse {
  personId?: number | null;
  name: string;
  character?: string | null;
  profileURL?: string | null;
}

export interface CrewMemberResponse {
  personId?: number | null;
  name: string;
  jobs: string[];
  profileURL?: string | null;
}

export interface CreditsResponse {
  cast: CastMemberResponse[];
  crew: CrewMemberResponse[];
}

export interface CompanyResponse {
  name: string;
  logoURL?: string | null;
}

export interface TrailerResponse {
  youtubeId: string;
  name: string;
  /** Tipo do TMDB: Trailer, Teaser, Clip, Featurette... */
  type: string;
  publishedAt?: string | null;
}

export interface CollectionPartResponse {
  tmdbId: number;
  title: string;
  year?: number | null;
  backdropURL?: string | null;
  posterURL?: string | null;
  /** Id do filme no catálogo, quando ele está cadastrado no site. */
  catalogId?: string | null;
}

export interface MovieDetailsResponse {
  status?: string | null;
  releaseDate?: string | null;
  productionCompanies: CompanyResponse[];
  trailers: TrailerResponse[];
  collection?: { name: string; parts: CollectionPartResponse[] } | null;
}

export interface SeasonSummaryResponse {
  seasonNumber: number;
  name: string;
  posterURL?: string | null;
  episodeCount?: number | null;
  airDate?: string | null;
}

export interface SeriesDetailsResponse {
  status?: string | null;
  firstAirDate?: string | null;
  networks: CompanyResponse[];
  productionCompanies: CompanyResponse[];
  trailers: TrailerResponse[];
  seasons: SeasonSummaryResponse[];
}

export interface SeasonEpisodeDetailsResponse {
  episodeNumber: number;
  name: string;
  overview?: string | null;
  airDate?: string | null;
  voteAverage?: number | null;
  stillURL?: string | null;
}

export interface SeasonDetailsResponse {
  episodes: SeasonEpisodeDetailsResponse[];
}

export interface PersonCreditResponse {
  tmdbId: number;
  mediaType: 'movie' | 'series';
  title: string;
  year?: number | null;
  posterURL?: string | null;
  character?: string | null;
  job?: string | null;
  /** Id do título no catálogo, quando ele está cadastrado no site. */
  catalogId?: string | null;
}

export interface PersonResponse {
  personId: number;
  name: string;
  biography?: string | null;
  birthday?: string | null;
  deathday?: string | null;
  placeOfBirth?: string | null;
  profileURL?: string | null;
  knownForDepartment?: string | null;
  knownFor: PersonCreditResponse[];
  inCatalog: PersonCreditResponse[];
}

export interface SeriesSummaryResponse {
  id: string;
  title: string;
  categories: string[];
  posterURL: string;
  bannerURL: string;
  /** Transparent title wordmark shown over the hero banner. */
  logoURL?: string;
  parentalRating: string;
  releaseYear: number;
  ratingImdb: number;
  synopsis: string;
  totalSeasons: number;
  hasSubtitles: boolean;
  /** ISO 3166-1 country code (ex: "US") or an already readable name. */
  countryOfOrigin?: string;
  /** ISO 639-1 language code (ex: "en") or an already readable name. */
  originalLanguage?: string;
  highQuality?: boolean;
}

export interface EpisodeResponse {
  id: string;
  title: string;
  bannerURL: string;
  duration: string;
  durationSeconds: number;
  subtitleURL: string;
  videoResolverURL: string | null;
  alternativeVideoResolverURL?: string | null;
  highQuality?: boolean;
}

export interface FeaturedResponse {
  content: MovieResponse | SeriesSummaryResponse;
  type: 'movie' | 'series';
}

export interface HomeResponse {
  featured: MovieResponse | SeriesSummaryResponse | null;
  featuredType: 'movie' | 'series';
  movieCategories: string[];
  seriesCategories: string[];
}

export interface PagedList<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface ItemsByCategory<T> {
  category: string;
  items: T[];
}

export interface EpisodesResult {
  seriesId: string;
  seasonNumber: number;
  episodes: EpisodeResponse[];
}

export interface SearchResult {
  movies: MovieResponse[];
  series: SeriesSummaryResponse[];
}

export interface ResolvedVideoResponse {
  url: string;
  streamFormat: string;
  sources?: VideoSource[];
}

export interface VideoSource {
  url: string;
  streamFormat: string;
  quality: string;
}

export interface ChannelResponse {
  id: string;
  title: string;
  categories: string[];
  logoUrl?: string;
  logoURL?: string;
  bannerURL?: string;
  posterURL?: string;
  video?: {
    url?: string;
    streamFormat?: string;
    sources?: VideoSource[];
  };
  urlResolverPath?: string;
  videoResolverURL?: string;
}

export interface ChannelCategoryGroup {
  category: string;
  items: ChannelResponse[];
}
