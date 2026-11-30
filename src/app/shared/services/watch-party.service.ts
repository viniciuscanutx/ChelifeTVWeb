import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { HubConnection } from '@microsoft/signalr';
import { firstValueFrom } from 'rxjs';
import {
  CreatePartyContent,
  FriendPresence,
  PartyChatMessage,
  PartyConnectionState,
  PartyInvite,
  PartyMember,
  PartyPlayback,
  PartyRoom,
  PartySyncTarget,
} from '../models/watch-party.model';
import { AuthService } from './auth.service';
import { RuntimeConfigService } from './runtime-config.service';

const HUB_PATH = 'hubs/watch-party';
const RECONNECT_DELAYS_MS = [0, 2000, 5000, 10000, 20000, 30000];
const RESTART_DELAY_MS = 30000;
const TOKEN_REFRESH_MARGIN_MS = 60000;
const DEFAULT_ERROR = 'Não foi possível falar com a sala agora. Tente de novo.';
const CHAT_HISTORY_LIMIT = 50;
export const PARTY_CHAT_MAX_LENGTH = 500;

// O servidor só repassa a mensagem de HubException, no fim do texto do erro
export function partyError(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const match = message.match(/HubException: (.+)$/);
  return match?.[1]?.trim() || DEFAULT_ERROR;
}

// Link da sala para mandar por fora (WhatsApp, Discord); o login volta para ele depois de entrar
export function buildPartyLink(room: Pick<PartyRoom, 'id' | 'contentType' | 'contentId'>): string {
  return `${location.origin}/watch/${room.contentType}/${room.contentId}?party=${encodeURIComponent(room.id)}`;
}

function isTokenExpiring(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp !== 'number' || payload.exp * 1000 - Date.now() < TOKEN_REFRESH_MARGIN_MS;
  } catch {
    return true;
  }
}

@Injectable({ providedIn: 'root' })
export class WatchPartyService {
  private readonly auth = inject(AuthService);
  private readonly runtime = inject(RuntimeConfigService);

  private connection: HubConnection | null = null;
  private starting: Promise<HubConnection> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;

  readonly state = signal<PartyConnectionState>('disconnected');
  readonly room = signal<PartyRoom | null>(null);
  readonly invites = signal<PartyInvite[]>([]);
  readonly closedReason = signal<string | null>(null);
  readonly playbackSync = signal<PartySyncTarget | null>(null);
  // Amigos com o site aberto agora, com a sala de cada um
  readonly friendPresence = signal<ReadonlyMap<string, FriendPresence>>(new Map());
  readonly onlineFriendIds = computed<ReadonlySet<string>>(() => new Set(this.friendPresence().keys()));
  readonly isHost = computed(() => {
    const room = this.room();
    const userId = this.auth.currentUser()?.id;
    return !!room && !!userId && room.hostId === userId;
  });

  constructor() {
    // Conecta com a conta logada (para receber convite em qualquer tela) e desconecta no logout
    effect(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      untracked(() => {
        if (userId) this.connect().catch(() => {});
        else this.disconnect();
      });
    });
  }

  async createRoom(content: CreatePartyContent): Promise<PartyRoom> {
    const connection = await this.connect();
    const room = await this.invoke<PartyRoom>(connection, 'CreateRoom', content);
    this.closedReason.set(null);
    this.applyRoom(room);
    return room;
  }

  async joinRoom(roomId: string): Promise<PartyRoom> {
    const connection = await this.connect();
    const room = await this.invoke<PartyRoom>(connection, 'JoinRoom', roomId);
    this.closedReason.set(null);
    this.applyRoom(room);
    this.dismissInvite(roomId);
    return room;
  }

  async leaveRoom(): Promise<void> {
    if (!this.room()) return;
    this.applyRoom(null);
    await this.connection?.invoke('LeaveRoom').catch(() => {});
  }

  async invite(friendId: string): Promise<void> {
    const connection = await this.connect();
    await this.invoke<void>(connection, 'Invite', friendId);
  }

  async setReady(ready: boolean): Promise<void> {
    if (!this.room() || !this.connection) return;
    await this.connection.invoke('SetReady', ready).catch(() => {});
  }

  // Só o anfitrião: comando do usuário ou pulso de posição
  async updatePlayback(state: PartyPlayback['state'], position: number): Promise<void> {
    if (!this.isHost() || !this.connection) return;
    this.playbackSync.set({ state, position, receivedAt: Date.now() });
    await this.connection.invoke('UpdatePlayback', state, position).catch(() => {});
  }

  // Só o anfitrião: outro episódio ou áudio; a sala volta pausada no início
  async changeMedia(season: number | null, episodeId: string | null, audio: PartyRoom['audio']): Promise<void> {
    if (!this.isHost() || !this.connection) return;
    try {
      this.applyRoom(await this.connection.invoke<PartyRoom>('ChangeMedia', season, episodeId, audio));
    } catch {
      // A sala segue com a mídia anterior; o próximo comando tenta de novo
    }
  }

  async sendChat(text: string): Promise<void> {
    const connection = await this.connect();
    await this.invoke<void>(connection, 'SendChat', text);
  }

  async refreshOnlineFriends(): Promise<void> {
    if (!this.connection || this.state() !== 'connected') return;
    try {
      const list = await this.connection.invoke<FriendPresence[]>('GetFriendsPresence');
      this.friendPresence.set(new Map(list.map((presence) => [presence.userId, presence])));
    } catch {
      // Mantém a lista anterior; a próxima abertura tenta de novo
    }
  }

  dismissInvite(roomId: string): void {
    this.invites.update((list) => list.filter((invite) => invite.roomId !== roomId));
  }

  clearClosedReason(): void {
    this.closedReason.set(null);
  }

  connect(): Promise<HubConnection> {
    if (this.connection && this.state() === 'connected') return Promise.resolve(this.connection);
    this.starting ??= this.startConnection().finally(() => (this.starting = null));
    return this.starting;
  }

  private async invoke<T>(connection: HubConnection, method: string, ...args: unknown[]): Promise<T> {
    try {
      return await connection.invoke<T>(method, ...args);
    } catch (error) {
      throw new Error(partyError(error));
    }
  }

  private async startConnection(): Promise<HubConnection> {
    const signalR = await import('@microsoft/signalr');
    this.connection ??= this.buildConnection(signalR);
    const connection = this.connection;
    if (connection.state !== signalR.HubConnectionState.Disconnected) return connection;

    this.state.set('connecting');
    try {
      await connection.start();
    } catch (error) {
      this.state.set('disconnected');
      this.scheduleRestart();
      throw new Error(partyError(error));
    }
    this.state.set('connected');
    await this.rejoin();
    void this.refreshOnlineFriends();
    return connection;
  }

  private buildConnection(signalR: typeof import('@microsoft/signalr')): HubConnection {
    const connection = new signalR.HubConnectionBuilder()
      .withUrl(`${this.runtime.apiUrl}${HUB_PATH}`, { accessTokenFactory: () => this.freshToken() })
      .withAutomaticReconnect(RECONNECT_DELAYS_MS)
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    connection.on('MembersChanged', (members: PartyMember[]) =>
      this.room.update((room) => (room ? { ...room, members } : room)),
    );
    connection.on('RoomClosed', ({ reason }: { reason: string }) => {
      if (!this.room()) return;
      this.applyRoom(null);
      this.closedReason.set(reason);
    });
    connection.on('PlaybackChanged', (playback: PartyPlayback) => {
      this.room.update((room) => (room ? { ...room, playback } : room));
      this.playbackSync.set({ state: playback.state, position: playback.position, receivedAt: Date.now() });
    });
    connection.on('MediaChanged', (room: PartyRoom) => this.applyRoom(room));
    connection.on('ChatMessage', (message: PartyChatMessage) =>
      this.room.update((room) =>
        room ? { ...room, chat: [...(room.chat ?? []), message].slice(-CHAT_HISTORY_LIMIT) } : room,
      ),
    );
    connection.on('InviteReceived', (invite: PartyInvite) =>
      this.invites.update((list) => [...list.filter((item) => item.roomId !== invite.roomId), invite]),
    );
    connection.on('PresenceChanged', (presence: FriendPresence) =>
      this.friendPresence.update((current) => {
        const next = new Map(current);
        if (presence.online) next.set(presence.userId, presence);
        else next.delete(presence.userId);
        return next;
      }),
    );
    connection.onreconnecting(() => this.state.set('reconnecting'));
    connection.onreconnected(() => {
      this.state.set('connected');
      void this.rejoin();
      void this.refreshOnlineFriends();
    });
    connection.onclose(() => {
      this.state.set('disconnected');
      if (this.auth.currentUser()) this.scheduleRestart();
    });
    return connection;
  }

  // Conexão nova tem outro id: volta para a sala em que estava
  private async rejoin(): Promise<void> {
    const room = this.room();
    if (!room || !this.connection) return;
    try {
      this.applyRoom(await this.connection.invoke<PartyRoom>('JoinRoom', room.id));
    } catch (error) {
      this.applyRoom(null);
      this.closedReason.set(partyError(error));
    }
  }

  private scheduleRestart(): void {
    if (this.restartTimer) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.auth.currentUser()) this.connect().catch(() => {});
    }, RESTART_DELAY_MS);
  }

  private disconnect(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.applyRoom(null);
    this.invites.set([]);
    this.friendPresence.set(new Map());
    const connection = this.connection;
    this.connection = null;
    void connection?.stop();
  }

  // Snapshot da sala também traz a posição de agora
  private applyRoom(room: PartyRoom | null): void {
    this.room.set(room);
    this.playbackSync.set(
      room ? { state: room.playback.state, position: room.playback.position, receivedAt: Date.now() } : null,
    );
  }

  // O WebSocket leva o token na conexão: renova antes se estiver para vencer
  private async freshToken(): Promise<string> {
    const token = this.auth.getAccessToken();
    if (token && !isTokenExpiring(token)) return token;
    try {
      return (await firstValueFrom(this.auth.refreshToken())).accessToken;
    } catch {
      return token ?? '';
    }
  }
}
