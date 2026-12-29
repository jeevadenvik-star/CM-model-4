import { Component, OnDestroy, computed, input, output, signal } from '@angular/core';

type Layer = 'letters' | 'numbers' | 'symbols';
type Shift = 'off' | 'once' | 'lock';

const LETTERS = ['qwertyuiop'.split(''), 'asdfghjkl'.split(''), 'zxcvbnm'.split('')];
const NUMBERS = [
  '1234567890'.split(''),
  ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'],
  ['.', ',', '?', '!', "'"],
];
const SYMBOLS = [
  ['[', ']', '{', '}', '#', '%', '^', '*', '+', '='],
  ['_', '\\', '|', '~', '<', '>', '€', '£', '¥', '•'],
  ['.', ',', '?', '!', "'"],
];

@Component({
  selector: 'app-keyboard',
  standalone: true,
  templateUrl: './keyboard.component.html',
  styleUrl: './keyboard.component.css',
})
export class KeyboardComponent implements OnDestroy {
  readonly actionLabel = input('Connect');
  readonly actionDisabled = input(false);
  readonly disabled = input(false);

  readonly typed = output<string>();
  readonly erased = output<void>();
  readonly submitted = output<void>();

  readonly layer = signal<Layer>('letters');
  readonly shift = signal<Shift>('off');
  readonly pressed = signal<string | null>(null);

  readonly rows = computed(() => {
    switch (this.layer()) {
      case 'numbers': return NUMBERS;
      case 'symbols': return SYMBOLS;
      default: return LETTERS;
    }
  });

  private lastShiftTap = 0;
  private holdTimer?: ReturnType<typeof setTimeout>;
  private repeatTimer?: ReturnType<typeof setInterval>;

  label(k: string): string {
    return this.layer() === 'letters' && this.shift() !== 'off' ? k.toUpperCase() : k;
  }

  /* ---------- keys ---------- */

  press(k: string): void {
    this.pressed.set(k);
    if (this.disabled()) return;
    this.typed.emit(this.label(k));
    if (this.shift() === 'once') this.shift.set('off');
  }

  space(): void {
    this.pressed.set(' ');
    if (!this.disabled()) this.typed.emit(' ');
  }

  release(): void {
    this.pressed.set(null);
  }

  /* ---------- shift (tap = once, double tap = caps lock) ---------- */

  toggleShift(): void {
    const now = Date.now();
    if (this.shift() === 'lock') {
      this.shift.set('off');
    } else if (now - this.lastShiftTap < 320) {
      this.shift.set('lock');
    } else {
      this.shift.set(this.shift() === 'off' ? 'once' : 'off');
    }
    this.lastShiftTap = now;
  }

  /* ---------- layers ---------- */

  setLayer(l: Layer): void {
    this.layer.set(l);
  }

  /* ---------- backspace (hold to repeat) ---------- */

  startErase(): void {
    this.pressed.set('back');
    this.erase();
    this.stopTimers();
    this.holdTimer = setTimeout(() => {
      this.repeatTimer = setInterval(() => this.erase(), 70);
    }, 420);
  }

  stopErase(): void {
    this.pressed.set(null);
    this.stopTimers();
  }

  private erase(): void {
    if (!this.disabled()) this.erased.emit();
  }

  submit(): void {
    if (!this.disabled() && !this.actionDisabled()) this.submitted.emit();
  }

  private stopTimers(): void {
    clearTimeout(this.holdTimer);
    clearInterval(this.repeatTimer);
  }

  ngOnDestroy(): void {
    this.stopTimers();
  }
}