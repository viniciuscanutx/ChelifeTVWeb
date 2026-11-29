import { Directive, ElementRef, inject, OnDestroy, signal } from '@angular/core';

const DRAG_THRESHOLD_PX = 5;

// Arrasta o carrossel com o mouse; toque e trackpad seguem com a rolagem nativa
@Directive({
  selector: '[appDragScroll]',
  host: {
    '[style.cursor]': "dragging() ? 'grabbing' : 'grab'",
    '[style.user-select]': "dragging() ? 'none' : null",
    '[style.scroll-snap-type]': "dragging() ? 'none' : null",
    '[style.scroll-behavior]': "dragging() ? 'auto' : null",
    '(pointerdown)': 'onPointerDown($event)',
    '(dragstart)': '$event.preventDefault()',
  },
})
export class DragScrollDirective implements OnDestroy {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private startX = 0;
  private startScrollLeft = 0;
  private pointerId: number | null = null;
  private moved = false;
  readonly dragging = signal(false);

  onPointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startScrollLeft = this.el.scrollLeft;
    this.moved = false;
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    const deltaX = event.clientX - this.startX;
    if (!this.moved && Math.abs(deltaX) < DRAG_THRESHOLD_PX) return;

    this.moved = true;
    this.dragging.set(true);
    this.el.scrollLeft = this.startScrollLeft - deltaX;
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.removeWindowListeners();
    this.pointerId = null;
    this.dragging.set(false);
    // Soltar depois de arrastar não pode abrir o card embaixo do mouse
    if (!this.moved) return;
    this.el.addEventListener('click', this.suppressClick, { capture: true, once: true });
    setTimeout(() => this.el.removeEventListener('click', this.suppressClick, { capture: true }));
  };

  private readonly suppressClick = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
  };

  private removeWindowListeners(): void {
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }

  ngOnDestroy(): void {
    this.removeWindowListeners();
  }
}
