import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { PlayerUserControl, VideoPlayer } from '../video-player/video-player';
import { VideoSource } from '../../data/content-api.types';
import { PartySyncTarget } from '../../models/watch-party.model';

@Component({
  selector: 'app-video-player-modal',
  imports: [VideoPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-player-modal.html',
  styleUrl: './video-player-modal.css',
})
export class VideoPlayerModal implements OnDestroy {
  readonly open = input<boolean>(false);
  readonly src = input<string | null>(null);
  readonly loading = input<boolean>(false);
  readonly streamFormat = input<string>('mp4');
  readonly sources = input<VideoSource[]>([]);
  readonly poster = input<string | null>(null);
  readonly title = input<string>('');
  readonly startTime = input<number>(0);
  readonly hasNextEpisode = input<boolean>(false);
  readonly nextEpisodeLabel = input<string | null>(null);
  readonly isLive = input<boolean>(false);
  readonly subtitleUrl = input<string | null>(null);
  readonly subtitleEnabled = input<boolean>(true);
  readonly autoplay = input<boolean>(true);
  readonly controlsLocked = input<boolean>(false);
  readonly syncTarget = input<PartySyncTarget | null>(null);

  readonly closed = output<void>();
  readonly canPlay = output<void>();
  readonly userControl = output<PlayerUserControl>();
  readonly timeUpdate = output<{ currentTime: number; duration: number }>();
  readonly nextEpisode = output<void>();
  readonly ended = output<void>();

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly keydownHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.open()) this.close();
  };

  readonly isOpen = computed(() => this.open() && (!!this.src() || this.loading()));

  constructor() {
    afterNextRender(() => {
      this.host.nativeElement.ownerDocument.addEventListener(
        'keydown',
        this.keydownHandler,
      );
    });

    effect(() => {
      if (this.isOpen()) {
        document.body.classList.add('vpm-open');
        document.body.style.overflow = 'hidden';
      } else {
        document.body.classList.remove('vpm-open');
        document.body.style.overflow = '';
      }
    });
  }

  close(): void {
    document.body.classList.remove('vpm-open');
    document.body.style.overflow = '';
    this.closed.emit();
  }

  onOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close();
  }

  ngOnDestroy(): void {
    document.body.classList.remove('vpm-open');
    document.body.style.overflow = '';
    this.host?.nativeElement.ownerDocument.removeEventListener(
      'keydown',
      this.keydownHandler,
    );
  }
}
