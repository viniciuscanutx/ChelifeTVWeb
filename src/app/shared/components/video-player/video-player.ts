import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import Hls from 'hls.js';
import type { Subscription } from 'rxjs';
import type { VideoSource } from '../../data/content-api.types';
import type { SubtitleCue } from '../../data/subtitle-parser';
import { SubtitleService } from '../../services/subtitle.service';
import type { PartySyncTarget } from '../../models/watch-party.model';
import { syncCorrection } from '../../services/watch-party-sync';

type VideoState = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

// Segundos antes do fim em que o card do próximo episódio aparece
const NEXT_EPISODE_LEAD_SECONDS = 50;
type SubtitleStatus = 'none' | 'loading' | 'ready' | 'error';

// Assistir Junto: conferência da sincronia e espera depois de um salto (deixa o buffer encher)
const SYNC_INTERVAL_MS = 1000;
const SYNC_SEEK_COOLDOWN_MS = 3000;

export interface PlayerUserControl {
  state: 'playing' | 'paused';
  position: number;
}

interface PlacedCue {
  cue: VTTCue;
  start: number;
  end: number;
}

interface QualityLevel {
  id: string;
  label: string;
  hlsIndex?: number;
  source?: VideoSource;
}

@Component({
  selector: 'app-video-player',
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-player.html',
  styleUrl: './video-player.css',
})
export class VideoPlayer implements OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly subtitles = inject(SubtitleService);

  readonly src = input.required<string>();
  readonly streamFormat = input<string>('mp4');
  readonly sources = input<VideoSource[]>([]);
  readonly poster = input<string | null>(null);
  readonly autoplay = input<boolean>(true);
  readonly startTime = input<number>(0);
  readonly hasNextEpisode = input<boolean>(false);
  readonly nextEpisodeLabel = input<string | null>(null);
  // Transmissão ao vivo: sem barra de tempo, ±10 s e velocidade
  readonly isLive = input<boolean>(false);
  readonly subtitleUrl = input<string | null>(null);
  readonly subtitleEnabled = input<boolean>(true);
  // Convidado do Assistir Junto: sem play/pause/seek/velocidade; segue o syncTarget
  readonly controlsLocked = input<boolean>(false);
  readonly syncTarget = input<PartySyncTarget | null>(null);

  readonly timeUpdate = output<{ currentTime: number; duration: number }>();
  readonly nextEpisode = output<void>();
  readonly ended = output<void>();
  // Fonte atual pronta para tocar
  readonly canPlay = output<void>();
  // Só ações do usuário (clique/teclado), nunca as aplicadas pela sincronia
  readonly userControl = output<PlayerUserControl>();

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('videoRef');

  private hls: Hls | null = null;
  private rafId: number | null = null;
  // URL da fonte carregada (com hls.js o video.src vira blob:, então não serve pra isso)
  private loadedSourceUrl: string | null = null;
  private subtitleTrack: TextTrack | null = null;
  private subtitleCues: SubtitleCue[] = [];
  private placedCues: PlacedCue[] = [];
  private subtitleRequest: Subscription | null = null;

  readonly videoState = signal<VideoState>('idle');
  readonly errorMessage = signal<string | null>(null);
  readonly showControls = signal(true);
  readonly isMuted = signal(false);
  readonly isFullscreenNative = signal(false);
  readonly isFullscreenCss = signal(false);
  readonly isFullscreen = computed(() => this.isFullscreenNative() || this.isFullscreenCss());
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly buffered = signal(0);
  readonly volume = signal(1);
  readonly playbackRate = signal(1);
  readonly isBuffering = signal(false);
  readonly qualities = signal<QualityLevel[]>([]);
  readonly customQualities = signal<QualityLevel[]>([]);
  readonly currentQuality = signal<string>('auto');
  readonly qualityOptions = computed(() =>
    this.customQualities().length > 1 ? this.customQualities() : this.qualities(),
  );
  readonly currentQualityLabel = computed(() => {
    const current = this.currentQuality();
    if (current === 'auto') return 'AUTO';
    return this.qualityOptions().find((quality) => quality.id === current)?.label || 'AUTO';
  });
  readonly showSettings = signal(false);
  readonly showVolume = signal(false);
  readonly subtitleStatus = signal<SubtitleStatus>('none');
  readonly subtitleVisible = signal(false);
  readonly subtitleOffset = signal(0);
  readonly showSubtitleMenu = signal(false);
  readonly hasSubtitle = computed(() => !!this.subtitleUrl());
  readonly subtitleOffsetLabel = computed(() => {
    const offset = this.subtitleOffset();
    return `${offset > 0 ? '+' : ''}${offset.toFixed(1).replace('.', ',')}s`;
  });

  private hideControlsTimeout: ReturnType<typeof setTimeout> | null = null;
  private unbindHandlers: (() => void) | null = null;
  private lastSyncSeekAt = 0;
  private syncRateActive = false;

  private readonly rates = [0.5, 1, 1.5, 2];
  private readonly fullscreenEvents = [
    'fullscreenchange',
    'webkitfullscreenchange',
    'mozfullscreenchange',
    'MSFullscreenChange',
  ];

  readonly progress = computed(() => {
    const d = this.duration();
    return d > 0 ? Math.min(100, (this.currentTime() / d) * 100) : 0;
  });

  readonly bufferedProgress = computed(() => {
    const d = this.duration();
    return d > 0 ? Math.min(100, (this.buffered() / d) * 100) : 0;
  });

  // X do card cancela o autoplay só deste vídeo
  readonly nextEpisodeDismissed = signal(false);

  readonly showNextEpisodeCard = computed(() => {
    if (!this.hasNextEpisode() || this.nextEpisodeDismissed()) return false;
    const state = this.videoState();
    if (state === 'ended' || state === 'error') return false;
    const d = this.duration();
    return isFinite(d) && d > NEXT_EPISODE_LEAD_SECONDS && d - this.currentTime() <= NEXT_EPISODE_LEAD_SECONDS;
  });

  readonly currentTimeLabel = computed(() => this.formatTime(this.currentTime()));
  readonly durationLabel = computed(() => this.formatTime(this.duration()));

  constructor() {
    this.fullscreenEvents.forEach((evt) =>
      document.addEventListener(evt, this.onFullscreenChange)
    );
    effect(() => {
      const sources = this.sources();
      const customQualities = this.toCustomQualities(sources);
      this.customQualities.set(customQualities);

      const currentUrl = this.src();
      const currentSource = customQualities.find((quality) => quality.source?.url === currentUrl);
      this.currentQuality.set(currentSource?.id || 'auto');
    });
    effect(() => {
      const url = this.src();
      const format = this.streamFormat();
      untracked(() => this.nextEpisodeDismissed.set(false));
      this.loadVideo(url, format);
    });
    effect(() => {
      const video = this.videoRef()?.nativeElement;
      const url = this.subtitleUrl();
      if (video) untracked(() => this.loadSubtitle(video, url));
    });
    effect((onCleanup) => {
      const target = this.syncTarget();
      if (!target) {
        untracked(() => this.resetSyncRate());
        return;
      }
      untracked(() => this.applySync());
      const timer = setInterval(() => this.applySync(), SYNC_INTERVAL_MS);
      onCleanup(() => clearInterval(timer));
    });
    effect(() => {
      const enabled = this.subtitleEnabled();
      untracked(() => {
        if (this.subtitleStatus() === 'ready') this.setSubtitleVisible(enabled);
      });
    });
  }

  ngOnDestroy(): void {
    this.cleanup();
    this.subtitleRequest?.unsubscribe();
    this.clearSubtitleCues();
    this.exitCssFullscreen();
    this.fullscreenEvents.forEach((evt) =>
      document.removeEventListener(evt, this.onFullscreenChange)
    );
  }

  private cleanup(): void {
    this.unbindHandlers?.();
    this.unbindHandlers = null;
    this.stopProgressLoop();
    if (this.hideControlsTimeout) {
      clearTimeout(this.hideControlsTimeout);
      this.hideControlsTimeout = null;
    }
    this.hls?.destroy();
    this.hls = null;
  }

  private bindVideoEvents(video: HTMLVideoElement): void {
    this.unbindHandlers?.();

    const onPlay = () => {
      this.videoState.set('playing');
      this.isBuffering.set(false);
    };
    const onPause = () => {
      if (!video.ended) this.videoState.set('paused');
    };
    const onEnded = () => {
      this.videoState.set('ended');
      this.currentTime.set(0);
      this.ended.emit();
      if (this.hasNextEpisode() && !this.nextEpisodeDismissed()) this.nextEpisode.emit();
    };
    const onError = () => {
      if (this.tryNextCustomQuality(video)) return;
      this.videoState.set('error');
      this.errorMessage.set('Não foi possível carregar o vídeo.');
    };
    const onLoadedMetadata = () => {
      this.restoreSubtitleCues(video);
      this.duration.set(video.duration || 0);
      this.volume.set(video.volume);
      this.isMuted.set(video.muted);
      const st = this.startTime();
      if (st > 0 && video.duration && st < video.duration - 5) {
        video.currentTime = st;
      }
    };
    const onCanPlay = () => {
      this.canPlay.emit();
      this.applySync();
    };
    const onWaiting = () => this.isBuffering.set(true);
    const onPlaying = () => this.isBuffering.set(false);
    const onVolumeChange = () => {
      this.volume.set(video.volume);
      this.isMuted.set(video.muted);
    };
    const onRateChange = () => this.playbackRate.set(video.playbackRate);
    const onProgress = () => this.updateBuffered(video);
    const onDurationChange = () => this.duration.set(video.duration || 0);
    const onTimeUpdate = () => {
      this.currentTime.set(video.currentTime);
      this.updateBuffered(video);
      this.timeUpdate.emit({ currentTime: video.currentTime, duration: video.duration || 0 });
    };
    const onWebkitBeginFS = () => this.zone.run(() => this.isFullscreenNative.set(true));
    const onWebkitEndFS = () =>
      this.zone.run(() => {
        this.isFullscreenNative.set(false);
        this.unlockOrientation();
      });

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('volumechange', onVolumeChange);
    video.addEventListener('ratechange', onRateChange);
    video.addEventListener('progress', onProgress);
    video.addEventListener('durationchange', onDurationChange);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('webkitbeginfullscreen', onWebkitBeginFS);
    video.addEventListener('webkitendfullscreen', onWebkitEndFS);

    this.unbindHandlers = () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', onError);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('volumechange', onVolumeChange);
      video.removeEventListener('ratechange', onRateChange);
      video.removeEventListener('progress', onProgress);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('webkitbeginfullscreen', onWebkitBeginFS);
      video.removeEventListener('webkitendfullscreen', onWebkitEndFS);
    };
  }

  private startProgressLoop(video: HTMLVideoElement): void {
    this.stopProgressLoop();
    const tick = () => {
      this.zone.run(() => {
        this.currentTime.set(video.currentTime);
        this.updateBuffered(video);
      });
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopProgressLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updateBuffered(video: HTMLVideoElement): void {
    if (video.buffered.length === 0) return;
    const end = video.buffered.end(video.buffered.length - 1);
    this.buffered.set(end);
  }

  private loadVideo(
    url: string,
    formatValue = this.streamFormat(),
    options: { preserveTime?: number; autoplay?: boolean } = {},
  ): void {
    const videoEl = this.videoRef();
    const video = videoEl?.nativeElement;
    if (!video) return;

    this.videoState.set('loading');
    this.errorMessage.set(null);

    this.hls?.destroy();
    this.hls = null;
    this.loadedSourceUrl = url;

    const format = (formatValue || '').toLowerCase();
    const isHls =
      format.includes('m3u8') || format.includes('hls') || url.includes('.m3u8');

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({ maxBufferLength: 30, maxMaxBufferLength: 90 });
      this.hls = hls;
      hls.loadSource(url);

      hls.on(Hls.Events.MANIFEST_PARSED, (_e: unknown, data: { levels: { height?: number }[] }) => {
        const levels: QualityLevel[] = data.levels
          .map((l: { height?: number }, i: number) => ({
            id: `hls-${i}`,
            label: l.height ? `${l.height}p` : `Stream ${i + 1}`,
            hlsIndex: i,
          }))
          .sort((a: QualityLevel, b: QualityLevel) => parseInt(b.label) - parseInt(a.label));
        this.qualities.set(levels);
        if (this.customQualities().length <= 1) this.currentQuality.set('auto');
      });

      hls.on(Hls.Events.ERROR, (_e: unknown, data: { type?: string; fatal?: boolean }) => {
        // Não fatal o hls.js recupera sozinho; fatal (inclusive de rede) segue pra próxima fonte
        if (!data?.fatal) return;
        hls.destroy();
        this.hls = null;
        if (this.tryNextCustomQuality(video)) return;
        this.videoState.set('error');
        this.errorMessage.set('Não foi possível carregar o vídeo.');
      });

      hls.attachMedia(video);
    } else {
      video.removeAttribute('src');
      video.load();
      video.src = url;
      video.load();
    }

    this.bindVideoEvents(video);
    this.startProgressLoop(video);

    const preserveTime = options.preserveTime ?? 0;
    if (preserveTime > 0) {
      video.addEventListener('loadedmetadata', () => {
        video.currentTime = Math.min(preserveTime, Math.max(0, (video.duration || preserveTime) - 0.5));
      }, { once: true });
    }

    if (options.autoplay ?? untracked(() => this.autoplay())) {
      this.videoPromisePlay(video);
    }
  }

  private loadSubtitle(video: HTMLVideoElement, url: string | null): void {
    this.subtitleRequest?.unsubscribe();
    this.subtitleRequest = null;
    this.clearSubtitleCues();
    this.subtitleCues = [];
    this.subtitleOffset.set(0);
    this.setSubtitleVisible(false);

    if (!url) {
      this.subtitleStatus.set('none');
      return;
    }

    this.subtitleStatus.set('loading');
    this.subtitleRequest = this.subtitles.load(url).subscribe({
      next: (cues) => {
        if (cues.length === 0) {
          this.subtitleStatus.set('error');
          return;
        }
        this.subtitleCues = cues;
        this.placeSubtitleCues(video);
        this.subtitleStatus.set('ready');
        this.setSubtitleVisible(this.subtitleEnabled());
      },
      error: () => this.subtitleStatus.set('error'),
    });
  }

  // Trilha criada uma vez por <video>: addTextTrack não tem remoção, então só trocamos as falas
  private ensureSubtitleTrack(video: HTMLVideoElement): TextTrack {
    if (!this.subtitleTrack) {
      this.subtitleTrack = video.addTextTrack('subtitles', 'Português', 'pt');
      this.subtitleTrack.mode = 'hidden';
    }
    return this.subtitleTrack;
  }

  private placeSubtitleCues(video: HTMLVideoElement): void {
    const track = this.ensureSubtitleTrack(video);
    const offset = this.subtitleOffset();
    this.placedCues = this.subtitleCues.map(({ start, end, text }) => {
      const cue = new VTTCue(Math.max(0, start + offset), Math.max(0, end + offset), text);
      track.addCue(cue);
      return { cue, start, end };
    });
  }

  // O hls.js limpa e desativa as trilhas do <video> ao trocar de fonte; recoloca as falas
  private restoreSubtitleCues(video: HTMLVideoElement): void {
    if (this.subtitleStatus() !== 'ready') return;
    this.clearSubtitleCues();
    this.placeSubtitleCues(video);
    this.setSubtitleVisible(this.subtitleVisible());
  }

  private clearSubtitleCues(): void {
    const track = this.subtitleTrack;
    this.placedCues = [];
    if (!track) return;
    // Com a trilha desativada track.cues vem null
    if (track.mode === 'disabled') track.mode = 'hidden';
    const cues = track.cues;
    if (cues) for (let i = cues.length - 1; i >= 0; i--) track.removeCue(cues[i]);
  }

  private setSubtitleVisible(visible: boolean): void {
    this.subtitleVisible.set(visible);
    if (this.subtitleTrack) this.subtitleTrack.mode = visible ? 'showing' : 'hidden';
  }

  toggleSubtitleMenu(): void {
    this.showSettings.set(false);
    this.showSubtitleMenu.update((open) => !open);
  }

  selectSubtitle(visible: boolean): void {
    if (this.subtitleStatus() !== 'ready') return;
    this.setSubtitleVisible(visible);
  }

  retrySubtitle(): void {
    const video = this.videoRef()?.nativeElement;
    if (video) this.loadSubtitle(video, this.subtitleUrl());
  }

  // Desloca todas as falas pelo offset (negativo = aparece antes, positivo = depois)
  changeSubtitleOffset(delta: number): void {
    const offset = delta === 0 ? 0 : Math.round((this.subtitleOffset() + delta) * 10) / 10;
    this.subtitleOffset.set(offset);
    this.placedCues.forEach(({ cue, start, end }) => {
      cue.startTime = Math.max(0, start + offset);
      cue.endTime = Math.max(0, end + offset);
    });
    // Reaplica o modo para o navegador redesenhar a fala ativa com o novo tempo
    if (this.subtitleTrack && this.subtitleVisible()) {
      this.subtitleTrack.mode = 'hidden';
      this.subtitleTrack.mode = 'showing';
    }
  }

  private toCustomQualities(sources: VideoSource[]): QualityLevel[] {
    const unique = new Map<string, QualityLevel>();
    sources.forEach((source, index) => {
      if (!source?.url) return;
      const label = source.quality?.trim() || 'Auto';
      const id = 'source-' + index + '-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      unique.set(id, { id, label, source });
    });
    return [...unique.values()];
  }

  private tryNextCustomQuality(video: HTMLVideoElement): boolean {
    const currentUrl = this.loadedSourceUrl || video.currentSrc || video.src;
    const currentIndex = this.customQualities().findIndex(
      (quality) => quality.source?.url === currentUrl,
    );
    const nextQuality = currentIndex >= 0
      ? this.customQualities()[currentIndex + 1]
      : this.customQualities()[0];

    if (!nextQuality?.source || nextQuality.source.url === currentUrl) return false;

    const currentTime = video.currentTime || 0;
    const autoplay = !video.paused && !video.ended;
    this.currentQuality.set(nextQuality.id);
    this.loadVideo(nextQuality.source.url, nextQuality.source.streamFormat, {
      preserveTime: currentTime,
      autoplay,
    });
    return true;
  }

  private videoPromisePlay(video: HTMLVideoElement): void {
    const p = video.play();
    if (p && typeof p.then === 'function') {
      p.catch((err: DOMException) => {
        if (err?.name === 'NotAllowedError') {
          // Autoplay com som bloqueado -> tenta mutado
          video.muted = true;
          this.isMuted.set(true);
          video.play().catch(() => {});
        }
      });
    }
  }

  onNextEpisode(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.nextEpisode.emit();
  }

  dismissNextEpisode(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.nextEpisodeDismissed.set(true);
  }

  togglePlay(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const video = this.videoRef()?.nativeElement;
    if (!video || this.controlsLocked()) return;
    if (video.paused || video.ended) {
      this.videoPromisePlay(video);
      this.userControl.emit({ state: 'playing', position: video.currentTime });
    } else {
      video.pause();
      this.userControl.emit({ state: 'paused', position: video.currentTime });
    }
  }

  toggleMute(): void {
    const video = this.videoRef()?.nativeElement;
    if (!video) return;
    video.muted = !video.muted;
  }

  changeVolume(value: number): void {
    const video = this.videoRef()?.nativeElement;
    if (!video) return;
    const v = Math.max(0, Math.min(1, value));
    video.volume = v;
    video.muted = v === 0;
  }

  jumpProgress(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const video = this.videoRef()?.nativeElement;
    const target = event.currentTarget as HTMLElement;
    if (!video || !target || this.controlsLocked()) return;
    const rect = target.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    this.seekBy(video, pct * (video.duration || 0) - video.currentTime);
  }

  seekForward(): void {
    const video = this.videoRef()?.nativeElement;
    if (video && !this.controlsLocked()) this.seekBy(video, 10);
  }

  seekBackward(): void {
    const video = this.videoRef()?.nativeElement;
    if (video && !this.controlsLocked()) this.seekBy(video, -10);
  }

  private seekBy(video: HTMLVideoElement, delta: number): void {
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
    this.userControl.emit({ state: video.paused || video.ended ? 'paused' : 'playing', position: video.currentTime });
  }

  // Leva o vídeo do convidado para onde a sala está agora
  private applySync(): void {
    const video = this.videoRef()?.nativeElement;
    const target = this.syncTarget();
    if (!video || !target || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const now = Date.now();
    const correction = syncCorrection(target, video.currentTime, now);
    if (correction.seekTo !== null && now - this.lastSyncSeekAt > SYNC_SEEK_COOLDOWN_MS) {
      this.lastSyncSeekAt = now;
      video.currentTime = Math.min(correction.seekTo, video.duration || correction.seekTo);
    }
    if (video.playbackRate !== correction.rate) video.playbackRate = correction.rate;
    this.syncRateActive = correction.rate !== 1;
    if (target.state === 'playing' && video.paused && !video.ended) this.videoPromisePlay(video);
    if (target.state === 'paused' && !video.paused) video.pause();
  }

  private resetSyncRate(): void {
    const video = this.videoRef()?.nativeElement;
    if (video && this.syncRateActive) video.playbackRate = 1;
    this.syncRateActive = false;
  }

  setPlaybackRate(rate: number): void {
    const video = this.videoRef()?.nativeElement;
    if (!video || this.controlsLocked()) return;
    video.playbackRate = rate;
    this.playbackRate.set(rate);
    this.showSettings.set(false);
  }

  loopRates(): void {
    const idx = this.rates.indexOf(this.playbackRate());
    const next = this.rates[(idx + 1) % this.rates.length] ?? 1;
    this.setPlaybackRate(next);
  }

  selectQuality(qualityId: string): void {
    if (qualityId === 'auto' && this.hls) {
      this.currentQuality.set('auto');
      this.hls.currentLevel = -1;
      this.showSettings.set(false);
      return;
    }

    const quality = this.qualityOptions().find((option) => option.id === qualityId);
    if (!quality) return;

    if (quality.hlsIndex !== undefined && this.hls) {
      this.currentQuality.set(quality.id);
      this.hls.currentLevel = quality.hlsIndex;
      this.showSettings.set(false);
      return;
    }

    if (quality.source) {
      const video = this.videoRef()?.nativeElement;
      const currentTime = video?.currentTime || 0;
      const autoplay = !!video && !video.paused && !video.ended;
      this.currentQuality.set(quality.id);
      this.loadVideo(quality.source.url, quality.source.streamFormat, {
        preserveTime: currentTime,
        autoplay,
      });
    }
    this.showSettings.set(false);
  }

  private getNativeFullscreenElement(): Element | null {
    const doc = document as any;
    return (
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement ||
      null
    );
  }

  async toggleFullscreen(): Promise<void> {
    const container = this.videoRef()?.nativeElement.parentElement as any;
    const video = this.videoRef()?.nativeElement as any;
    if (!container || !video) return;

    const isCurrentlyFs =
      !!this.getNativeFullscreenElement() ||
      !!video.webkitDisplayingFullscreen ||
      this.isFullscreenCss();

    if (isCurrentlyFs) {
      if (this.isFullscreenCss()) {
        this.exitCssFullscreen();
      }

      const doc = document as any;
      if (doc.fullscreenElement && doc.exitFullscreen) {
        await doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen().catch(() => {});
      } else if (doc.mozFullScreenElement && doc.mozCancelFullScreen) {
        await doc.mozCancelFullScreen().catch(() => {});
      } else if (doc.msFullscreenElement && doc.msExitFullscreen) {
        await doc.msExitFullscreen().catch(() => {});
      } else if (video.webkitDisplayingFullscreen && video.webkitExitFullscreen) {
        video.webkitExitFullscreen();
      }
      this.unlockOrientation();
    } else {
      let enteredNative = false;

      try {
        if (container.requestFullscreen) {
          await container.requestFullscreen();
          enteredNative = true;
        } else if (container.webkitRequestFullscreen) {
          await container.webkitRequestFullscreen();
          enteredNative = true;
        } else if (container.mozRequestFullScreen) {
          await container.mozRequestFullScreen();
          enteredNative = true;
        } else if (container.msRequestFullscreen) {
          await container.msRequestFullscreen();
          enteredNative = true;
        }
      } catch (err) {
        console.warn('Native requestFullscreen container failed:', err);
      }

      if (!enteredNative && video.webkitEnterFullscreen) {
        try {
          video.webkitEnterFullscreen();
          enteredNative = true;
        } catch (err) {
          console.warn('video.webkitEnterFullscreen failed:', err);
        }
      }

      if (!enteredNative) {
        this.enterCssFullscreen();
      }

      this.lockOrientation();
    }
  }

  private onFullscreenChange = () => {
    this.zone.run(() => {
      const isFs = !!this.getNativeFullscreenElement();
      this.isFullscreenNative.set(isFs);
      if (!isFs && this.isFullscreenCss()) {
        this.exitCssFullscreen();
      }
      if (!isFs) {
        this.unlockOrientation();
      }
    });
  };

  private enterCssFullscreen(): void {
    this.isFullscreenCss.set(true);
    try {
      document.body.style.overflow = 'hidden';
    } catch {}
  }

  private exitCssFullscreen(): void {
    this.isFullscreenCss.set(false);
    try {
      document.body.style.overflow = '';
    } catch {}
  }

  private lockOrientation(): void {
    try {
      if (screen.orientation && 'lock' in screen.orientation) {
        (screen.orientation as any).lock('landscape').catch(() => {});
      }
    } catch {}
  }

  private unlockOrientation(): void {
    try {
      if (screen.orientation && 'unlock' in screen.orientation) {
        screen.orientation.unlock();
      }
    } catch {}
  }

  onKeydown(event: KeyboardEvent): void {
    const video = this.videoRef()?.nativeElement;
    if (!video) return;
    switch (event.key) {
      case ' ':
      case 'Spacebar':
        this.togglePlay();
        event.preventDefault();
        break;
      case 'ArrowLeft':
        if (this.isLive()) break;
        this.seekBackward();
        event.preventDefault();
        break;
      case 'ArrowRight':
        if (this.isLive()) break;
        this.seekForward();
        event.preventDefault();
        break;
      case 'ArrowUp':
        this.changeVolume(Math.min(1, video.volume + 0.1));
        break;
      case 'ArrowDown':
        this.changeVolume(Math.max(0, video.volume - 0.1));
        break;
      case 'f':
      case 'F':
        this.toggleFullscreen();
        break;
      case 'm':
      case 'M':
        this.toggleMute();
        break;
    }
  }

  onMouseMove(): void {
    this.showControls.set(true);
    this.scheduleHideControls();
  }

  onTouchStart(): void {
    this.showControls.set(true);
    this.scheduleHideControls();
  }

  scheduleHideControls(): void {
    if (this.hideControlsTimeout) clearTimeout(this.hideControlsTimeout);
    this.hideControlsTimeout = setTimeout(() => {
      if (this.videoState() === 'playing') this.showControls.set(false);
    }, 3200);
  }

  retry(): void {
    this.loadVideo(this.src(), this.streamFormat());
  }

  private formatTime(value: number): string {
    if (!isFinite(value) || value < 0) return '0:00';
    const h = Math.floor(value / 3600);
    const m = Math.floor((value % 3600) / 60);
    const s = Math.floor(value % 60);
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
}
