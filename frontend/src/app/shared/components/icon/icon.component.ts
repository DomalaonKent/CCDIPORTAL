import { Component, input } from '@angular/core';

export type IconName =
  | 'shield' | 'briefcase' | 'graduation-cap' | 'arrow-left' | 'eye' | 'eye-off' | 'loader'
  | 'chevron-left' | 'chevron-right' | 'chevron-right-sm' | 'upload'
  | 'circle-check' | 'clock' | 'copy' | 'mail' | 'circle-x' | 'triangle-alert'
  | 'layout-dashboard' | 'receipt' | 'bar-chart' | 'sliders' | 'layers' | 'book-open' | 'clipboard-check' | 'bell'
  | 'plus' | 'pencil' | 'trash' | 'search' | 'refresh' | 'panel-left' | 'chevrons-up-down' | 'log-out' | 'calendar'
  | 'users' | 'x' | 'credit-card' | 'key' | 'send' | 'camera' | 'image';

/** Lucide icons (kapareho ng ginamit sa lumang system), naka-inline para walang dagdag na package. */
@Component({
  selector: 'app-icon',
  templateUrl: './icon.component.html',
  styleUrls: ['./icon.component.scss'],
})
export class Icon {
  name = input.required<IconName>();
  size = input(16);
}