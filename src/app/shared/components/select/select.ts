import { Component, ElementRef, computed, inject, input, model, signal, viewChild } from '@angular/core';
import { FilterOption } from '../../models/filter-option.model';

const POPUP_MAX_WIDTH = 300;
const VIEWPORT_MARGIN = 16;
let nextSelectId = 0;

// Select do site no padrão listbox (WAI-ARIA): botão + lista com setas, Home/End, Enter, Esc e busca por letra
@Component({
  selector: 'app-select',
  templateUrl: './select.html',
  styleUrl: './select.css',
  host: {
    '[class.select--compact]': "appearance() === 'compact'",
    '[class.select--badge]': "appearance() === 'badge'",
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
})
export class SelectComponent {
  readonly options = input.required<FilterOption[]>();
  readonly value = model.required<string>();
  readonly label = input.required<string>();
  readonly disabled = input(false);
  // pill = filtros grandes; compact = barras de filtro; badge = selo da linha de meta (DUB/LEG)
  readonly appearance = input<'pill' | 'compact' | 'badge'>('pill');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly listbox = viewChild<ElementRef<HTMLUListElement>>('listbox');

  readonly id = `app-select-${nextSelectId++}`;
  readonly open = signal(false);
  readonly activeIndex = signal(0);
  // Abre para a esquerda quando não cabe à direita da tela
  readonly alignEnd = signal(false);

  readonly selectedIndex = computed(() => Math.max(0, this.options().findIndex((option) => option.value === this.value())));
  readonly selectedLabel = computed(() => this.options()[this.selectedIndex()]?.label ?? '');

  optionId(index: number): string {
    return `${this.id}-option-${index}`;
  }

  toggle(): void {
    if (this.open()) this.close();
    else this.openList();
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      this.openList();
    }
  }

  onListKeydown(event: KeyboardEvent): void {
    const last = this.options().length - 1;
    const moves: Record<string, () => number> = {
      ArrowDown: () => Math.min(last, this.activeIndex() + 1),
      ArrowUp: () => Math.max(0, this.activeIndex() - 1),
      Home: () => 0,
      End: () => last,
    };

    if (moves[event.key]) {
      event.preventDefault();
      this.setActive(moves[event.key]());
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.choose(this.activeIndex());
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.key === 'Tab') {
      this.close(false);
      return;
    }
    if (event.key.length === 1) this.jumpToLetter(event.key);
  }

  choose(index: number): void {
    const option = this.options()[index];
    if (option) this.value.set(option.value);
    this.close();
  }

  onDocumentPointerDown(event: PointerEvent): void {
    if (this.open() && !this.host.contains(event.target as Node)) this.close(false);
  }

  private openList(): void {
    if (this.disabled()) return;
    const rect = this.trigger()?.nativeElement.getBoundingClientRect();
    this.alignEnd.set(!!rect && rect.left + POPUP_MAX_WIDTH > window.innerWidth - VIEWPORT_MARGIN);
    this.activeIndex.set(this.selectedIndex());
    this.open.set(true);
    // A lista só existe depois do render; o foco vai para ela para o teclado funcionar
    requestAnimationFrame(() => {
      this.listbox()?.nativeElement.focus();
      this.scrollActiveIntoView();
    });
  }

  private close(returnFocus = true): void {
    this.open.set(false);
    if (returnFocus) this.trigger()?.nativeElement.focus();
  }

  private setActive(index: number): void {
    this.activeIndex.set(index);
    this.scrollActiveIntoView();
  }

  private jumpToLetter(letter: string): void {
    const options = this.options();
    const start = this.activeIndex() + 1;
    const ordered = [...options.slice(start), ...options.slice(0, start)];
    const match = ordered.find((option) => option.label.toLowerCase().startsWith(letter.toLowerCase()));
    if (match) this.setActive(options.indexOf(match));
  }

  private scrollActiveIntoView(): void {
    document.getElementById(this.optionId(this.activeIndex()))?.scrollIntoView({ block: 'nearest' });
  }
}
