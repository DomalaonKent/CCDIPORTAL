import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppLogo } from '../app-logo/app-logo.component';

@Component({
  selector: 'app-auth-layout',
  imports: [RouterLink, AppLogo],
  templateUrl: './auth-layout.component.html',
  styleUrls: ['./auth-layout.component.scss'],
})
export class AuthLayout {
  title = input.required<string>();
  description = input<string>();
  wide = input(false);
  year = new Date().getFullYear();
}
