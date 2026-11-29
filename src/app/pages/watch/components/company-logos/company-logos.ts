import { Component, input } from '@angular/core';
import { CompanyResponse } from '../../../../shared/data/content-api.types';
import { DragScrollDirective } from '../../../../shared/directives/drag-scroll.directive';

// Logos de produtoras/emissoras em blocos claros; sem logo mostra o nome
@Component({
  selector: 'app-company-logos',
  imports: [DragScrollDirective],
  templateUrl: './company-logos.html',
  styleUrl: './company-logos.css',
})
export class CompanyLogos {
  readonly heading = input.required<string>();
  readonly headingId = input.required<string>();
  readonly companies = input.required<CompanyResponse[]>();
}
