import { Component, input } from '@angular/core';

// Spinner de carregamento; fullPage ocupa a altura da tela
@Component({
  selector: 'app-loading-spinner',
  host: { '[class.is-full-page]': 'fullPage()' },
  template: `
    <div class="loading-spinner" role="status">
      <span class="loading-spinner__ring" aria-hidden="true"></span>
      <span class="loading-spinner__label">{{ label() }}</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .loading-spinner {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      min-height: 220px;
      color: rgba(255, 255, 255, 0.75);
      font-size: 15px;
      font-weight: 600;
    }
    :host(.is-full-page) .loading-spinner {
      min-height: 100vh;
    }
    .loading-spinner__ring {
      width: 44px;
      height: 44px;
      border: 3.5px solid color-mix(in srgb, var(--color-accent) 22%, transparent);
      border-top-color: var(--color-accent);
      border-radius: 50%;
      box-shadow: 0 0 16px var(--color-accent-shadow);
      animation: loading-spinner-turn 0.8s linear infinite;
    }
    @keyframes loading-spinner-turn {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .loading-spinner__ring {
        animation-duration: 2.4s;
      }
    }
  `,
})
export class LoadingSpinner {
  readonly label = input('Carregando...');
  readonly fullPage = input(false);
}
