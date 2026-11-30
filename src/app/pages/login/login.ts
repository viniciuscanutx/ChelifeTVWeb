import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, from, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';
import { ContentApiService } from '../../shared/data/content-api.service';
import { tmdbImage } from '../../shared/data/tmdb-image';
import { preloadImage } from '../../utils/preload-image';
import { PosterWall } from './poster-wall/poster-wall';

const POSTER_COUNT = 18;

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, PosterWall],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly contentApi = inject(ContentApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly isPasswordVisible = signal(false);
  readonly isCapsLockOn = signal(false);

  // Pôsteres do fundo já baixados; undefined enquanto carrega e falha deixa o fundo só preto
  readonly posters = toSignal(
    this.contentApi.getMovies(POSTER_COUNT).pipe(
      map((movies) =>
        movies
          .map((movie) => tmdbImage(movie.posterURL, 'w500'))
          .filter((url) => url.length > 0)
          .slice(0, POSTER_COUNT),
      ),
      catchError(() => of<string[]>([])),
      switchMap((urls) => from(Promise.all(urls.map(preloadImage))).pipe(map(() => urls))),
    ),
  );

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  get email() {
    return this.form.controls.email;
  }

  get password() {
    return this.form.controls.password;
  }

  togglePasswordVisibility(): void {
    this.isPasswordVisible.update((visible) => !visible);
  }

  onPasswordKey(event: KeyboardEvent): void {
    this.isCapsLockOn.set(event.getModifierState?.('CapsLock') ?? false);
  }

  onSubmit(): void {
    if (this.form.invalid || this.isLoading()) {
      this.form.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    const { email, password } = this.form.getRawValue();

    this.authService.login(email, password).subscribe({
      next: () => {
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || '/';
        this.router.navigateByUrl(returnUrl);
      },
      error: () => {
        this.isLoading.set(false);
        this.errorMessage.set('E-mail ou senha incorretos. Confira e tente de novo.');
      },
    });
  }
}
