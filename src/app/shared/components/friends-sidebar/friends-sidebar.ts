import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
import { Observable, Subject, catchError, debounceTime, distinctUntilChanged, finalize, map, of, switchMap } from 'rxjs';
import { Friend, FriendSearchResult, FriendsList } from '../../models/friend.model';
import { FriendsService } from '../../services/friends.service';
import { FriendsSidebarService } from '../../services/friends-sidebar.service';
import { PartyTitlePickerService } from '../../services/party-title-picker.service';
import { profileError } from '../../services/profile.service';
import { WatchPartyService } from '../../services/watch-party.service';
import { ProfileAvatar } from '../profile-avatar/profile-avatar';
import { ProfileBadge } from '../profile-badge/profile-badge';

const MIN_SEARCH_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 300;
const FOCUSABLE = 'button:not([disabled]), input, [href], [tabindex]:not([tabindex="-1"])';

@Component({
  selector: 'app-friends-sidebar',
  imports: [NgTemplateOutlet, ProfileAvatar, ProfileBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './friends-sidebar.html',
  styleUrl: './friends-sidebar.css',
})
export class FriendsSidebar {
  private readonly api = inject(FriendsService);
  readonly sidebar = inject(FriendsSidebarService);
  private readonly titlePicker = inject(PartyTitlePickerService);
  readonly party = inject(WatchPartyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly list = signal<FriendsList | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly searchTerm = signal('');
  readonly results = signal<FriendSearchResult[]>([]);
  readonly searching = signal(false);
  readonly searchError = signal('');
  readonly actionError = signal('');
  readonly busyIds = signal<ReadonlySet<string>>(new Set());
  readonly confirmRemoveId = signal<string | null>(null);
  // Convites já mandados para a sala atual
  readonly invitedIds = signal<ReadonlySet<string>>(new Set());
  private invitedRoomId: string | null = null;
  readonly canSearch = computed(() => this.searchTerm().trim().length >= MIN_SEARCH_LENGTH);
  readonly showSearchHint = computed(() => this.searchTerm().trim().length > 0 && !this.canSearch());
  // Online primeiro; dentro de cada grupo mantém a ordem por nome que vem da API
  readonly sortedFriends = computed(() => {
    const friends = this.list()?.friends ?? [];
    const online = this.party.onlineFriendIds();
    return [...friends.filter((friend) => online.has(friend.id)), ...friends.filter((friend) => !online.has(friend.id))];
  });
  readonly onlineCount = computed(() => this.sortedFriends().filter((friend) => this.isOnline(friend.id)).length);

  private readonly searchTerms = new Subject<string>();
  private lastFocused: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (this.sidebar.isOpen()) untracked(() => this.onOpen());
    });

    this.searchTerms
      .pipe(
        map((term) => term.trim()),
        debounceTime(SEARCH_DEBOUNCE_MS),
        distinctUntilChanged(),
        switchMap((term) => {
          if (term.length < MIN_SEARCH_LENGTH) return of([]);
          this.searching.set(true);
          this.searchError.set('');
          return this.api.search(term).pipe(
            catchError((error) => {
              this.searchError.set(profileError(error));
              return of([]);
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((results) => {
        this.results.set(results);
        this.searching.set(false);
      });
  }

  onSearchInput(value: string): void {
    this.searchTerm.set(value);
    this.searchTerms.next(value);
  }

  close(): void {
    this.confirmRemoveId.set(null);
    this.sidebar.close();
    this.lastFocused?.focus();
    this.lastFocused = null;
  }

  // Esc fecha e o Tab circula dentro da sidebar
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      last.focus();
      event.preventDefault();
    } else if (!event.shiftKey && document.activeElement === last) {
      first.focus();
      event.preventDefault();
    }
  }

  loadFriends(showLoading = true): void {
    if (showLoading) this.loading.set(true);
    this.loadError.set('');
    this.api
      .getFriends()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.list.set(list);
          this.loading.set(false);
        },
        error: (error) => {
          this.loadError.set(profileError(error));
          this.loading.set(false);
        },
      });
  }

  isBusy(userId: string): boolean {
    return this.busyIds().has(userId);
  }

  sendRequest(userId: string): void {
    this.runAction(userId, this.api.sendRequest(userId));
  }

  acceptRequest(userId: string): void {
    this.runAction(userId, this.api.acceptRequest(userId));
  }

  deleteRequest(userId: string): void {
    this.runAction(userId, this.api.deleteRequest(userId));
  }

  isOnline(userId: string): boolean {
    return this.party.onlineFriendIds().has(userId);
  }

  // Sala em que o amigo está agora (só quando online)
  activityOf(userId: string) {
    return this.party.friendPresence().get(userId)?.activity ?? null;
  }

  isInvited(userId: string): boolean {
    return this.invitedRoomId === this.party.room()?.id && this.invitedIds().has(userId);
  }

  // Anfitrião numa sala convida direto; fora de sala escolhe o título primeiro
  async invite(friend: Friend): Promise<void> {
    const room = this.party.room();
    if (!room || !this.party.isHost()) {
      this.titlePicker.open(friend);
      return;
    }
    if (this.isBusy(friend.id)) return;
    this.busyIds.update((ids) => new Set([...ids, friend.id]));
    this.actionError.set('');
    try {
      await this.party.invite(friend.id);
      const previous = this.invitedRoomId === room.id ? [...this.invitedIds()] : [];
      this.invitedRoomId = room.id;
      this.invitedIds.set(new Set([...previous, friend.id]));
    } catch (error) {
      this.actionError.set(error instanceof Error ? error.message : 'Não foi possível convidar.');
    } finally {
      this.busyIds.update((ids) => new Set([...ids].filter((id) => id !== friend.id)));
    }
  }

  askRemove(userId: string): void {
    this.confirmRemoveId.set(userId);
  }

  cancelRemove(): void {
    this.confirmRemoveId.set(null);
  }

  confirmRemove(userId: string): void {
    this.confirmRemoveId.set(null);
    this.runAction(userId, this.api.removeFriend(userId));
  }

  private onOpen(): void {
    this.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.actionError.set('');
    this.loadFriends(!this.list());
    void this.party.refreshOnlineFriends();
    afterNextRender(() => this.searchInput()?.nativeElement.focus(), { injector: this.injector });
  }

  // Depois de cada ação recarrega a lista e a relação nos resultados da busca
  private runAction(userId: string, request: Observable<void>): void {
    if (this.isBusy(userId)) return;
    this.busyIds.update((ids) => new Set([...ids, userId]));
    this.actionError.set('');
    request
      .pipe(
        finalize(() =>
          this.busyIds.update((ids) => new Set([...ids].filter((id) => id !== userId))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.loadFriends(false);
          this.refreshSearch();
        },
        error: (error) => {
          this.actionError.set(profileError(error));
          this.loadFriends(false);
        },
      });
  }

  private refreshSearch(): void {
    if (!this.canSearch()) return;
    this.api
      .search(this.searchTerm().trim())
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((results) => {
        if (results) this.results.set(results);
      });
  }
}
