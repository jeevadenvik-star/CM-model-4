import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

const PIN_LENGTH = 4;
const PASSWORDS: Record<string, string> = {
  settings: '1234',
  maintenance: '3456',
};

@Component({
  selector: 'app-pass',
  standalone: true,
  templateUrl: './pass.component.html',
  styleUrl: './pass.component.css',
})
export class PassComponent {
  private readonly router = inject(Router);
  private readonly target = inject(ActivatedRoute).snapshot.paramMap.get('target') ?? '';
  private shakeTimer?: ReturnType<typeof setTimeout>;

  readonly keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  readonly slots = Array.from({ length: PIN_LENGTH });

  readonly pin = signal('');
  readonly checking = signal(false);
  readonly shaking = signal(false);
  readonly message = signal('');
  readonly hasError = computed(() => !!this.message());

  readonly subtitle = this.target === 'maintenance' ? 'Maintenance' : 'Settings';

  constructor() {
    if (!(this.target in PASSWORDS)) {
      this.router.navigate(['/']); // unknown /pass/xyz goes home
    }
    inject(DestroyRef).onDestroy(() => clearTimeout(this.shakeTimer));
  }

  press(digit: string): void {
    if (this.checking() || this.pin().length >= PIN_LENGTH) {
      return;
    }
    this.message.set('');
    this.pin.update((p) => p + digit);

    if (this.pin().length === PIN_LENGTH) {
      this.verify();
    }
  }

  backspace(): void {
    if (this.checking()) {
      return;
    }
    this.message.set('');
    this.pin.update((p) => p.slice(0, -1));
  }

  cancel(): void {
    this.router.navigate(['/']);
  }

  private verify(): void {
    if (this.pin() === PASSWORDS[this.target]) {
      this.router.navigate(['/', this.target]);
      return;
    }

    this.checking.set(true);
    this.message.set('Wrong password. Try again.');
      this.shaking.set(true);
      this.shakeTimer = setTimeout(() => {
        this.shaking.set(false);
        this.checking.set(false);
        this.pin.set('');
      }, 450);
  }
}
