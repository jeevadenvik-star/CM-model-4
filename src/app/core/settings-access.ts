import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

/** How long the settings stay open after a correct password. */
const PASS_MINUTES = 5;

@Injectable({ providedIn: 'root' })
export class SettingsAccess {
  private until = 0;

  isPassed(): boolean {
    return Date.now() < this.until;
  }

  pass(): void {
    this.until = Date.now() + PASS_MINUTES * 60_000;
  }

  lock(): void {
    this.until = 0;
  }
}

/** Sends the user to the password screen unless the password was already entered. */
export const settingsGuard: CanActivateFn = (_route, state) => {
  const access = inject(SettingsAccess);
  const router = inject(Router);

  return access.isPassed()
    ? true
    : router.createUrlTree(['/pass'], { queryParams: { next: state.url } });
};