import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { RuntimeConfigService } from './runtime-config.service';

export interface WatchedState {
  watched: boolean;
  episodeIds: string[];
}

export interface WatchedRequest {
  contentId: string;
  type: 'movie' | 'series';
  season?: number;
  episodeIds?: string[];
}

@Injectable({ providedIn: 'root' })
export class WatchedService {
  private readonly runtime = inject(RuntimeConfigService);
  private readonly http = inject(HttpClient);

  // Lido sob demanda: `config.json` só é carregado no app initializer
  private get base(): string {
    return `${this.runtime.apiUrl}Api/Watched`;
  }

  getState(contentId: string): Observable<WatchedState> {
    return this.http.get<WatchedState>(`${this.base}/${contentId}`);
  }

  mark(request: WatchedRequest): Observable<WatchedState> {
    return this.http.post<WatchedState>(this.base, request);
  }

  unmark(request: WatchedRequest): Observable<WatchedState> {
    return this.http.post<WatchedState>(`${this.base}/Remove`, request);
  }
}
