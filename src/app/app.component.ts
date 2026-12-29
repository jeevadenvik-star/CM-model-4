import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { environment } from '../app/environment/environment';

type WifiLevel = 'good' | 'medium' | 'low' | 'unknown';
const STRENGTH_EVERY_MS = 5000;
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly onWifiScreen = computed(() => this.url().split('?')[0].startsWith('/wifi'));
  readonly onPassScreen = computed(() => this.url().split('?')[0].startsWith('/pass'));
  readonly onSettingsScreen = computed(() => this.url().split('?')[0].startsWith('/settings'));
  readonly wifiName = signal('');
  private readonly http = inject(HttpClient);
  private strengthTimer?: ReturnType<typeof setInterval>;
  private timer?: ReturnType<typeof setInterval>;
  readonly now = signal(new Date());

  readonly timeText = computed(() =>
    this.now()
      .toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      })
  );

  readonly dateText = computed(() =>
    this.now().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
  );

  readonly wifiLevel = signal<WifiLevel>('unknown');
  readonly wifiBars = computed(() => {
    switch (this.wifiLevel()) {
      case 'good':
        return 3;
      case 'medium':
        return 2;
      case 'low':
        return 1;
      default:
        return 0;
    }
  });

  readonly wifiLabel = computed(() => {
    switch (this.wifiLevel()) {
      case 'good':
        return 'Wi-Fi: Excellent';
      case 'medium':
        return 'Wi-Fi: Average';
      case 'low':
        return 'Wi-Fi: Weak';
      default:
        return 'Wi-Fi: No signal';
    }
  });

  ngOnInit(): void {
    this.timer = setInterval(() => this.now.set(new Date()), 10000);
    this.loadWifi();
    this.loadCurrentWifi()
    this.strengthTimer = setInterval(() => this.loadWifi(), STRENGTH_EVERY_MS);
  }

  ngOnDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
    clearInterval(this.strengthTimer);
  }
  private loadWifi(): void {
    this.http.get<{ strenght?: unknown }>(`${environment.api}/system/wifi/strenght`).subscribe({
      next: (res) => this.wifiLevel.set(this.levelFrom(res?.strenght)),
      error: () => this.wifiLevel.set('unknown'),
    });
  }

  loadCurrentWifi(): void {
    this.http.get<{ cur?: unknown }>(`${environment.api}/system/curwifi`).subscribe({
      next: (res) => {
        const cur = res?.cur;
        const o = cur && typeof cur === 'object' ? (cur as Record<string, unknown>) : null;
        this.wifiName.set(o ? String(o['ssid'] ?? o['SSID'] ?? o['name'] ?? '').trim() : typeof cur === 'string' ? cur.trim() : '');
      },
      error: () => undefined, // keep the last value, the next call tries again
    });
  }
  private levelFrom(raw: unknown): WifiLevel {
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
      return 'unknown';
    }
    let n = typeof raw === 'number' ? raw : parseFloat(String(raw));
    if (Number.isFinite(n)) {
      if (n < 0) {
        n = Math.max(0, Math.min(100, 2 * (n + 100))); // dBm to percent
      }
      return n >= 60 ? 'good' : n >= 35 ? 'medium' : n > 0 ? 'low' : 'unknown';
    }
    // the backend sends words: "Good", "Medium", "Low", "Notconnected"
    const word = String(raw).toLowerCase();
    if (/not|none|disconnect/.test(word)) return 'unknown';
    if (/good|excellent|strong|high/.test(word)) return 'good';
    if (/medium|fair|moderate|average/.test(word)) return 'medium';
    if (/low|weak|poor|bad/.test(word)) return 'low';
    return 'unknown';
  }

  openWifi(): void {
    this.router.navigate(['/wifi']);
  }

  goBack(): void {
    this.router.navigate(['/']);
  }


  openSettings(): void {
    this.router.navigate(['/pass', 'settings']);
  }

  openMaintenance(): void {
    this.router.navigate(['/pass', 'maintenance']);
  }
}