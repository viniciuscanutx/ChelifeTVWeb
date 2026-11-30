import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { FriendSearchResult, FriendsList } from '../models/friend.model';
import { RuntimeConfigService } from './runtime-config.service';

@Injectable({ providedIn: 'root' })
export class FriendsService {
  private readonly http = inject(HttpClient);
  private readonly runtime = inject(RuntimeConfigService);

  /** Lido sob demanda: `config.json` só é carregado no app initializer. */
  private get base(): string {
    return `${this.runtime.apiUrl}Api/Friends`;
  }

  getFriends() {
    return this.http.get<FriendsList>(this.base);
  }

  search(term: string) {
    return this.http.get<FriendSearchResult[]>(`${this.base}/Search`, { params: { term } });
  }

  sendRequest(userId: string) {
    return this.http.post<void>(`${this.base}/Requests`, { userId });
  }

  acceptRequest(userId: string) {
    return this.http.post<void>(`${this.base}/Requests/${encodeURIComponent(userId)}/Accept`, {});
  }

  // Recusa um pedido recebido ou cancela um enviado
  deleteRequest(userId: string) {
    return this.http.delete<void>(`${this.base}/Requests/${encodeURIComponent(userId)}`);
  }

  removeFriend(userId: string) {
    return this.http.delete<void>(`${this.base}/${encodeURIComponent(userId)}`);
  }
}
