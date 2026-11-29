import { Location } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, map, of, switchMap, tap } from 'rxjs';
import { PersonCreditList } from '../../shared/components/person-credit-list/person-credit-list';
import { LoadingSpinner } from '../../shared/components/loading-spinner/loading-spinner';
import { ContentApiService } from '../../shared/data/content-api.service';
import { PersonResponse } from '../../shared/data/content-api.types';

const DEPARTMENT_LABELS: Record<string, string> = {
  Acting: 'Atuação',
  Directing: 'Direção',
  Writing: 'Roteiro',
  Production: 'Produção',
  Sound: 'Trilha sonora',
  Camera: 'Fotografia',
  Editing: 'Montagem',
  Art: 'Direção de arte',
  'Costume & Make-Up': 'Figurino e maquiagem',
  'Visual Effects': 'Efeitos visuais',
  Crew: 'Equipe técnica',
  Lighting: 'Iluminação',
};

const LONG_BIOGRAPHY_CHARS = 360;

// "1970-03-12" -> Date local, sem deslocar o dia pelo fuso
function parseDate(value?: string | null): Date | null {
  const [year, month, day] = (value ?? '').split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day) : null;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function ageBetween(from: Date, to: Date): number {
  const hadBirthday = to.getMonth() > from.getMonth() || (to.getMonth() === from.getMonth() && to.getDate() >= from.getDate());
  return to.getFullYear() - from.getFullYear() - (hadBirthday ? 0 : 1);
}

@Component({
  selector: 'app-person',
  imports: [RouterLink, PersonCreditList, LoadingSpinner],
  templateUrl: './person.html',
  styleUrl: './person.css',
})
export class PersonPage {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ContentApiService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  readonly person = signal<PersonResponse | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly biographyExpanded = signal(false);
  readonly photoFailed = signal(false);

  readonly departmentLabel = computed(() => {
    const department = this.person()?.knownForDepartment;
    return department ? (DEPARTMENT_LABELS[department] ?? department) : null;
  });

  private readonly birthDate = computed(() => parseDate(this.person()?.birthday));
  private readonly deathDate = computed(() => parseDate(this.person()?.deathday));

  // Idade só para quem está vivo; para falecidos vai no rótulo do falecimento
  readonly birthLabel = computed(() => {
    const birth = this.birthDate();
    if (!birth) return null;
    return this.deathDate() ? formatDate(birth) : `${formatDate(birth)} · ${ageBetween(birth, new Date())} anos`;
  });

  readonly deathLabel = computed(() => {
    const death = this.deathDate();
    if (!death) return null;
    const birth = this.birthDate();
    return birth ? `${formatDate(death)} · ${ageBetween(birth, death)} anos` : formatDate(death);
  });

  readonly isLongBiography = computed(() => (this.person()?.biography?.length ?? 0) > LONG_BIOGRAPHY_CHARS);

  constructor() {
    this.route.paramMap
      .pipe(
        map((params) => Number(params.get('id'))),
        tap(() => {
          this.loading.set(true);
          this.error.set(false);
          this.biographyExpanded.set(false);
          this.photoFailed.set(false);
        }),
        switchMap((id) =>
          Number.isInteger(id) && id > 0
            ? this.api.getPerson(id).pipe(catchError(() => of(null)))
            : of(null),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((person) => {
        // Lista ausente na resposta não pode quebrar o template
        this.person.set(person && { ...person, knownFor: person.knownFor ?? [], inCatalog: person.inCatalog ?? [] });
        this.error.set(person === null);
        this.loading.set(false);
      });
  }

  // Sem histórico (link aberto direto) volta para o início
  goBack(): void {
    if (window.history.length > 1) this.location.back();
    else this.router.navigateByUrl('/');
  }

  toggleBiography(): void {
    this.biographyExpanded.update((expanded) => !expanded);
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
