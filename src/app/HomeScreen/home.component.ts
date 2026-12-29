import {ChangeDetectionStrategy,Component, DestroyRef, inject, signal,} from '@angular/core';
import { Router } from '@angular/router';
import { StoreService } from '../core/store.service';
import { HttpClient } from '@angular/common/http';
import { environment } from '../environment/environment';

const TEMP_EVERY_MS = 2000;
const TEMP_MAX_FAILS = 3;
const TEMP_KEYS = [
  'milk', 'milk_temp', 'hot_water', 'hotwater', 'hwater', 'water',
  'gemini', 'coffee', 'decoction', 'cafe', 'warmer', 'warmth',
];

interface Temps {
  milk: number | null;
  hot_water: number | null;
  gemini: number | null;
  warmer: number | null;
}

@Component({
  selector: 'app-home',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class Home {
  protected readonly store = inject(StoreService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly currentTime = signal(new Date());
  private readonly http = inject(HttpClient);
  protected readonly temps = signal<Temps>({ milk: null, hot_water: null, gemini: null, warmer: null });
  private tempBusy = false;
  private tempFails = 0;

  constructor() {
    const clock = setInterval(() => {
      this.currentTime.set(new Date());
    }, 1000);

    this.loadTemps();
    const temps = setInterval(() => this.loadTemps(), TEMP_EVERY_MS);

    this.destroyRef.onDestroy(() => {
      clearInterval(clock);
      clearInterval(temps);
    });
  }

  protected get dateText(): string {
    return this.currentTime().toLocaleDateString(
      'en-IN',
      {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }
    );
  }

  private loadTemps(): void {
    if (this.tempBusy) {
      return;
    }
    this.tempBusy = true;

    this.http.get<unknown>(`${environment.api}/temperature`).subscribe({
      next: (res) => {
        this.tempBusy = false;
        this.tempFails = 0;
        this.temps.set(this.parseTemps(res));
      },
      error: () => {
        this.tempBusy = false;
        if (++this.tempFails >= TEMP_MAX_FAILS) {
          this.temps.set({ milk: null, hot_water: null, gemini: null, warmer: null });
        }
      },
    });
  }

  private parseTemps(res: unknown): Temps {
    const root = this.tempObject(res);
    const pick = (...keys: string[]): number | null => {
      for (const key of keys) {
        const raw = root[key];
        if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
          continue;
        }
        const n = typeof raw === 'number' ? raw : parseFloat(String(raw));
        if (Number.isFinite(n)) {
          return n;
        }
      }
      return null;
    };

    return {
      milk: pick('milk', 'milk_temp'),
      hot_water: pick('hot_water', 'hotwater', 'hwater', 'water'),
      gemini: pick('gemini', 'coffee', 'decoction', 'cafe'),
      warmer: pick('warmer', 'warmth'),
    };
  }

  private tempObject(res: unknown): Record<string, unknown> {
    let obj: unknown = res;

    for (let i = 0; i < 3; i++) {
      if (Array.isArray(obj)) {
        const out: Record<string, unknown> = {};
        for (const item of obj) {
          const o = (item ?? {}) as Record<string, unknown>;
          const name = o['name'] ?? o['key'] ?? o['sensor'];
          if (name !== undefined) {
            out[String(name).toLowerCase()] = o['value'] ?? o['temp'] ?? o['temperature'];
          }
        }
        return out;
      }
      if (!obj || typeof obj !== 'object') {
        return {};
      }
      const o = obj as Record<string, unknown>;
      if (TEMP_KEYS.some((k) => k in o)) {
        return o;
      }
      const inner = o['temps'] ?? o['temperature'] ?? o['temperatures'] ?? o['res'] ?? o['data'];
      if (inner === undefined) {
        return o;
      }
      obj = inner;
    }
    return {};
  }

  protected get timeText(): string {
    return this.currentTime().toLocaleTimeString(
      'en-IN',
      {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }
    );
  }

  protected get wifiLevel():
    'low' | 'medium' | 'good' | 'unknown' {
    const level = String(
      this.store.status()?.wifi?.level ?? ''
    ).toLowerCase();

    if (
      ['low', 'weak', 'poor', 'bad']
        .some(value => level.includes(value))
    ) {
      return 'low';
    }

    if (
      ['medium', 'fair', 'moderate']
        .some(value => level.includes(value))
    ) {
      return 'medium';
    }

    if (
      ['good', 'high', 'excellent', 'strong']
        .some(value => level.includes(value))
    ) {
      return 'good';
    }

    return 'unknown';
  }

  protected temperature(
    value: number | null | undefined
  ): string {

    if (value === null || value === undefined) {
      return '--';
    }

    return `${value.toFixed(1)}°C`;
  }

  protected get decoctionStrength(): string {
    const strength =
      this.store.machine()?.coffee_strength;
    if (
      strength === null ||
      strength === undefined
    ) {
      return 'Not available';
    }
    return `${strength}%`;
  }

  protected openWifi(): void {
    void this.router.navigateByUrl('/wifi');
  }

  protected openSettings(): void {
    void this.router.navigateByUrl('/settings');
  }

  protected openMaintenance(): void {
    void this.router.navigateByUrl(
      '/maintenance?from=home'
    );
  }

  protected openStats(): void {
    void this.router.navigateByUrl('/stats');
  }
}