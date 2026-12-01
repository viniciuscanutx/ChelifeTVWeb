import { Component, ElementRef, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';

export interface OptionsMenuOption {
  id: string;
  label: string;
  icon?: string;
}

let nextMenuId = 0;

@Component({
  selector: 'app-options-menu',
  templateUrl: './options-menu.html',
  styleUrl: './options-menu.css',
  host: {
    '(pointerdown)': '$event.stopPropagation()',
    '(keydown)': 'onKeydown($event)',
    '(focusout)': 'onFocusOut($event)',
    '(document:click)': 'onDocumentClick($event)',
  },
})
export class OptionsMenu {
  readonly label = input.required<string>();
  readonly options = input.required<OptionsMenuOption[]>();
  readonly disabled = input(false);
  readonly selected = output<string>();

  readonly open = signal(false);
  protected readonly menuId = `options-menu-${nextMenuId++}`;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly items = viewChildren<ElementRef<HTMLButtonElement>>('item');

  toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    this.open.set(true);
    // Foco no primeiro item assim que o menu é renderizado
    setTimeout(() => this.items()[0]?.nativeElement.focus());
  }

  choose(optionId: string): void {
    this.selected.emit(optionId);
    this.close(true);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.open()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = this.items().map((item) => item.nativeElement);
    if (buttons.length === 0) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = current < 0 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
    buttons[next].focus();
  }

  protected onFocusOut(event: FocusEvent): void {
    const nextTarget = event.relatedTarget as Node | null;
    if (this.open() && nextTarget && !this.host.contains(nextTarget)) this.close();
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.host.contains(event.target as Node)) this.close();
  }

  private close(restoreFocus = false): void {
    this.open.set(false);
    if (restoreFocus) this.trigger()?.nativeElement.focus();
  }
}
