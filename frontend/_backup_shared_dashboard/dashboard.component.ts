import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/auth.service';

/** Placeholder dashboard na ginagamit ng admin / accounting / student routes. */
@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class Dashboard {
  auth = inject(AuthService);
  title: string = inject(ActivatedRoute).snapshot.data['title'] ?? '';
}
