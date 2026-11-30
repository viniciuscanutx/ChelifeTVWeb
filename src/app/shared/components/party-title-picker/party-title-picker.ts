import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { ContentApiService } from '../../data/content-api.service';
import { seriesToMediaItem, toMediaItem } from '../../data/content-api.mapper';
import { CreatePartyContent, PartyContentType } from '../../models/watch-party.model';
import { FriendsSidebarService } from '../../services/friends-sidebar.service';
import { PartyShareService } from '../../services/party-share.service';
import { PartyTitlePickerService } from '../../services/party-title-picker.service';
import { WatchProgressService } from '../../services/watch-progress.service';
import { WatchPartyService } from '../../services/watch-party.service';

const SEARCH_DEBOUNCE_MS = 400;
const CONTINUE_LIMIT = 12;

interface PickableTitle {
  id: string;
  type: PartyContentType;
  title: string;
  poster: string;
  subtitle: string;
}

@Component({
  selector: 'app-party-title-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './party-title-picker.html',
  styleUrl: './party-title-picker.css',
})
export class PartyTitlePicker {
  private readonly api = inject(ContentApiService);
  private readonly progress = inject(WatchProgressService);
  private readonly party = inject(WatchPartyService);
  private readonly friendsSidebar = inject(FriendsSidebarService);
  private readonly share = inject(PartyShareService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  readonly picker = inject(PartyTitlePickerService);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly term = signal('');
  readonly results = signal<PickableTitle[]>([]);
  readonly searching = signal(false);
  readonly creatingId = signal<string | null>(null);
  readonly error = signal('');
  readonly hasTerm = computed(() => this.term().trim().length > 0);

  // Sem busca mostra o Continuar Assistindo
  readonly continueWatching = computed<PickableTitle[]>(() =>
    this.progress
      .items()
      .slice(0, CONTINUE_LIMIT)
      .map((item) => ({
        id: item.contentId,
        type: item.type,
        title: item.title,
        poster: item.poster,
        subtitle: item.type === 'series' && item.episodeNumber
          ? `T${item.season ?? 1} E${item.episodeNumber}`
          : item.type === 'series' ? 'Série' : 'Filme',
      })),
  );

  readonly visibleTitles = computed(() => (this.hasTerm() ? this.results() : this.continueWatching()));

  private readonly terms = new Subject<string>();

  constructor() {
    effect(() => {
      if (!this.picker.target()) return;
      untracked(() => {
        this.reset();
        afterNextRender(() => this.searchInput()?.nativeElement.focus(), { injector: this.injector });
      });
    });

    this.terms
      .pipe(
        map((term) => term.trim()),
        debounceTime(SEARCH_DEBOUNCE_MS),
        distinctUntilChanged(),
        switchMap((term) => {
          if (!term) return of([]);
          this.searching.set(true);
          return this.api.search(term).pipe(
            map((res: any) => [
              ...(res?.movies || []).map(toMediaItem),
              ...(res?.series || []).map(seriesToMediaItem),
            ]),
            catchError(() => of([])),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((items) => {
        this.searching.set(false);
        this.results.set(
          items.map((item) => ({
            id: item.id,
            type: item.type,
            title: item.title,
            poster: item.poster,
            subtitle: [item.type === 'movie' ? 'Filme' : 'Série', item.year || null].filter(Boolean).join(' · '),
          })),
        );
      });
  }

  onSearchInput(value: string): void {
    this.term.set(value);
    this.terms.next(value);
  }

  close(): void {
    if (this.creatingId()) return;
    this.picker.close();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    this.close();
  }

  // Cria a sala, convida o amigo e abre o título esperando ele entrar
  async pick(title: PickableTitle): Promise<void> {
    const friend = this.picker.target();
    if (!friend || this.creatingId()) return;
    this.creatingId.set(title.id);
    this.error.set('');
    try {
      const room = await this.party.createRoom(this.toPartyContent(title));
      await this.party.invite(friend.id);
      this.picker.close();
      this.friendsSidebar.close();
      await this.router.navigate(['/watch', title.type, title.id], { queryParams: { party: room.id } });
      this.share.open();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Não foi possível criar a sala.');
    } finally {
      this.creatingId.set(null);
    }
  }

  // Série abre no episódio de retomada; sem progresso o player escolhe o primeiro
  private toPartyContent(title: PickableTitle): CreatePartyContent {
    const resume = title.type === 'series' ? this.progress.getItemProgress(title.id) : null;
    return {
      contentType: title.type,
      contentId: title.id,
      title: title.title,
      poster: title.poster || null,
      season: resume?.season ?? null,
      episodeId: resume?.episodeId ?? null,
      audio: 'dub',
    };
  }

  private reset(): void {
    this.term.set('');
    this.results.set([]);
    this.error.set('');
    this.searching.set(false);
    this.terms.next('');
  }
}
