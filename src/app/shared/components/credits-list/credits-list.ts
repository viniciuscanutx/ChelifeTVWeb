import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { ContentApiService } from '../../data/content-api.service';
import { CreditsResponse } from '../../data/content-api.types';
import { DragScrollDirective } from '../../directives/drag-scroll.directive';

const EMPTY_CREDITS: CreditsResponse = { cast: [], crew: [] };
const DIRECTOR_JOB = 'Director';

interface CreditPerson {
  key: string;
  personId?: number | null;
  name: string;
  photo?: string | null;
  role?: string | null;
}

// Diretor primeiro, depois o elenco, como no layout de referência
function toCreditPeople({ cast, crew }: CreditsResponse): CreditPerson[] {
  const directors = crew
    .filter((member) => member.jobs.includes(DIRECTOR_JOB))
    .map((member) => ({ key: `crew-${member.personId ?? member.name}`, personId: member.personId, name: member.name, photo: member.profileURL, role: 'Diretor' }));
  const actors = cast.map((member, index) => ({
    key: `cast-${member.personId ?? member.name}-${index}`,
    personId: member.personId,
    name: member.name,
    photo: member.profileURL,
    role: member.character,
  }));
  return [...directors, ...actors];
}
const SKELETON_ITEMS = [1, 2, 3, 4, 5, 6, 7, 8];

@Component({
  selector: 'app-credits-list',
  imports: [NgTemplateOutlet, RouterLink, DragScrollDirective],
  templateUrl: './credits-list.html',
  styleUrl: './credits-list.css',
})
export class CreditsList {
  readonly contentId = input.required<string>();
  readonly contentType = input.required<'movie' | 'series'>();
  private readonly api = inject(ContentApiService);

  readonly credits = signal<CreditsResponse>(EMPTY_CREDITS);
  readonly loading = signal(true);
  readonly skeletonItems = SKELETON_ITEMS;
  readonly people = computed(() => toCreditPeople(this.credits()));

  constructor() {
    effect((onCleanup) => {
      const id = this.contentId();
      const type = this.contentType();
      this.loading.set(true);
      this.credits.set(EMPTY_CREDITS);
      // Falha nos créditos cai no estado vazio
      const subscription = this.api
        .getCredits(type, id)
        .pipe(catchError(() => of(EMPTY_CREDITS)))
        .subscribe((data) => {
          this.credits.set({ cast: data?.cast ?? [], crew: data?.crew ?? [] });
          this.loading.set(false);
        });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
  }
}
