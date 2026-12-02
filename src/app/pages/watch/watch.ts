import { Component, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, catchError, finalize, firstValueFrom, map, of, switchMap } from 'rxjs';
import { preloadImage } from '../../utils/preload-image';
import { MediaItem } from '../../shared/components/media-card/media-card';
import { ContentApiService } from '../../shared/data/content-api.service';
import {
  MovieDetailsResponse,
  ResolvedVideoResponse,
  SeasonEpisodeDetailsResponse,
  SeriesDetailsResponse,
  TrailerResponse,
  VideoSource,
} from '../../shared/data/content-api.types';
import { seriesToMediaItem, toMediaItem } from '../../shared/data/content-api.mapper';
import { tmdbImage } from '../../shared/data/tmdb-image';
import { capitalizeFirstLetter } from '../../utils/utils';
import { VideoPlayerModal } from '../../shared/components/video-player-modal/video-player-modal';
import { WatchProgressService } from '../../shared/services/watch-progress.service';
import { FavoriteButton } from '../../shared/components/favorite-button/favorite-button';
import { OptionsMenu, OptionsMenuOption } from '../../shared/components/options-menu/options-menu';
import { WatchedRequest, WatchedService, WatchedState } from '../../shared/services/watched.service';
import { CreditsList } from '../../shared/components/credits-list/credits-list';
import { DragScrollDirective } from '../../shared/directives/drag-scroll.directive';
import { LoadingSpinner } from '../../shared/components/loading-spinner/loading-spinner';
import { extractImageTint } from '../../utils/image-tint';
import { CompanyLogos } from './components/company-logos/company-logos';
import { TrailerList } from './components/trailer-list/trailer-list';
import { CollectionRail } from './components/collection-rail/collection-rail';
import { PosterRail } from '../../shared/components/poster-rail/poster-rail';
import { WatchPartyService } from '../../shared/services/watch-party.service';
import { PartyShareService } from '../../shared/services/party-share.service';
import { PartyRoom } from '../../shared/models/watch-party.model';
import { WatchPartyPanel } from './components/watch-party-panel/watch-party-panel';

const LONG_SYNOPSIS_CHARS = 260;

const PROGRESS_SAVE_INTERVAL_MS = 15000;
// Anfitrião manda a posição a cada 5 s enquanto toca
const PARTY_HEARTBEAT_MS = 5000;

function toPartyMediaKey(season: number | null, episodeId: string | null, audio: string): string {
  return `${season ?? ''}|${episodeId ?? ''}|${audio}`;
}
const PROGRESS_MIN_CURRENT_TIME = 5;
const WATCHED_ERROR_MESSAGE = 'Não foi possível atualizar. Tente de novo.';
const WATCHED_ERROR_VISIBLE_MS = 5000;
const MARK_WATCHED_OPTION: OptionsMenuOption = { id: 'mark', label: 'Marcar como assistido', icon: 'bi-check2-circle' };
const UNMARK_WATCHED_OPTION: OptionsMenuOption = { id: 'unmark', label: 'Desmarcar como assistido', icon: 'bi-eye-slash' };

interface WatchedView {
  movie: boolean;
  episodeIds: ReadonlySet<string>;
}

const EMPTY_WATCHED: WatchedView = { movie: false, episodeIds: new Set() };

function toWatchedView(state: WatchedState): WatchedView {
  return { movie: !!state.watched, episodeIds: new Set(state.episodeIds ?? []) };
}
// A partir daqui o episódio conta como assistido
const EPISODE_FINISHED_RATIO = 0.95;

interface ResumePoint {
  season: number;
  episodeId?: string;
  episodeNumber: number;
  episodeTitle?: string;
  durationSeconds?: number;
}

export interface EpisodeItem {
  id: string;
  title: string;
  number?: number;
  season?: number;
  bannerUrl?: string;
  duration?: string;
  durationSeconds?: number;
  overview?: string;
  airDate?: string;
  videoResolverUrl?: string | null;
  alternativeVideoResolverUrl?: string | null;
  videoUrl?: string | null;
  streamFormat?: string;
  sources?: VideoSource[];
  highQuality?: boolean;
  subtitleUrl?: string | null;
}

export interface WatchItem extends MediaItem {
  duration?: string;
  parentalRating?: string;
  videoUrl?: string | null;
  videoResolverUrl?: string | null;
  alternativeVideoResolverUrl?: string | null;
  streamFormat?: string;
  sources?: VideoSource[];
  totalSeasons?: number;
  highQuality?: boolean;
  subtitleUrl?: string | null;
  logoUrl?: string | null;
  originalLanguageName?: string | null;
  countryName?: string | null;
  trailerYoutubeId?: string | null;
}

interface SeasonCard {
  number: number;
  name: string;
  poster: string;
}

interface EpisodeView {
  episode: EpisodeItem;
  image: string;
  overview: string | null;
  airDate: string | null;
  rating: string | null;
  duration: string | null;
}

// 1450 s -> "24m"; 3900 s -> "1h 5m"
function formatShortDuration(seconds?: number): string | null {
  if (!seconds || seconds <= 0) return null;
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

interface ParentalBadge {
  label: string;
  color: string;
  bgColor: string;
  description: string;
}

const PARENTAL_BADGES: Record<string, ParentalBadge> = {
  'L':    { label: 'L',    color: '#00b04f', bgColor: '#00b04f', description: 'Livre' },
  '10':   { label: '10',   color: '#00aaff', bgColor: '#00aaff', description: 'Não recomendado para menores de 10 anos' },
  '12':   { label: '12',   color: '#ffc107', bgColor: '#ffc107', description: 'Não recomendado para menores de 12 anos' },
  '14':   { label: '14',   color: '#ff8c00', bgColor: '#ff8c00', description: 'Não recomendado para menores de 14 anos' },
  '16':   { label: '16',   color: '#ff0000', bgColor: '#ff0000', description: 'Não recomendado para menores de 16 anos' },
  '18':   { label: '18',   color: '#000000', bgColor: '#000000', description: 'Não recomendado para menores de 18 anos' },
};

@Component({
  selector: 'app-watch',
  imports: [RouterLink, VideoPlayerModal, FavoriteButton, CreditsList, CompanyLogos, TrailerList, CollectionRail, PosterRail, DragScrollDirective, LoadingSpinner, WatchPartyPanel, OptionsMenu],
  templateUrl: './watch.html',
  styleUrls: ['./watch.css', './watch-episodes.css', './watch-motion.css', './watch-skeleton.css'],
  host: { '[style.--watch-tint]': 'tint()' },
})
export class Watch implements OnDestroy {
  readonly capitalizeFirstLetter = capitalizeFirstLetter;
  protected readonly tmdbImage = tmdbImage;

  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ContentApiService);
  private readonly watchProgress = inject(WatchProgressService);
  private readonly router = inject(Router);
  readonly party = inject(WatchPartyService);
  private readonly partyShare = inject(PartyShareService);
  private readonly watchedApi = inject(WatchedService);

  // Assistir Junto: sala do link (?party=) e estado do convite nesta tela
  readonly partyId = signal<string | null>(null);
  readonly partyRoom = computed<PartyRoom | null>(() => {
    const room = this.party.room();
    return room && room.id === this.partyId() ? room : null;
  });
  readonly partyInvite = computed(() => this.party.invites().find((invite) => invite.roomId === this.partyId()) ?? null);
  readonly partyClosedReason = computed(() => (this.partyId() && !this.partyRoom() ? this.party.closedReason() : null));
  readonly showPartyJoin = computed(() => !!this.partyId() && !this.partyRoom() && !this.partyClosedReason());
  readonly partyBusy = signal(false);
  readonly partyError = signal<string | null>(null);
  private openedPartyRoomId: string | null = null;
  private partyReadySent = false;
  // Episódio e áudio que esta tela está tocando na sala
  private partyMediaKey: string | null = null;
  private hostPlaying = false;
  private lastHeartbeatAt = 0;
  readonly isPartyGuest = computed(() => !!this.partyRoom() && !this.party.isHost());
  readonly partySyncTarget = computed(() => (this.isPartyGuest() ? this.party.playbackSync() : null));

  // Marcado como assistido e erro da última atualização
  readonly watchedState = signal<WatchedView>(EMPTY_WATCHED);
  readonly watchedError = signal<string | null>(null);
  private watchedErrorTimer: ReturnType<typeof setTimeout> | null = null;
  // Episódios e filmes já marcados automaticamente nesta visita
  private readonly autoMarkedKeys = new Set<string>();
  protected readonly markWatchedOptions = [MARK_WATCHED_OPTION];
  protected readonly unmarkWatchedOptions = [UNMARK_WATCHED_OPTION];

  private lastPlayback: { currentTime: number; duration: number } | null = null;
  private lastProgressSaveAt = 0;
  /** Resolver que gerou o `videoUrl` atual do filme, para reaproveitar o pré-resolve. */
  private movieResolvedFrom: string | null = null;

  readonly item = signal<WatchItem | null>(null);
  // Tipo da rota define o esqueleto (série mostra episódios) antes do título chegar
  protected readonly isSeriesRoute = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('type') === 'series')),
    { initialValue: false },
  );
  protected readonly skeletonEpisodes = [1, 2, 3, 4];
  protected readonly skeletonPeople = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  protected readonly skeletonDetailRows = [1, 2, 3, 4, 5, 6];
  readonly recommended = signal<MediaItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly playerError = signal(false);
  readonly resolvingVideo = signal(false);
  readonly playerOpen = signal(false);
  readonly savedStartTime = signal<number>(0);
  readonly autoPlayRequested = signal<boolean>(false);
  readonly targetEpisodeId = signal<string | null>(null);
  readonly targetSeason = signal<number | null>(null);

  // Audio selection signal ('dub' = Dublado, 'sub' = Legendado)
  readonly selectedAudio = signal<'dub' | 'sub'>('dub');

  // Series & Episode signals
  readonly selectedSeason = signal<number>(1);
  readonly episodes = signal<EpisodeItem[]>([]);
  readonly loadingEpisodes = signal<boolean>(false);
  readonly episodesError = signal<string | null>(null);
  readonly activeEpisode = signal<EpisodeItem | null>(null);

  private episodesSubscription: Subscription | null = null;
  private seasonDetailsSubscription: Subscription | null = null;
  // Sinopse, data, nota e imagem dos episódios vindas do TMDB
  readonly seasonEpisodeDetails = signal<SeasonEpisodeDetailsResponse[]>([]);
  readonly showSeasonPosters = signal(true);
  // Lado de onde os episódios entram ao trocar de temporada
  readonly seasonSlide = signal<'next' | 'prev' | null>(null);
  // Temporada dos episódios na tela; mudar recria o trilho e roda o slide
  readonly episodesSeason = signal<number | null>(null);

  readonly moreMenuOpen = signal<boolean>(false);
  readonly synopsisExpanded = signal(false);
  // Cor de fundo tirada da imagem; null usa a cor padrão do CSS
  readonly tint = signal<string | null>(null);
  readonly movieDetails = signal<MovieDetailsResponse | null>(null);
  readonly seriesDetails = signal<SeriesDetailsResponse | null>(null);
  private readonly itemId = computed(() => this.item()?.id ?? null);

  readonly isLongSynopsis = computed(() => (this.item()?.overview?.length ?? 0) > LONG_SYNOPSIS_CHARS);

  readonly titleStatus = computed(() => this.movieDetails()?.status ?? this.seriesDetails()?.status ?? null);

  // Sem detalhes do back, cai no trailer cadastrado no filme
  readonly trailers = computed<TrailerResponse[]>(() => {
    const fromDetails = this.movieDetails()?.trailers ?? this.seriesDetails()?.trailers ?? [];
    if (fromDetails.length > 0) return fromDetails;
    const youtubeId = this.item()?.trailerYoutubeId;
    return youtubeId ? [{ youtubeId, name: 'Trailer Oficial', type: 'Trailer' }] : [];
  });

  readonly releaseLabel = computed(() => {
    const date = this.movieDetails()?.releaseDate ?? this.seriesDetails()?.firstAirDate ?? '';
    const [year, month, day] = date.split('-').map(Number);
    if (!year || !month || !day) return String(this.item()?.year ?? '');
    return new Date(year, month - 1, day).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  });

  readonly classificationLabel = computed(() => {
    const rating = this.item()?.parentalRating;
    const badge = this.parentalBadge();
    return badge && rating ? `${rating} · ${badge.description}` : rating ?? null;
  });

  readonly contentLabel = computed(() => this.item()?.type === 'series' ? 'Série' : 'Filme');

  readonly genresLabel = computed(() =>
    (this.item()?.genres ?? []).map((genre) => this.capitalizeFirstLetter(genre)).join(', '),
  );

  readonly seasonsLabel = computed(() => {
    const total = this.item()?.totalSeasons ?? 1;
    return `${total} Temporada${total > 1 ? 's' : ''}`;
  });

  readonly seasonsList = computed<number[]>(() => {
    const seasons = this.item()?.totalSeasons || 1;
    return Array.from({ length: seasons }, (_, i) => i + 1);
  });

  // Temporadas do catálogo com nome e pôster do TMDB; sem pôster próprio usa o da série
  readonly seasonCards = computed<SeasonCard[]>(() => {
    const fromTmdb = new Map((this.seriesDetails()?.seasons ?? []).map((season) => [season.seasonNumber, season]));
    const seriesPoster = this.item()?.poster ?? '';
    return this.seasonsList().map((number) => ({
      number,
      name: fromTmdb.get(number)?.name || `Temporada ${number}`,
      poster: fromTmdb.get(number)?.posterURL || seriesPoster,
    }));
  });

  readonly episodeViews = computed<EpisodeView[]>(() => {
    const fromTmdb = new Map(this.seasonEpisodeDetails().map((detail) => [detail.episodeNumber, detail]));
    const content = this.item();
    return this.episodes().map((episode) => {
      const detail = episode.number ? fromTmdb.get(episode.number) : undefined;
      const image = episode.bannerUrl || detail?.stillURL || content?.backdrop || content?.poster;
      return {
        episode,
        image: tmdbImage(image, 'w780'),
        overview: episode.overview || detail?.overview || null,
        airDate: episode.airDate || detail?.airDate || null,
        rating: detail?.voteAverage ? detail.voteAverage.toFixed(1) : null,
        duration: formatShortDuration(episode.durationSeconds) ?? episode.duration ?? null,
      };
    });
  });

  /** Saved playback position for this title, used to resume and to flag watched episodes. */
  readonly resumeProgress = computed(() => {
    const item = this.item();
    return item ? this.watchProgress.getItemProgress(item.id) : null;
  });

  /** Series show the episode to resume on the play button, movies resume when there is a saved position. */
  readonly playButtonLabel = computed(() => {
    const progress = this.resumeProgress();

    if (this.item()?.type !== 'series') {
      // Mesma regra do openPlayer para retomar o filme
      const canResume = !!progress && progress.currentTime > 0 && progress.progressPercentage < 100;
      return canResume ? 'Continuar Assistindo' : 'Reproduzir';
    }

    if (progress?.episodeNumber) {
      return `Continuar Assistindo T${progress.season ?? 1} E${progress.episodeNumber}`;
    }

    const first = this.episodes()[0];
    if (first) return `Reproduzir T${first.season ?? this.selectedSeason()} E${first.number ?? 1}`;

    return 'Reproduzir';
  });

  // Episódios da temporada na tela que podem ser marcados (precisam de id real do back)
  private readonly seasonEpisodeIds = computed(() =>
    this.episodes().filter((ep) => this.hasWatchableId(ep)).map((ep) => ep.id),
  );

  readonly seasonMenuOptions = computed<OptionsMenuOption[]>(() => {
    const ids = this.seasonEpisodeIds();
    if (ids.length === 0) return [];
    const watchedIds = this.watchedState().episodeIds;
    const watchedCount = ids.filter((id) => watchedIds.has(id)).length;
    const season = this.selectedSeason();
    const options: OptionsMenuOption[] = [];
    if (watchedCount < ids.length) {
      options.push({ id: 'mark', label: `Marcar temporada ${season} como assistida`, icon: 'bi-check2-circle' });
    }
    if (watchedCount > 0) {
      options.push({ id: 'unmark', label: `Desmarcar temporada ${season}`, icon: 'bi-eye-slash' });
    }
    return options;
  });

  readonly seasonMenuDisabled = computed(() => this.loadingEpisodes() || this.seasonMenuOptions().length === 0);

  readonly hasDubbedVersion = computed(() => {
    const ep = this.activeEpisode();
    const item = this.item();
    if (item?.type === 'series') {
      if (ep) return !!ep.videoResolverUrl;
      return this.episodes().some((e) => !!e.videoResolverUrl);
    }
    return !!item?.videoResolverUrl;
  });

  readonly hasSubtitledVersion = computed(() => {
    const ep = this.activeEpisode();
    const item = this.item();
    if (item?.type === 'series') {
      if (ep) return !!ep.alternativeVideoResolverUrl;
      return this.episodes().some((e) => !!e.alternativeVideoResolverUrl);
    }
    return !!item?.alternativeVideoResolverUrl;
  });

  readonly hasBothAudioVersions = computed(() => {
    return this.hasDubbedVersion() && this.hasSubtitledVersion();
  });

  // Com DUB e LEG disponíveis, a legenda só abre ligada na versão legendada
  readonly subtitleEnabledByDefault = computed(() => {
    return this.selectedAudio() === 'sub' || !this.hasBothAudioVersions();
  });

  // Próximo episódio oferecido no player ("T1:E5 · Título"); sem vídeo não é oferecido
  readonly nextEpisodeLabel = computed<string | null>(() => {
    const item = this.item();
    const ep = this.activeEpisode();
    if (item?.type !== 'series' || !ep) return null;
    const list = this.episodes();
    const idx = list.findIndex((e) => e.id === ep.id);
    const currentSeason = ep.season ?? this.selectedSeason();
    if (idx >= 0 && idx < list.length - 1) {
      const next = list[idx + 1];
      if (!this.getActiveResolverUrl(next)) return null;
      const code = `T${next.season ?? currentSeason}:E${next.number ?? idx + 2}`;
      return next.title ? `${code} · ${next.title}` : code;
    }
    const seasons = item.totalSeasons || 1;
    return currentSeason < seasons ? `T${currentSeason + 1}:E1` : null;
  });

  readonly hasNextEpisode = computed(() => this.nextEpisodeLabel() !== null);

  readonly playerTitle = computed(() => {
    const item = this.item();
    const ep = this.activeEpisode();
    if (!item) return '';
    if (item.type === 'series' && ep) {
      const seasonNum = ep.season ?? this.selectedSeason();
      const epNum = ep.number ?? 1;
      return `${item.title} - T${seasonNum}:E${epNum}${ep.title ? ' (' + ep.title + ')' : ''}`;
    }
    return item.title;
  });

  readonly playerVideoUrl = computed(() => {
    const ep = this.activeEpisode();
    const item = this.item();
    if (item?.type === 'series' && ep) {
      return ep.videoUrl || null;
    }
    return item?.videoUrl || null;
  });

  readonly playerStreamFormat = computed(() => {
    const ep = this.activeEpisode();
    const item = this.item();
    if (item?.type === 'series' && ep) {
      return ep.streamFormat || 'mp4';
    }
    return item?.streamFormat || 'mp4';
  });

  readonly playerSubtitleUrl = computed(() => {
    const ep = this.activeEpisode();
    const item = this.item();
    if (item?.type === 'series') return ep?.subtitleUrl || null;
    return item?.subtitleUrl || null;
  });

  readonly playerSources = computed(() => {
    const ep = this.activeEpisode();
    const item = this.item();
    if (item?.type === 'series' && ep) return ep.sources || [];
    return item?.sources || [];
  });

  readonly parentalBadge = computed<ParentalBadge | null>(() => {
    const raw = this.item()?.parentalRating?.trim().toUpperCase() ?? '';
    if (!raw) return null;
    for (const key of Object.keys(PARENTAL_BADGES)) {
      if (raw === key || raw.includes(key)) return PARENTAL_BADGES[key];
    }
    return null;
  });

  private getActiveResolverUrl(
    target: { videoResolverUrl?: string | null; alternativeVideoResolverUrl?: string | null } | null,
    preferredLanguage: 'dub' | 'sub' = this.selectedAudio()
  ): string | null {
    if (!target) return null;
    if (preferredLanguage === 'sub') {
      return target.alternativeVideoResolverUrl || target.videoResolverUrl || null;
    } else {
      return target.videoResolverUrl || target.alternativeVideoResolverUrl || null;
    }
  }

  openPlayer(): void {
    const item = this.item();
    if (!item) return;

    const progress = this.watchProgress.getItemProgress(item.id);
    if (progress && progress.currentTime > 0 && progress.progressPercentage < 100 && !this.partyRoom()) {
      this.savedStartTime.set(progress.currentTime);
    } else {
      this.savedStartTime.set(0);
    }

    if (item.type === 'series') {
      const epList = this.episodes();
      const resume = this.resumeProgress();
      const resumeEp = this.findResumeEpisode(epList);
      // Episódio salvo é de outra temporada: carrega ela e toca ao chegar
      if (!resumeEp && resume?.season && resume.season !== this.episodesSeason()) {
        this.targetEpisodeId.set(resume.episodeId ?? null);
        this.autoPlayRequested.set(true);
        this.loadEpisodes(item.id, resume.season);
        return;
      }
      const ep = resumeEp || this.activeEpisode() || epList[0];
      if (ep) {
        this.playEpisode(ep);
      } else {
        this.playerOpen.set(true);
      }
    } else {
      this.activeEpisode.set(null);
      const resolverUrl = this.getActiveResolverUrl(item);
      if (resolverUrl) {
        // Pré-resolve da página já terminou para este áudio: abre direto com a URL pronta.
        if (item.videoUrl && this.movieResolvedFrom === resolverUrl) {
          this.playerOpen.set(true);
          return;
        }

        // Abre o player na hora; o modal mostra o loading até a URL ser resolvida.
        this.item.update((curr) => (curr ? { ...curr, videoUrl: null, sources: [] } : curr));
        this.playerOpen.set(true);
        this.resolvingVideo.set(true);
        this.api
          .resolveVideoUrl(resolverUrl)
          .pipe(catchError(() => of(null)))
          .subscribe((video) => {
            this.resolvingVideo.set(false);
            if (!video?.url) {
              this.handleResolveFailure();
              return;
            }
            this.applyMovieVideo(resolverUrl, video);
          });
      } else {
        alert('Nenhum vídeo disponível para este conteúdo.');
        this.playerOpen.set(true);
      }
    }
  }

  closePlayer(): void {
    this.flushProgress();
    this.playerOpen.set(false);
    if (this.partyRoom()) void this.leaveParty();
  }

  // Cria a sala com o título atual e abre o link para compartilhar (de lá dá para convidar amigos online)
  async startParty(): Promise<void> {
    const item = this.item();
    if (!item || this.partyBusy()) return;
    this.partyBusy.set(true);
    this.partyError.set(null);
    try {
      const resume = item.type === 'series' ? this.resumeProgress() : null;
      const episode = this.activeEpisode();
      const room = await this.party.createRoom({
        contentType: item.type,
        contentId: item.id,
        title: item.title,
        poster: item.poster || null,
        season: episode?.season ?? resume?.season ?? null,
        episodeId: episode?.id ?? resume?.episodeId ?? null,
        audio: this.selectedAudio(),
      });
      await this.router.navigate([], { relativeTo: this.route, queryParams: { party: room.id }, replaceUrl: true });
      this.partyShare.open();
    } catch (error) {
      this.partyError.set(error instanceof Error ? error.message : 'Não foi possível criar a sala.');
    } finally {
      this.partyBusy.set(false);
    }
  }

  // Entrar pelo botão garante o gesto do usuário (navegador bloqueia som sem clique)
  async joinParty(): Promise<void> {
    const roomId = this.partyId();
    if (!roomId || this.partyBusy()) return;
    this.partyBusy.set(true);
    this.partyError.set(null);
    try {
      const room = await this.party.joinRoom(roomId);
      if (room.contentId !== this.item()?.id) {
        await this.router.navigate(['/watch', room.contentType, room.contentId], { queryParams: { party: room.id } });
      }
    } catch (error) {
      this.partyError.set(error instanceof Error ? error.message : 'Não foi possível entrar na sala.');
    } finally {
      this.partyBusy.set(false);
    }
  }

  dismissPartyNotice(): void {
    this.party.clearClosedReason();
    this.partyError.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  onPlayerCanPlay(): void {
    if (!this.partyRoom() || this.partyReadySent) return;
    this.partyReadySent = true;
    void this.party.setReady(true);
  }

  // Anfitrião: play/pause/seek do usuário vira comando da sala
  onPlayerUserControl(control: { state: 'playing' | 'paused'; position: number }): void {
    if (!this.partyRoom() || !this.party.isHost()) return;
    this.hostPlaying = control.state === 'playing';
    this.lastHeartbeatAt = Date.now();
    void this.party.updatePlayback(control.state, control.position);
  }

  // Anfitrião trocou de episódio ou de áudio: a sala recarrega pausada no início
  private syncHostPartyMedia(season: number | null, episodeId: string | null): void {
    if (!this.partyRoom() || !this.party.isHost()) return;
    const key = toPartyMediaKey(season, episodeId, this.selectedAudio());
    if (key === this.partyMediaKey) return;
    this.partyMediaKey = key;
    this.partyReadySent = false;
    this.hostPlaying = false;
    void this.party.changeMedia(season, episodeId, this.selectedAudio());
  }

  // Convidado segue o episódio e o áudio que o anfitrião escolheu
  private followPartyMedia(room: PartyRoom): void {
    const item = this.item();
    if (!item || item.id !== room.contentId) return;
    this.partyMediaKey = toPartyMediaKey(room.season, room.episodeId, room.audio);
    this.partyReadySent = false;
    const audioAvailable = room.audio === 'sub' ? this.hasSubtitledVersion() : this.hasDubbedVersion();
    if (audioAvailable) this.selectedAudio.set(room.audio);

    if (item.type !== 'series') {
      this.openPlayer();
      return;
    }
    const episode = room.episodeId ? this.episodes().find((ep) => ep.id === room.episodeId) : null;
    if (episode) {
      this.playEpisode(episode);
      return;
    }
    this.targetEpisodeId.set(room.episodeId);
    this.autoPlayRequested.set(true);
    void this.loadEpisodes(item.id, room.season ?? 1);
  }

  private async leaveParty(): Promise<void> {
    this.openedPartyRoomId = null;
    this.partyMediaKey = null;
    this.hostPlaying = false;
    await this.party.leaveRoom();
    this.playerOpen.set(false);
    await this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  // Abre o player pausado no episódio e no áudio da sala
  private openPartyPlayer(room: PartyRoom): void {
    const item = this.item();
    if (!item || item.id !== room.contentId) return;
    this.openedPartyRoomId = room.id;
    this.partyReadySent = false;
    this.partyMediaKey = toPartyMediaKey(room.season, room.episodeId, room.audio);
    this.hostPlaying = room.playback.state === 'playing';

    const audioAvailable = room.audio === 'sub' ? this.hasSubtitledVersion() : this.hasDubbedVersion();
    if (audioAvailable) this.selectedAudio.set(room.audio);

    if (item.type === 'series') {
      // Recarrega a temporada da sala: a lista na tela pode ser de outra temporada ou de outro título
      this.targetEpisodeId.set(room.episodeId);
      this.autoPlayRequested.set(true);
      void this.loadEpisodes(item.id, room.season ?? 1);
      return;
    }
    this.openPlayer();
  }

  ngOnDestroy(): void {
    if (this.partyRoom()) void this.party.leaveRoom();
    this.flushProgress();
    this.episodesSubscription?.unsubscribe();
    this.seasonDetailsSubscription?.unsubscribe();
    if (this.watchedErrorTimer) clearTimeout(this.watchedErrorTimer);
  }

  onTimeUpdate(evt: { currentTime: number; duration: number }): void {
    if (evt.duration <= 0) return;
    this.lastPlayback = evt;
    this.sendPartyHeartbeat(evt.currentTime);

    if (evt.currentTime < PROGRESS_MIN_CURRENT_TIME) return;
    if (Date.now() - this.lastProgressSaveAt < PROGRESS_SAVE_INTERVAL_MS) return;

    this.saveProgress(evt.currentTime, evt.duration);
  }

  private sendPartyHeartbeat(currentTime: number): void {
    if (!this.hostPlaying || !this.partyRoom() || !this.party.isHost()) return;
    if (Date.now() - this.lastHeartbeatAt < PARTY_HEARTBEAT_MS) return;
    this.lastHeartbeatAt = Date.now();
    void this.party.updatePlayback('playing', currentTime);
  }

  onVideoEnded(): void {
    if (this.hostPlaying && this.partyRoom() && this.party.isHost()) {
      this.hostPlaying = false;
      void this.party.updatePlayback('paused', this.lastPlayback?.duration ?? 0);
    }
    const item = this.item();
    if (!item) return;
    if (item.type === 'series') {
      this.saveNextEpisodeAsResume(this.lastPlayback?.duration ?? 0);
      this.lastPlayback = null;
      return;
    }
    const duration = this.lastPlayback?.duration;
    if (duration && duration > 0) this.saveProgress(duration, duration);
    this.lastPlayback = null;
  }

  private flushProgress(): void {
    const last = this.lastPlayback;
    if (!last || last.currentTime < PROGRESS_MIN_CURRENT_TIME) return;
    this.saveProgress(last.currentTime, last.duration);
    this.lastPlayback = null;
  }

  private saveProgress(currentTime: number, duration: number): void {
    const item = this.item();
    if (!item) return;
    this.lastProgressSaveAt = Date.now();

    if (item.type === 'series') {
      if (currentTime / duration >= EPISODE_FINISHED_RATIO) {
        this.saveNextEpisodeAsResume(duration);
        return;
      }
      const ep = this.activeEpisode();
      this.watchProgress.save({
        contentId: item.id,
        type: 'series',
        title: item.title,
        poster: item.poster,
        backdrop: item.backdrop,
        season: ep?.season ?? this.selectedSeason(),
        episodeId: ep?.id,
        episodeNumber: ep?.number,
        episodeTitle: ep?.title,
        currentTime,
        duration,
      }).subscribe();
    } else {
      if (currentTime / duration >= EPISODE_FINISHED_RATIO) this.autoMarkWatched(null);
      this.watchProgress.save({
        contentId: item.id,
        type: 'movie',
        title: item.title,
        poster: item.poster,
        backdrop: item.backdrop,
        currentTime,
        duration,
      }).subscribe();
    }
  }

  // Episódio concluído: a retomada passa a ser o próximo, do início
  private saveNextEpisodeAsResume(duration: number): void {
    const item = this.item();
    const ep = this.activeEpisode();
    if (item?.type !== 'series' || !ep) return;
    this.lastProgressSaveAt = Date.now();
    // Chega aqui ao passar de 95%, no fim do vídeo e no "próximo episódio": conta como assistido
    this.autoMarkWatched(ep);

    const next = this.findNextEpisode(ep);
    if (!next) {
      this.watchProgress.remove(item.id).subscribe();
      return;
    }

    this.watchProgress.save({
      contentId: item.id,
      type: 'series',
      title: item.title,
      poster: item.poster,
      backdrop: item.backdrop,
      season: next.season,
      episodeId: next.episodeId,
      episodeNumber: next.episodeNumber,
      episodeTitle: next.episodeTitle,
      currentTime: 0,
      duration: next.durationSeconds || duration || ep.durationSeconds || 1,
    }).subscribe();
  }

  // Próximo da lista ou o E1 da temporada seguinte; null no último da série
  private findNextEpisode(ep: EpisodeItem): ResumePoint | null {
    const list = this.episodes();
    const idx = list.findIndex((e) => e.id === ep.id);
    const currentSeason = ep.season ?? this.selectedSeason();
    if (idx >= 0 && idx < list.length - 1) {
      const next = list[idx + 1];
      return {
        season: next.season ?? currentSeason,
        episodeId: next.id,
        episodeNumber: next.number ?? idx + 2,
        episodeTitle: next.title,
        durationSeconds: next.durationSeconds,
      };
    }
    const seasons = this.item()?.totalSeasons || 1;
    return currentSeason < seasons ? { season: currentSeason + 1, episodeNumber: 1 } : null;
  }

  // Acha pelo id e, sem id (próxima temporada), pela temporada + número
  private findResumeEpisode(list: EpisodeItem[]): EpisodeItem | null {
    const progress = this.resumeProgress();
    if (!progress?.episodeNumber) return null;
    const season = progress.season ?? 1;
    return (progress.episodeId ? list.find((e) => e.id === progress.episodeId) : undefined)
      ?? list.find((e) => (e.season ?? season) === season && e.number === progress.episodeNumber)
      ?? null;
  }

  selectSeason(season: number): void {
    const current = this.selectedSeason();
    if (season !== current) this.seasonSlide.set(season > current ? 'next' : 'prev');
    const seriesId = this.item()?.id;
    if (seriesId) {
      this.loadEpisodes(seriesId, season);
    }
  }

  toggleSeasonPosters(): void {
    this.showSeasonPosters.update((show) => !show);
  }

  playEpisode(ep: EpisodeItem): void {
    this.flushProgress();

    const item = this.item();
    if (item) {
      const progress = this.watchProgress.getItemProgress(item.id);
      if (progress && progress.episodeId === ep.id && progress.currentTime > 0 && !this.partyRoom()) {
        this.savedStartTime.set(progress.currentTime);
      } else {
        this.savedStartTime.set(0);
      }
    }
    this.activeEpisode.set(ep);
    this.loadEpisodeVideo(ep, true);
    this.syncHostPartyMedia(ep.season ?? this.selectedSeason(), ep.id);
  }

  private loadEpisodeVideo(ep: EpisodeItem, openPlayerWhenDone = false): void {
    const resolverUrl = this.getActiveResolverUrl(ep);
    if (!resolverUrl) {
      if (openPlayerWhenDone) this.playerOpen.set(true);
      return;
    }

    if (openPlayerWhenDone) {
      // Abre o player na hora; o modal mostra o loading até a URL do episódio ser resolvida.
      this.activeEpisode.set({ ...ep, videoUrl: null, sources: [] });
      this.playerOpen.set(true);
    }

    this.resolvingVideo.set(true);
    this.api.resolveVideoUrl(resolverUrl).pipe(catchError(() => of(null))).subscribe((video) => {
      this.resolvingVideo.set(false);
      if (!video?.url) {
        this.handleResolveFailure();
        return;
      }
      // Ignora a resposta se o usuário já trocou de episódio enquanto resolvia.
      const active = this.activeEpisode();
      if (active && active.id !== ep.id) return;
      const url = video.url;
      const format = video.streamFormat || (url.includes('.m3u8') ? 'hls' : 'mp4');
      const updatedEp = { ...ep, videoUrl: url, streamFormat: format, sources: video.sources || [] };
      this.episodes.update((list) => list.map((e) => e.id === ep.id ? updatedEp : e));
      this.activeEpisode.set(updatedEp);
    });
  }

  playNextEpisode(): void {
    const item = this.item();
    const ep = this.activeEpisode();
    if (item?.type !== 'series' || !ep) return;

    // Pulou pro próximo: já fica como ponto de retomada
    this.saveNextEpisodeAsResume(this.lastPlayback?.duration ?? 0);
    this.lastPlayback = null;

    const list = this.episodes();
    const idx = list.findIndex((e) => e.id === ep.id);

    if (idx >= 0 && idx < list.length - 1) {
      const nextEp = list[idx + 1];
      this.playEpisode(nextEp);
    } else {
      const seasons = item.totalSeasons || 1;
      const currentSeason = ep.season ?? this.selectedSeason();
      if (currentSeason < seasons) {
        const nextSeason = currentSeason + 1;
        this.loadEpisodes(item.id, nextSeason, true);
      }
    }
  }

  constructor() {
    // Outro título fecha a sinopse e o menu e esquece os detalhes do anterior
    effect(() => {
      this.itemId();
      this.synopsisExpanded.set(false);
      this.moreMenuOpen.set(false);
      this.movieDetails.set(null);
      this.seriesDetails.set(null);
      this.seasonSlide.set(null);
      this.activeEpisode.set(null);
    });

    // Carrega o que a conta já marcou como assistido no título aberto
    effect((onCleanup) => {
      const contentId = this.itemId();
      untracked(() => this.watchedState.set(EMPTY_WATCHED));
      if (!contentId) return;
      const subscription = this.watchedApi
        .getState(contentId)
        .pipe(catchError(() => of(null)))
        .subscribe((state) => {
          if (state) this.watchedState.set(toWatchedView(state));
        });
      onCleanup(() => subscription.unsubscribe());
    });

    // Sala da página pronta (título e episódios carregados): abre o player uma vez por sala
    effect(() => {
      const room = this.partyRoom();
      const titleReady = !this.loading() && this.item()?.id === room?.contentId;
      if (!room || !titleReady || this.openedPartyRoomId === room.id) return;
      untracked(() => this.openPartyPlayer(room));
    });

    // Convidado: anfitrião trocou episódio ou áudio
    effect(() => {
      const room = this.partyRoom();
      if (!room || this.party.isHost() || this.openedPartyRoomId !== room.id) return;
      if (toPartyMediaKey(room.season, room.episodeId, room.audio) === this.partyMediaKey) return;
      untracked(() => this.followPartyMedia(room));
    });

    // Sem o parâmetro limpa o valor, senão vaza para o próximo título aberto
    this.route.queryParamMap.subscribe((qParams) => {
      if (qParams.get('autoplay') === 'true') {
        this.autoPlayRequested.set(true);
      }
      this.targetEpisodeId.set(qParams.get('episodeId'));
      this.partyId.set(qParams.get('party'));
      this.partyError.set(null);
      const season = Number(qParams.get('season')) || null;
      this.targetSeason.set(season);
      if (season) this.selectedSeason.set(season);
    });

    this.route.paramMap.pipe(
      switchMap((params) => {
        const id = params.get('id');
        if (!id) return of(null);

        return params.get('type') === 'series'
          ? this.api.getSeriesById(id).pipe(map((series: any) => ({
              ...seriesToMediaItem(series),
              ...this.mapTitleDetails(series),
              parentalRating: series.parentalRating ? String(series.parentalRating) : undefined,
              totalSeasons: Number(series.totalSeasons || series.numberSeasons) || 1,
              highQuality: series.highQuality ?? series.HighQuality ?? false,
            })))
          : this.api.getMovieById(id).pipe(map((movie: any) => ({
              ...toMediaItem(movie),
              ...this.mapTitleDetails(movie),
              duration: movie.duration || movie.durationHHmm,
              parentalRating: movie.parentalRating ? String(movie.parentalRating) : undefined,
              videoResolverUrl: movie.videoResolverURL || movie.urlResolverPath,
              alternativeVideoResolverUrl: movie.alternativeVideoResolverURL || movie.alternativeVideoResolverUrl,
              highQuality: movie.highQuality ?? movie.HighQuality ?? false,
              subtitleUrl: movie.subtitleURL || movie.subtitleUrl || null,
              trailerYoutubeId: movie.trailerVideoYoutubeId || null,
            })));
      }),
      catchError(() => of(null)),
    ).subscribe(async (item: WatchItem | null) => {
      this.item.set(item);
      this.playerError.set(false);
      this.error.set(item ? null : 'Não foi possível encontrar este título.');

      // Skeleton fica até imagens do topo, cor do fundo, recomendados e episódios chegarem
      if (item) {
        const imageUrl = item.backdrop || item.poster;
        if (item.type === 'movie') this.loadMovieDetails(item.id);
        else this.loadSeriesDetails(item.id);
        await Promise.all([
          preloadImage(imageUrl ? tmdbImage(imageUrl, 'original') : null),
          extractImageTint(imageUrl ? tmdbImage(imageUrl, 'w500') : null).then((tint) => this.tint.set(tint)),
          preloadImage(item.logoUrl ? tmdbImage(item.logoUrl, 'w500') : null),
          this.loadRecommended(item),
          item.type === 'series' ? this.loadEpisodes(item.id, this.targetSeason() || this.resumeProgress()?.season || 1) : null,
        ]);
      }

      this.loading.set(false);

      if (item && item.type !== 'series') {
        if (this.autoPlayRequested()) {
          this.autoPlayRequested.set(false);
          this.openPlayer();
        } else {
          const resolverUrl = this.getActiveResolverUrl(item);
          if (resolverUrl) {
            this.loadVideo(resolverUrl);
          }
        }
      }
    });
  }

  toggleMoreMenu(): void {
    this.moreMenuOpen.update((open) => !open);
  }

  toggleSynopsis(): void {
    this.synopsisExpanded.update((expanded) => !expanded);
  }

  // Detalhes do TMDB não seguram o skeleton; falha só esconde as seções
  private loadMovieDetails(movieId: string): void {
    this.api
      .getMovieDetails(movieId)
      .pipe(catchError(() => of(null)))
      .subscribe((details) => {
        if (this.item()?.id === movieId) this.movieDetails.set(details);
      });
  }

  private loadSeriesDetails(seriesId: string): void {
    this.api
      .getSeriesDetails(seriesId)
      .pipe(catchError(() => of(null)))
      .subscribe((details) => {
        if (this.item()?.id === seriesId) this.seriesDetails.set(details);
      });
  }

  // Complementa os episódios; falha só deixa os cards sem sinopse, data e nota
  private loadSeasonDetails(seriesId: string, season: number): void {
    this.seasonDetailsSubscription?.unsubscribe();
    this.seasonEpisodeDetails.set([]);
    this.seasonDetailsSubscription = this.api
      .getSeasonDetails(seriesId, season)
      .pipe(catchError(() => of(null)))
      .subscribe((details) => this.seasonEpisodeDetails.set(details?.episodes ?? []));
  }

  /** Falls back to the plain text title when the logo image cannot be loaded. */
  onLogoError(): void {
    this.item.update((curr) => (curr ? { ...curr, logoUrl: null } : curr));
  }

  isEpisodeWatched(ep: EpisodeItem): boolean {
    return this.watchedState().episodeIds.has(ep.id);
  }

  // Ids "ep-N" são gerados aqui quando o back não manda id
  hasWatchableId(ep: EpisodeItem): boolean {
    return !!ep.id && !/^ep-\d+$/.test(ep.id);
  }

  toggleMovieWatched(): void {
    const item = this.item();
    if (item?.type !== 'movie') return;
    this.applyWatched({ contentId: item.id, type: 'movie' }, !this.watchedState().movie);
  }

  setEpisodeWatched(ep: EpisodeItem, watched: boolean): void {
    const item = this.item();
    if (item?.type !== 'series' || !this.hasWatchableId(ep)) return;
    this.applyWatched(
      { contentId: item.id, type: 'series', season: ep.season ?? this.selectedSeason(), episodeIds: [ep.id] },
      watched,
    );
  }

  setSeasonWatched(watched: boolean): void {
    const item = this.item();
    const episodeIds = this.seasonEpisodeIds();
    if (item?.type !== 'series' || episodeIds.length === 0) return;
    this.applyWatched({ contentId: item.id, type: 'series', season: this.selectedSeason(), episodeIds }, watched);
  }

  onEpisodeMenuSelected(ep: EpisodeItem, optionId: string): void {
    this.setEpisodeWatched(ep, optionId === 'mark');
  }

  onSeasonMenuSelected(optionId: string): void {
    this.setSeasonWatched(optionId === 'mark');
  }

  // Marca sozinho ao passar de 95%, uma vez por episódio/filme nesta visita
  private autoMarkWatched(episode: EpisodeItem | null): void {
    const item = this.item();
    if (!item) return;
    const key = `${item.id}|${episode?.id ?? 'movie'}`;
    if (this.autoMarkedKeys.has(key)) return;
    if (episode) {
      if (!this.hasWatchableId(episode) || this.isEpisodeWatched(episode)) return;
      this.autoMarkedKeys.add(key);
      this.setEpisodeWatched(episode, true);
      return;
    }
    if (item.type !== 'movie' || this.watchedState().movie) return;
    this.autoMarkedKeys.add(key);
    this.toggleMovieWatched();
  }

  // Atualiza na hora; no erro desfaz só o que este pedido mudou, no sucesso adota a resposta do back
  private applyWatched(request: WatchedRequest, watched: boolean): void {
    const before = this.watchedState();
    const changedIds = (request.episodeIds ?? []).filter((id) => before.episodeIds.has(id) !== watched);
    if (request.type === 'movie' ? before.movie === watched : changedIds.length === 0) return;

    this.watchedState.set(this.withWatched(before, request, changedIds, watched));
    const call = watched ? this.watchedApi.mark(request) : this.watchedApi.unmark(request);
    call.subscribe({
      next: (state) => {
        if (this.item()?.id === request.contentId) this.watchedState.set(toWatchedView(state));
      },
      error: () => {
        if (this.item()?.id !== request.contentId) return;
        this.watchedState.update((current) => this.withWatched(current, request, changedIds, !watched));
        this.showWatchedError();
      },
    });
  }

  private withWatched(state: WatchedView, request: WatchedRequest, ids: string[], watched: boolean): WatchedView {
    if (request.type === 'movie') return { ...state, movie: watched };
    const episodeIds = new Set(state.episodeIds);
    ids.forEach((id) => (watched ? episodeIds.add(id) : episodeIds.delete(id)));
    return { ...state, episodeIds };
  }

  private showWatchedError(): void {
    this.watchedError.set(WATCHED_ERROR_MESSAGE);
    if (this.watchedErrorTimer) clearTimeout(this.watchedErrorTimer);
    this.watchedErrorTimer = setTimeout(() => this.watchedError.set(null), WATCHED_ERROR_VISIBLE_MS);
  }

  episodeTag(ep: EpisodeItem, index: number): string {
    return `T${ep.season ?? this.selectedSeason()} E${ep.number ?? index + 1}`;
  }

  // "1989-12-18" -> "18 Dez 1989", sem deslocar o dia pelo fuso
  formatEpisodeDate(value?: string | null): string {
    const [year, month, day] = (value ?? '').slice(0, 10).split('-').map(Number);
    if (!year || !month || !day) return '';
    const date = new Date(year, month - 1, day);
    const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(date).replace('.', '');
    return `${day} ${capitalizeFirstLetter(shortMonth)} ${year}`;
  }

  /** Hero logo plus the origin fields shown in the details section. */
  private mapTitleDetails(raw: any): Pick<WatchItem, 'logoUrl' | 'countryName' | 'originalLanguageName'> {
    return {
      logoUrl: this.api.resolveMediaUrl(raw.logoURL || raw.logoUrl),
      countryName: this.toDisplayName('region', raw.countryOfOrigin || raw.CountryOfOrigin),
      originalLanguageName: this.toDisplayName('language', raw.originalLanguage || raw.OriginalLanguage),
    };
  }

  /** Turns ISO codes ("US", "en") into readable names, leaving plain names untouched. */
  private toDisplayName(type: 'region' | 'language', value?: string | null): string | null {
    const raw = value?.trim();
    if (!raw) return null;

    const isRegionCode = type === 'region' && /^[a-z]{2}$/i.test(raw);
    const isLanguageCode = type === 'language' && /^[a-z]{2,3}$/i.test(raw);
    if (!isRegionCode && !isLanguageCode) return raw;

    try {
      const code = type === 'region' ? raw.toUpperCase() : raw.toLowerCase();
      const name = new Intl.DisplayNames(['pt-BR'], { type }).of(code);
      return name ? capitalizeFirstLetter(name) : raw;
    } catch {
      return raw;
    }
  }

  private loadRecommended(item: WatchItem): Promise<void> {
    const rec$ = item.type === 'series'
      ? this.api.getSeriesRecommended(item.id).pipe(map((list) => list.map(seriesToMediaItem)), catchError(() => of([])))
      : this.api.getMoviesRecommended(item.id).pipe(map((list) => list.map(toMediaItem)), catchError(() => of([])));

    return firstValueFrom(rec$, { defaultValue: [] }).then((list) => this.recommended.set(list));
  }

  onPlayerError(): void {
    this.playerError.set(true);
  }

  // Pré-resolve em segundo plano ao abrir a página. Em caso de falha, não seta nada
  // (nada de usar a URL do resolver como vídeo) - o clique no play re-resolve e aí
  // sim mostra o aviso pro usuário.
  private loadVideo(resolverUrl: string): void {
    this.resolvingVideo.set(true);
    this.api.resolveVideoUrl(resolverUrl).pipe(catchError(() => of(null))).subscribe((video) => {
      this.resolvingVideo.set(false);
      if (!video?.url) return;
      // Ignora respostas de um áudio que já foi trocado.
      if (resolverUrl !== this.getActiveResolverUrl(this.item())) return;
      this.applyMovieVideo(resolverUrl, video);
    });
  }

  private applyMovieVideo(
    resolverUrl: string,
    video: ResolvedVideoResponse,
  ): void {
    const url = video.url;
    const format = video.streamFormat || (url.includes('.m3u8') ? 'hls' : 'mp4');
    this.movieResolvedFrom = resolverUrl;
    this.item.update((item) => item ? {
      ...item,
      videoUrl: url,
      streamFormat: format,
      sources: video.sources || [],
    } : item);
  }

  private handleResolveFailure(): void {
    this.playerOpen.set(false);
    this.playerError.set(true);
    alert('Não foi possível carregar o vídeo agora. Tente novamente em instantes.');
  }

  /** The episodes endpoint has shown up as a bare array, {episodes} and {items}. */
  private mapEpisodes(res: any, season: number): EpisodeItem[] {
    let rawList: any[] = [];
    if (Array.isArray(res)) {
      rawList = res;
    } else if (res?.episodes && Array.isArray(res.episodes)) {
      rawList = res.episodes;
    } else if (res?.items && Array.isArray(res.items)) {
      rawList = res.items;
    }

    return rawList.map((ep: any, index: number) => ({
      id: ep.id || `ep-${index}`,
      title: ep.title || `Episódio ${ep.number ?? index + 1}`,
      number: ep.number ?? index + 1,
      season: ep.season ?? season,
      bannerUrl: ep.bannerURL || ep.bannerUrl,
      duration: ep.duration ? (typeof ep.duration === 'number' ? `${Math.floor(ep.duration / 60)} min` : String(ep.duration)) : ep.durationHHmm,
      durationSeconds: Number(ep.durationSeconds) || undefined,
      overview: ep.synopsis || ep.overview || ep.description,
      airDate: ep.airDate || ep.releaseDate || ep.firstAirDate,
      videoResolverUrl: ep.videoResolverURL || ep.urlResolverPath || ep.video?.url,
      alternativeVideoResolverUrl: ep.alternativeVideoResolverURL || ep.alternativeVideoResolverUrl,
      videoUrl: ep.video?.url,
      streamFormat: ep.video?.streamFormat || 'mp4',
      sources: ep.video?.sources || ep.sources || [],
      highQuality: ep.highQuality ?? ep.HighQuality ?? false,
      subtitleUrl: ep.subtitleURL || ep.subtitleUrl || null,
    }));
  }

  // Resolve quando a temporada termina (ou é cancelada por outra)
  private loadEpisodes(seriesId: string, season: number, playFirstEpisode = false): Promise<void> {
    this.episodesSubscription?.unsubscribe();
    this.selectedSeason.set(season);
    this.loadSeasonDetails(seriesId, season);
    this.loadingEpisodes.set(true);
    this.episodesError.set(null);
    let settle!: () => void;
    const settled = new Promise<void>((resolve) => (settle = resolve));
    this.episodesSubscription = this.api.getEpisodes(seriesId, season).pipe(
      catchError(() => {
        this.episodesError.set('Não foi possível carregar os episódios. Tente novamente.');
        return of([]);
      }),
      finalize(() => settle()),
    ).subscribe((res: any) => {
      this.loadingEpisodes.set(false);
      const list = this.mapEpisodes(res, season);

      this.episodes.set(list);
      this.episodesSeason.set(season);

      if (playFirstEpisode) {
        if (list[0]) this.playEpisode(list[0]);
        return;
      }

      if (this.autoPlayRequested()) {
        this.autoPlayRequested.set(false);
        const targetEpId = this.targetEpisodeId();
        const targetEp = (targetEpId ? list.find((e) => e.id === targetEpId) : null) || list[0];
        if (targetEp) {
          this.playEpisode(targetEp);
        }
      }
    });
    return settled;
  }
}
