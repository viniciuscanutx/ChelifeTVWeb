import { DOCUMENT } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive, NavigationEnd } from '@angular/router';
import { Subject, Subscription, catchError, debounceTime, distinctUntilChanged, filter, of, switchMap } from 'rxjs';
import { ContentApiService } from '../../data/content-api.service';
import { seriesToMediaItem, toMediaItem } from '../../data/content-api.mapper';
import { MediaItem } from '../media-card/media-card';
import { AuthService } from '../../services/auth.service';
import { FriendsSidebarService } from '../../services/friends-sidebar.service';
import { ProfileAvatar } from '../profile-avatar/profile-avatar';

const IMMERSIVE_ROUTE = /^\/((?=[?#]|$)|profile(?=[?#]|$)|(watch|assistir)\/)/;
// Telas de título e de pessoa ficam sem a barra do topo, só com o voltar delas
const HIDDEN_TOPBAR_ROUTE = /^\/(watch|assistir|person)\//;
const SCROLL_THRESHOLD_PX = 24;

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive, ProfileAvatar],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar implements OnDestroy {
  private readonly router = inject(Router);
  private readonly api = inject(ContentApiService);
  readonly authService = inject(AuthService);
  private readonly friendsSidebar = inject(FriendsSidebarService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly desktopSearch = viewChild<ElementRef<HTMLElement>>('desktopSearch');
  private readonly desktopSearchInput = viewChild<ElementRef<HTMLInputElement>>('desktopSearchInput');
  // Foco dado só pelo hover: some quando o mouse sai sem o usuário ter usado o campo
  private searchFocusedByHover = false;

  readonly searchOpen = signal(false);
  readonly searchQuery = signal('');
  readonly currentUrl = signal('');
  readonly isSearching = signal(false);
  readonly searchResults = signal<MediaItem[]>([]);
  readonly dropdownOpen = signal(false);
  readonly accountMenuOpen = signal(false);
  readonly isLoginPage = computed(() => this.currentUrl().startsWith('/login'));
  /** Páginas com imagem de fundo no topo: a navbar fica sobre ela, transparente até rolar. */
  readonly isImmersivePage = computed(() => IMMERSIVE_ROUTE.test(this.currentUrl()));
  readonly scrolled = signal(false);
  readonly isTransparent = computed(() => this.isImmersivePage() && !this.scrolled());
  readonly isTopbarHidden = computed(() => HIDDEN_TOPBAR_ROUTE.test(this.currentUrl()));
  // Resultado destacado no dropdown da busca do computador (-1 = nenhum)
  readonly activeResult = signal(-1);
  // Busca do computador continua aberta com texto digitado ou resultados na tela
  readonly isDesktopSearchOpen = computed(() => !!this.searchQuery().trim() || this.dropdownOpen());

  private readonly searchSubject = new Subject<string>();
  private readonly sub: Subscription;

  constructor() {
    // Remove o espaço reservado da navbar no layout para o fundo da página subir até o topo.
    effect(() => this.document.body.classList.toggle('nav-immersive', this.isImmersivePage()));
    effect(() => this.document.body.classList.toggle('nav-topbar-hidden', this.isTopbarHidden()));

    this.currentUrl.set(this.router.url);
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        // A página nova só volta ao topo depois de renderizar; relê a rolagem nesse momento.
        afterNextRender(() => this.updateScrolled(), { injector: this.injector });
        this.searchOpen.set(false);
        this.dropdownOpen.set(false);
        this.accountMenuOpen.set(false);
      });

    this.sub = this.searchSubject
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        switchMap((term) => {
          const q = term.trim();
          if (!q) {
            this.isSearching.set(false);
            this.searchResults.set([]);
            this.dropdownOpen.set(false);
            return of(null);
          }
          this.isSearching.set(true);
          this.dropdownOpen.set(true);
          return this.api.search(q).pipe(catchError(() => of(null)));
        }),
      )
      .subscribe((res: any) => {
        this.isSearching.set(false);
        this.activeResult.set(-1);
        if (!res) {
          this.searchResults.set([]);
          return;
        }
        const movies = (res.movies || res.items?.movies || []).map(toMediaItem);
        const series = (res.series || res.items?.series || []).map(seriesToMediaItem);
        this.searchResults.set([...movies, ...series]);
      });
  }

  // Clique fora da busca do computador fecha o dropdown
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    const search = this.desktopSearch()?.nativeElement;
    if (this.dropdownOpen() && search && !search.contains(event.target as Node)) this.dropdownOpen.set(false);
  }

  reopenDropdown(): void {
    if (this.searchQuery().trim()) this.dropdownOpen.set(true);
  }

  onSearchKeydown(event: KeyboardEvent): void {
    const results = this.searchResults();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!results.length) return;
      event.preventDefault();
      this.dropdownOpen.set(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.activeResult.update((index) => Math.min(results.length - 1, Math.max(0, index + step)));
      this.document.getElementById(`nav-search-option-${this.activeResult()}`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter') {
      const item = results[this.activeResult()];
      if (!item || !this.dropdownOpen()) return;
      event.preventDefault();
      this.router.navigate(['/watch', item.type, item.id]);
      this.closeSearch();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.dropdownOpen()) {
        this.dropdownOpen.set(false);
        return;
      }
      // Segundo Esc limpa e recolhe a busca
      this.clearSearch();
      (event.target as HTMLInputElement).blur();
    }
  }

  onSearchMouseEnter(): void {
    const input = this.desktopSearchInput()?.nativeElement;
    if (!input || this.document.activeElement === input) return;
    input.focus({ preventScroll: true });
    this.searchFocusedByHover = true;
  }

  onSearchMouseLeave(): void {
    if (!this.searchFocusedByHover || this.isDesktopSearchOpen()) return;
    this.searchFocusedByHover = false;
    this.desktopSearchInput()?.nativeElement.blur();
  }

  clearHoverFocus(): void {
    this.searchFocusedByHover = false;
  }

  focusSearchInput(): void {
    this.searchFocusedByHover = false;
    this.desktopSearchInput()?.nativeElement.focus();
  }

  @HostListener('window:scroll')
  updateScrolled(): void {
    this.scrolled.set(window.scrollY > SCROLL_THRESHOLD_PX);
  }

  toggleSearch(): void {
    this.searchOpen.update((v) => !v);
    if (!this.searchOpen()) {
      this.clearSearch();
    }
  }

  closeSearch(): void {
    this.searchOpen.set(false);
    this.clearSearch();
  }

  clearSearch(): void {
    this.activeResult.set(-1);
    this.searchQuery.set('');
    this.searchResults.set([]);
    this.dropdownOpen.set(false);
    this.isSearching.set(false);
  }

  onSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.searchQuery.set(val);
    this.searchSubject.next(val);
  }

  onResultClick(): void {
    this.closeSearch();
  }

  toggleAccountMenu(): void {
    this.accountMenuOpen.update((v) => !v);
  }

  openFriends(): void {
    this.accountMenuOpen.set(false);
    this.friendsSidebar.open();
  }

  logout(): void {
    this.accountMenuOpen.set(false);
    this.authService.logout().subscribe(() => this.router.navigate(['/login']));
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
