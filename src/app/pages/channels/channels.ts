import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { catchError, of } from 'rxjs';
import { ContentApiService } from '../../shared/data/content-api.service';
import type { ChannelCategoryGroup, ChannelResponse, VideoSource } from '../../shared/data/content-api.types';
import { VideoPlayerModal } from '../../shared/components/video-player-modal/video-player-modal';
import { ChannelFavoritesService } from '../../shared/services/channel-favorites.service';
import { capitalizeFirstLetter } from '../../utils/utils';

const ALL_GROUP = 'todos';
const FAVORITES_GROUP = 'favoritos';
const SKELETON_GROUP_COUNT = 10;
const SKELETON_CARD_COUNT = 24;

interface ChannelGroupEntry {
  value: string;
  label: string;
  count: number;
}

function normalize(text: string | undefined): string {
  return (text ?? '').toLocaleLowerCase('pt-BR');
}

@Component({
  selector: 'app-channels',
  imports: [VideoPlayerModal],
  templateUrl: './channels.html',
  styleUrl: './channels.css',
})
export class ChannelsPage implements OnInit {
  readonly capitalizeFirstLetter = capitalizeFirstLetter;
  readonly allGroup = ALL_GROUP;
  readonly favoritesGroup = FAVORITES_GROUP;
  protected readonly skeletonGroups = Array.from({ length: SKELETON_GROUP_COUNT }, (_, index) => index);
  protected readonly skeletonCards = Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => index);

  private readonly api = inject(ContentApiService);
  readonly favorites = inject(ChannelFavoritesService);

  readonly groups = signal<ChannelCategoryGroup[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  // Busca da lateral (grupos) e busca da grade (canais)
  readonly groupSearch = signal('');
  readonly channelSearch = signal('');
  readonly selectedGroup = signal<string>(ALL_GROUP);

  readonly activeChannel = signal<ChannelResponse | null>(null);
  readonly playerOpen = signal<boolean>(false);
  readonly streamUrl = signal<string | null>(null);
  readonly streamFormat = signal<string>('hls');
  readonly streamSources = signal<VideoSource[]>([]);
  readonly resolvingStream = signal<boolean>(false);

  // Lista única de canais (a API pode repetir o canal em mais de um grupo), em ordem alfabética
  readonly allChannels = computed<ChannelResponse[]>(() => {
    const byId = new Map<string, ChannelResponse>();
    for (const group of this.groups()) {
      for (const channel of group.items ?? []) byId.set(channel.id, channel);
    }
    return [...byId.values()].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  });

  readonly groupEntries = computed<ChannelGroupEntry[]>(() => {
    const counts = new Map<string, number>();
    for (const channel of this.allChannels()) {
      for (const category of new Set(channel.categories.map(normalize))) {
        counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
    const categories = [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
      .map(([value, count]) => ({ value, label: capitalizeFirstLetter(value), count }));
    const favoritesCount = this.allChannels().filter((channel) => this.favorites.favoriteIds().has(channel.id)).length;
    return [
      { value: ALL_GROUP, label: 'Todos', count: this.allChannels().length },
      { value: FAVORITES_GROUP, label: 'Favoritos', count: favoritesCount },
      ...categories,
    ];
  });

  // Busca da lateral acha o grupo pelo nome ou por um canal que está nele
  readonly visibleGroupEntries = computed<ChannelGroupEntry[]>(() => {
    const term = normalize(this.groupSearch().trim());
    if (!term) return this.groupEntries();
    return this.groupEntries().filter(
      (entry) =>
        entry.value === ALL_GROUP ||
        normalize(entry.label).includes(term) ||
        this.channelsOf(entry.value).some((channel) => normalize(channel.title).includes(term)),
    );
  });

  readonly visibleChannels = computed<ChannelResponse[]>(() => {
    const term = normalize(this.channelSearch().trim());
    return this.channelsOf(this.selectedGroup()).filter(
      (channel) =>
        !term ||
        normalize(channel.title).includes(term) ||
        channel.categories.some((category) => normalize(category).includes(term)),
    );
  });

  readonly totalChannelsCount = computed(() => this.allChannels().length);

  ngOnInit(): void {
    this.loadChannels();
  }

  loadChannels(): void {
    this.loading.set(true);
    this.error.set(null);

    this.api
      .getChannels(200)
      .pipe(
        catchError((err) => {
          console.error('Erro ao carregar canais:', err);
          this.error.set('Não foi possível carregar a lista de canais.');
          return of(null);
        }),
      )
      .subscribe((data) => {
        this.loading.set(false);
        const normalized = this.normalizeChannelsResponse(data);
        this.groups.set(normalized);
      });
  }

  private normalizeChannelsResponse(res: any): ChannelCategoryGroup[] {
    if (!res) return [];

    let rawList: any[] = [];
    if (Array.isArray(res)) {
      rawList = res;
    } else if (Array.isArray(res?.items)) {
      rawList = res.items;
    } else if (Array.isArray(res?.channels)) {
      rawList = res.channels;
    } else if (Array.isArray(res?.data)) {
      rawList = res.data;
    }

    if (rawList.length === 0) return [];

    const isGrouped = rawList.some((item) => Array.isArray(item.items) || Array.isArray(item.channels));

    if (isGrouped) {
      return rawList.map((g) => ({
        category: g.category || g.categoryName || g.name || 'Geral',
        items: (g.items || g.channels || []).map((ch: any) => this.mapChannelItem(ch)),
      }));
    }

    const groupsMap = new Map<string, ChannelResponse[]>();
    for (const item of rawList) {
      const channel = this.mapChannelItem(item);
      const cat = Array.isArray(channel.categories) && channel.categories.length > 0 ? channel.categories[0] : 'Geral';
      if (!groupsMap.has(cat)) {
        groupsMap.set(cat, []);
      }
      groupsMap.get(cat)!.push(channel);
    }

    return Array.from(groupsMap.entries()).map(([category, items]) => ({
      category,
      items,
    }));
  }

  private mapChannelItem(ch: any): ChannelResponse {
    return {
      id: ch.id || ch.channelId || String(Math.random()),
      title: ch.title || ch.name || ch.channelTitle || 'Canal',
      categories: Array.isArray(ch.categories) ? ch.categories : (ch.category ? [ch.category] : ['Geral']),
      logoUrl: ch.logoUrl || ch.logoURL || ch.posterURL || ch.bannerURL || ch.iconUrl,
      video: ch.video || { url: ch.videoUrl || ch.url },
      urlResolverPath: ch.urlResolverPath || ch.videoResolverURL || ch.resolverPath,
      videoResolverURL: ch.videoResolverURL || ch.urlResolverPath,
    };
  }

  selectGroup(value: string): void {
    this.selectedGroup.set(value);
  }

  clearFilters(): void {
    this.channelSearch.set('');
    this.selectedGroup.set(ALL_GROUP);
  }

  onGroupSearch(event: Event): void {
    this.groupSearch.set((event.target as HTMLInputElement).value);
  }

  onChannelSearch(event: Event): void {
    this.channelSearch.set((event.target as HTMLInputElement).value);
  }

  logoOf(channel: ChannelResponse): string | null {
    return channel.logoUrl || channel.logoURL || channel.posterURL || null;
  }

  private channelsOf(group: string): ChannelResponse[] {
    if (group === ALL_GROUP) return this.allChannels();
    if (group === FAVORITES_GROUP) return this.allChannels().filter((channel) => this.favorites.favoriteIds().has(channel.id));
    return this.allChannels().filter((channel) => channel.categories.some((category) => normalize(category) === group));
  }

  playChannel(channel: ChannelResponse): void {
    this.activeChannel.set(channel);
    this.resolvingStream.set(true);
    this.streamSources.set([]);

    const directUrl = channel.video?.url;
    const resolverPath = channel.urlResolverPath || channel.videoResolverURL;

    if (resolverPath) {
      this.api
        .resolveVideoUrl(resolverPath)
        .pipe(catchError(() => of(null)))
        .subscribe((res) => {
          this.resolvingStream.set(false);
          const finalUrl = res?.url || directUrl || resolverPath;
          const fmt = res?.streamFormat || (finalUrl.includes('.m3u8') ? 'hls' : 'mp4');
          this.streamSources.set(res?.sources || []);
          this.streamUrl.set(finalUrl);
          this.streamFormat.set(fmt);
          this.playerOpen.set(true);
        });
    } else if (directUrl) {
      this.resolvingStream.set(false);
      this.streamUrl.set(directUrl);
      this.streamFormat.set(directUrl.includes('.m3u8') ? 'hls' : 'mp4');
      this.streamSources.set(channel.video?.sources || []);
      this.playerOpen.set(true);
    } else {
      this.resolvingStream.set(false);
      alert('Transmissão não disponível no momento para este canal.');
    }
  }

  closePlayer(): void {
    this.playerOpen.set(false);
    this.streamUrl.set(null);
    this.streamSources.set([]);
    this.activeChannel.set(null);
  }
}
