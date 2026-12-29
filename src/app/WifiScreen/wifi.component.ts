import { Component, DestroyRef, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { timeout } from 'rxjs';
import { environment } from '../environment/environment';
import { AppComponent } from '../app.component';
import { KeyboardComponent } from '../keyboard/keyboard.component'; 

/*
  Flask routes used by this screen:
    GET  /system/wifinames        -> { res: [...networks] }
    GET  /system/curwifi          -> { cur: "current ssid" }   (loaded by app.component)
    POST /system/connectwifi      -> { res: true | false }   body: { ssid, pwd }
    GET  /system/wifi/strenght    -> { strenght: <signal of the current network> }
*/
const SYSTEM = `${environment.api}/system`;
const CONNECT_TIMEOUT_MS = 60_000;
const STRENGTH_EVERY_MS = 5_000;

interface WifiNetwork {
  ssid: string;
  bars: number;
  secured: boolean | null;
  current: boolean;
}

interface WifiCurrent {
  ssid: string;
  connected: boolean;
  bars: number;
}

type Phase = 'idle' | 'connecting' | 'success' | 'error';

@Component({
  selector: 'app-wifi',
  standalone: true,
  imports: [KeyboardComponent],
  templateUrl: './wifi.component.html',
  styleUrl: './wifi.component.css',
})

export class WifiComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly pwInput = viewChild<ElementRef<HTMLInputElement>>('pwInput');
  private readonly app = inject(AppComponent);
  private strengthTimer?: ReturnType<typeof setInterval>;
  private closeTimer?: ReturnType<typeof setTimeout>;

  private readonly bars = signal(0);
  /** Connected network: the name comes from app.component, the bars from the strength call. */
  readonly current = computed<WifiCurrent>(() => {
    const ssid = this.app.wifiName();
    return { ssid, connected: !!ssid, bars: ssid ? this.bars() : 0 };
  });
  private readonly rawNetworks = signal<WifiNetwork[]>([]);
  readonly scanning = signal(false);
  readonly scanError = signal('');

  readonly selected = signal<WifiNetwork | null>(null);
  readonly password = signal('');
  readonly showPassword = signal(false);
  readonly phase = signal<Phase>('idle');
  readonly message = signal('');

  readonly networks = computed(() => {
    const cur = this.current();
    return this.rawNetworks()
      .map((n) => ({ ...n, current: !!cur && cur.connected && cur.ssid === n.ssid }))
      .sort((a, b) => Number(b.current) - Number(a.current) || b.bars - a.bars || a.ssid.localeCompare(b.ssid));
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearInterval(this.strengthTimer);
      clearTimeout(this.closeTimer);
    });
  }

  ngOnInit(): void {
    this.refresh();
    this.loadStrength();
    this.strengthTimer = setInterval(() => this.loadStrength(), STRENGTH_EVERY_MS);
  }

  /* ---------- Loading ---------- */

  refresh(): void {
    this.scanning.set(true);
    this.scanError.set('');
    this.app.loadCurrentWifi();

    this.http.get<unknown>(`${SYSTEM}/wifinames`).subscribe({
      next: (res) => {
        const body = (res ?? {}) as { res?: unknown };
        this.rawNetworks.set(this.parseNetworks(body.res));
        this.scanning.set(false);
        this.loadStrength();
      },
      error: (e) => {
        this.scanError.set(this.errorText(e));
        this.scanning.set(false);
      },
    });
  }
  onKey(ch: string): void {
    if (this.phase() === 'connecting') return;
    if (this.phase() === 'error') this.phase.set('idle');
    this.password.set(this.password() + ch);
  }

  onBackspace(): void {
    if (this.phase() === 'connecting') return;
    this.password.set(this.password().slice(0, -1));
  }
  /** Reads the live signal strength of the connected network and updates its icon. */
  private loadStrength(): void {
    this.http.get<unknown>(`${SYSTEM}/wifi/strenght`).subscribe({
      next: (res) => {
        const bars = this.toBars((res as { strenght?: unknown } | null)?.strenght);
        if (bars !== null) {
          this.bars.set(bars);
        }
      },
      error: () => undefined, // keep the last icon; the next poll tries again
    });
  }

  /* ---------- Joining a network ---------- */

  openNetwork(net: WifiNetwork): void {
    if (net.current) {
      return;
    }
    this.selected.set(net);
    this.password.set('');
    this.showPassword.set(false);
    this.phase.set('idle');
    this.message.set('');
    setTimeout(() => this.pwInput()?.nativeElement.focus(), 80);
  }

  closeSheet(): void {
    if (this.phase() === 'connecting') {
      return;
    }
    clearTimeout(this.closeTimer);
    this.selected.set(null);
  }

  onPasswordInput(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
  }

  connect(): void {
    const net = this.selected();
    if (!net || this.phase() === 'connecting') {
      return;
    }
    if (net.secured === true && !this.password()) {
      return;
    }

    this.phase.set('connecting');
    this.message.set('');

    // empty pwd = the backend connects to an open network
    const body = { ssid: net.ssid, pwd: net.secured === false ? '' : this.password() };

    // the backend answers only when the attempt is finished: { res: true | false }
    this.http
      .post<{ res?: boolean }>(`${SYSTEM}/connectwifi`, body)
      .pipe(timeout(CONNECT_TIMEOUT_MS))
      .subscribe({
        next: (r) => this.finish(r?.res === true),
        error: (e) => {
          this.phase.set('error');
          this.message.set(
            (e as Error)?.name === 'TimeoutError' ? 'Connecting took too long. Please try again.' : this.errorText(e),
          );
        },
      });
  }

  private finish(ok: boolean): void {
    const net = this.selected();

    if (ok && net) {
      this.phase.set('success');
      this.message.set(`Connected to ${net.ssid}`);
      this.app.wifiName.set(net.ssid);
      this.bars.set(net.bars);
      this.closeTimer = setTimeout(() => {
        this.selected.set(null);
        this.refresh();
      }, 1200);
    } else {
      this.phase.set('error');
      this.message.set(
        net?.secured === false
          ? 'Could not connect to this network.'
          : 'Could not connect. Check the password and try again.',
      );
    }
  }

  private toBars(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
      return null;
    }
    let n = typeof raw === 'number' ? raw : parseFloat(String(raw));
    if (Number.isFinite(n)) {
      if (n < 0) {
        n = Math.max(0, Math.min(100, 2 * (n + 100)));
      }
      return n >= 60 ? 3 : n >= 35 ? 2 : n > 0 ? 1 : 0;
    }
    const word = String(raw).toLowerCase();
    if (/not|none|disconnect/.test(word)) return 0;
    if (/good|excellent|strong|high/.test(word)) return 3;
    if (/medium|fair|moderate|average/.test(word)) return 2;
    if (/low|weak|poor|bad/.test(word)) return 1;
    return null;
  }

  /** Accepts a list of names, a list of objects, or an object like { ssid: signal }. */
  private parseNetworks(raw: unknown): WifiNetwork[] {
    const items: unknown[] = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object'
        ? Object.entries(raw as Record<string, unknown>).map(([ssid, signal]) => ({ ssid, signal }))
        : [];

    const best = new Map<string, WifiNetwork>();

    for (const item of items) {
      const o: Record<string, unknown> =
        typeof item === 'string' ? { ssid: item } : ((item as Record<string, unknown>) ?? {});

      const ssid = String(o['ssid'] ?? o['SSID'] ?? o['name'] ?? o['essid'] ?? '').trim();
      if (!ssid || ssid === '--') {
        continue;
      }

      // no signal given (names only): show a full icon instead of an empty one
      const bars = this.toBars(o['signal'] ?? o['strength'] ?? o['strenght'] ?? o['rssi'] ?? o['quality']) ?? 3;

      // secured: true / false when the backend says so, otherwise null (unknown)
      const flag = o['secured'] ?? o['secure'];
      const security = o['security'] ?? o['auth'] ?? o['encryption'] ?? o['flags'];
      const secured =
        typeof flag === 'boolean'
          ? flag
          : security !== undefined && security !== null
            ? !/^(open|none|--|)$/i.test(String(security).trim())
            : null;

      const prev = best.get(ssid);
      if (!prev || bars > prev.bars) {
        best.set(ssid, { ssid, bars, secured, current: false });
      }
    }
    return [...best.values()];
  }

  private errorText(e: unknown): string {
    const err = e as HttpErrorResponse;
    if (err.status === 0) {
      return 'Cannot reach the machine controller.';
    }
    if (err.status === 404) {
      return 'Wi-Fi service was not found on the controller.';
    }
    const body = err.error as { error?: { message?: string }; message?: string } | null;
    return body?.error?.message ?? body?.message ?? 'Something went wrong. Please try again.';
  }
}