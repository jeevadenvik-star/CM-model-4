import {
  Component,
  OnDestroy,
  OnInit,
  WritableSignal,
  computed,
  inject,
  signal,
} from '@angular/core';

import { HttpClient } from '@angular/common/http';
import { environment } from '../environment/environment';

type Section = 'count' | 'beverage' | 'factory' | 'ads' | 'payment' | 'info';
type Beverage = 'coffee' | 'black-coffee' | 'milk' | 'hot-water';
type PayMode = 'cash' | 'upi';

interface Field {
  label: string;
  value: number;
  unit: string;
  prefix: string;
  decimals: number;
  step: number;
  min: number;
  max: number;
}

const f = (
  label: string,
  value: number,
  unit: string,
  step: number,
  min: number,
  max: number,
  prefix = '',
  decimals = 0,
): Field => ({
  label,
  value,
  unit,
  prefix,
  decimals,
  step,
  min,
  max,
});

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') {
    return null;
  }

  const n = typeof v === 'number' ? v : parseFloat(String(v));

  return Number.isFinite(n) ? n : null;
};

const text = (v: unknown): string =>
  v === null || v === undefined || v === '' ? '--' : String(v);

/** 1 -> "1.0", 1.2 -> "1.2" (the backend sends versions as numbers). */
const version = (v: unknown): string =>
  typeof v === 'number' && Number.isInteger(v) ? v.toFixed(1) : text(v);

const lowerKeys = (
  o: Record<string, unknown>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]),
  );

/** Backend names (left) -> keys used on this screen (right). */
const TIME_FROM_API: Record<string, string> = {
  cafe_ontime: 'cafe_ontime',
  coff_milk_ontime: 'coffee_milk_ontime',
  bcoff_cafe_ontime: 'bcoffee_cafe_ontime',
  bcoff_water_ontime: 'bcoffee_water_ontime',
  milk_ontime: 'milk_ontime',
  hwater_ontime: 'hwater_ontime',
};

const TEMP_FROM_API: Record<string, string> = {
  milk_min: 'milk_min',
  milk_max: 'milk_max',
  hwater_min: 'hwater_min',
  hwater_max: 'hwater_max',
  gem_min: 'gemini_min',
  gem_max: 'gemini_max',
  cafe_min: 'cafe_min',
  cafe_max: 'cafe_max',
};

const SECTION_LABELS: Record<Section, string> = {
  count: 'Beverage count',
  beverage: 'Beverage settings',
  factory: 'Factory settings',
  ads: 'Advertisement settings',
  payment: 'Payment settings',
  info: 'Info',
};

const TABS: Partial<Record<Section, { id: string; label: string }[]>> = {
  beverage: [
    { id: 'coffee', label: 'Coffee' },
    { id: 'black-coffee', label: 'Black Coffee' },
    { id: 'milk', label: 'Milk' },
    { id: 'hot-water', label: 'Hot Water' },
  ],

  factory: [
    { id: 'time', label: 'Set time' },
    { id: 'temperature', label: 'Set temperature' },
  ],

  payment: [
    { id: 'mode', label: 'Dispense mode' },
    { id: 'price', label: 'Price update' },
  ],
};

const DEFAULTS: Record<string, Field> = {
  'coffee.powder': f('Coffee powder', 12, 'g', 1, 5, 25),
  'coffee.water': f('Water quantity', 60, 'ml', 5, 20, 200),
  'coffee.temp': f('Temperature', 88, '°C', 1, 60, 98),
  'coffee.strength': f('Strength', 3, '', 1, 1, 5),

  'black-coffee.powder': f('Coffee powder', 10, 'g', 1, 5, 25),
  'black-coffee.water': f('Water quantity', 120, 'ml', 5, 20, 300),
  'black-coffee.temp': f('Temperature', 90, '°C', 1, 60, 98),

  'milk.quantity': f('Milk quantity', 100, 'ml', 5, 20, 300),
  'milk.foam': f('Foam level', 2, '', 1, 0, 5),
  'milk.temp': f('Temperature', 65, '°C', 1, 40, 80),

  'hot-water.water': f('Water quantity', 150, 'ml', 10, 20, 400),
  'hot-water.temp': f('Temperature', 92, '°C', 1, 60, 99),

  cafe_ontime: f('Cafe on time', 5, 's', 0.1, 0, 60, '', 1),

  coffee_milk_ontime: f(
    'Coffee milk on time',
    4,
    's',
    0.1,
    0,
    60,
    '',
    1,
  ),

  bcoffee_cafe_ontime: f(
    'Black coffee cafe on time',
    5,
    's',
    0.1,
    0,
    60,
    '',
    1,
  ),

  bcoffee_water_ontime: f(
    'Black coffee water on time',
    8,
    's',
    0.1,
    0,
    60,
    '',
    1,
  ),

  milk_ontime: f('Milk on time', 6, 's', 0.1, 0, 60, '', 1),
  hwater_ontime: f('Hot water on time', 7, 's', 0.1, 0, 60, '', 1),

  milk_min: f('Min', 55, '°C', 1, 0, 99),
  milk_max: f('Max', 70, '°C', 1, 0, 99),

  hwater_min: f('Min', 85, '°C', 1, 0, 99),
  hwater_max: f('Max', 95, '°C', 1, 0, 99),

  gemini_min: f('Min', 80, '°C', 1, 0, 99),
  gemini_max: f('Max', 92, '°C', 1, 0, 99),

  cafe_min: f('Min', 80, '°C', 1, 0, 99),
  cafe_max: f('Max', 92, '°C', 1, 0, 99),

  'price.coffee': f('Coffee', 20, '', 5, 0, 500, '₹'),
  'price.black-coffee': f('Black Coffee', 15, '', 5, 0, 500, '₹'),
  'price.milk': f('Milk', 15, '', 5, 0, 500, '₹'),
  'price.hot-water': f('Hot Water', 10, '', 5, 0, 500, '₹'),
};

const BEVERAGE_KEYS: Record<string, string[]> = {
  coffee: [
    'coffee.powder',
    'coffee.water',
    'coffee.temp',
    'coffee.strength',
  ],

  'black-coffee': [
    'black-coffee.powder',
    'black-coffee.water',
    'black-coffee.temp',
  ],

  milk: [
    'milk.quantity',
    'milk.foam',
    'milk.temp',
  ],

  'hot-water': [
    'hot-water.water',
    'hot-water.temp',
  ],
};

const TIME_KEYS = [
  'cafe_ontime',
  'coffee_milk_ontime',
  'bcoffee_cafe_ontime',
  'bcoffee_water_ontime',
  'milk_ontime',
  'hwater_ontime',
];

const PRICE_KEYS = [
  'price.coffee',
  'price.black-coffee',
  'price.milk',
  'price.hot-water',
];

/* =========================================================
   NEW: TEMPERATURE KEYS FOR SAVE AND RESET
========================================================= */

const TEMP_KEYS = [
  'milk_min',
  'milk_max',
  'hwater_min',
  'hwater_max',
  'gemini_min',
  'gemini_max',
  'cafe_min',
  'cafe_max',
];

@Component({
  selector: 'app-settings',
  standalone: true,
  templateUrl: './setting.component.html',
  styleUrl: './setting.component.css',
})

export class SettingsComponent implements OnInit, OnDestroy {

  private readonly http = inject(HttpClient);

  private adTimer?: ReturnType<typeof setTimeout>;

  readonly beverages: { id: Beverage; label: string }[] = [
    { id: 'coffee', label: 'Coffee' },
    { id: 'black-coffee', label: 'Black Coffee' },
    { id: 'milk', label: 'Milk' },
    { id: 'hot-water', label: 'Hot Water' },
  ];

  readonly tempGroups = [
    { id: 'milk', label: 'Milk' },
    { id: 'hwater', label: 'Hot water' },
    { id: 'gemini', label: 'Gemini' },
    { id: 'cafe', label: 'Cafe' },
  ];

  readonly section = signal<Section>('beverage');

  readonly tab = signal<string>('coffee');

  readonly tabs = computed(
    () => TABS[this.section()] ?? null,
  );

  readonly title = computed(() => {

    const t = this.tabs()?.find(
      (x) => x.id === this.tab(),
    );

    switch (this.section()) {

      case 'beverage':
        return `${t?.label ?? ''} settings`;

      case 'factory':
      case 'payment':
        return t?.label ?? SECTION_LABELS[this.section()];

      default:
        return SECTION_LABELS[this.section()];
    }
  });

  selectSection(s: Section): void {

    this.section.set(s);

    this.tab.set(TABS[s]?.[0].id ?? '');


    if (s === 'count') {
      this.loadCounts();
    }
  }

  private readonly fields = signal<Record<string, Field>>(
    structuredClone(DEFAULTS),
  );

  /* =========================================================
     NEW: SAVED FIELD VALUES
  ========================================================= */

  private readonly savedFields = signal<Record<string, number>>(
    Object.fromEntries(
      Object.entries(DEFAULTS).map(
        ([key, field]) => [key, field.value],
      ),
    ),
  );

  readonly stepKeys = computed<string[] | null>(() => {

    const s = this.section();

    const t = this.tab();

    if (s === 'beverage') {
      return BEVERAGE_KEYS[t] ?? [];
    }

    if (s === 'factory' && t === 'time') {
      return TIME_KEYS;
    }

    if (s === 'payment' && t === 'price') {
      return PRICE_KEYS;
    }

    return null;
  });

  get(key: string): Field {
    return this.fields()[key];
  }

  show(key: string): string {

    const field = this.get(key);

    return field.value.toFixed(field.decimals);
  }

  bump(key: string, direction: -1 | 1): void {

    this.fields.update((all) => {

      const field = all[key];

      const next =
        Math.round(
          (field.value + direction * field.step) * 100,
        ) / 100;

      const value = Math.min(
        field.max,
        Math.max(field.min, next),
      );

      return {
        ...all,
        [key]: {
          ...field,
          value,
        },
      };
    });

    // NEW: Clear message when a value is edited.
    this.actionMessage.set('');
  }

  /* =========================================================
     BEVERAGE COUNT - EXISTING
  ========================================================= */

  readonly counts = signal<Record<Beverage, number>>({
    coffee: 128,
    'black-coffee': 64,
    milk: 41,
    'hot-water': 87,
  });

  readonly confirmReset = signal(false);

  resetCounts(): void {

    this.counts.set({
      coffee: 0,
      'black-coffee': 0,
      milk: 0,
      'hot-water': 0,
    });

    this.confirmReset.set(false);
  }

  /* =========================================================
     ADVERTISEMENT SETTINGS - EXISTING
  ========================================================= */

  readonly adName = signal('Brew & Bean Café');

  readonly adPhone = signal('+91 98765 43210');

  readonly adAddress = signal('12, Anna Salai, Chennai 600002');

  readonly adUpdated = signal(false);

  /* NEW: Saved advertisement values */

  private readonly savedAd = signal({
    name: this.adName(),
    phone: this.adPhone(),
    address: this.adAddress(),
  });

  setText(
    target: WritableSignal<string>,
    event: Event,
  ): void {

    target.set(
      (event.target as HTMLInputElement).value,
    );

    this.adUpdated.set(false);

    // NEW
    this.actionMessage.set('');
  }

  updateAd(): void {

    this.adUpdated.set(true);

    clearTimeout(this.adTimer);

    this.adTimer = setTimeout(
      () => this.adUpdated.set(false),
      2500,
    );
  }

  /* =========================================================
     PAYMENT SETTINGS - EXISTING
  ========================================================= */

  readonly payMode = signal<PayMode>('cash');

  // NEW: Saved payment mode.
  private readonly savedPayMode = signal<PayMode>('cash');

  /* =========================================================
     SYSTEM INFORMATION - EXISTING
  ========================================================= */

  readonly info = signal([
    { label: 'Device ID', value: '--' },
    { label: 'Device IP address', value: '--' },
    { label: 'UI version', value: '--' },
    { label: 'Firmware version', value: '--' },
    { label: 'Backend version', value: '--' },
  ]);

  /* =========================================================
     NEW: SAVE AND RESET BUTTON FUNCTIONALITY
  ========================================================= */

  readonly actionMessage = signal('');

  /**
   * Determines whether Save and Reset buttons
   * should appear on the currently selected screen.
   */

  readonly showActions = computed(() => {

    const s = this.section();

    return (
      s === 'beverage' ||
      s === 'factory' ||
      s === 'ads' ||
      s === 'payment'
    );
  });

  /**
   * Returns only the field keys belonging
   * to the currently selected section and tab.
   */

  readonly currentFieldKeys = computed<string[]>(() => {

    const s = this.section();

    const t = this.tab();

    if (s === 'beverage') {
      return BEVERAGE_KEYS[t] ?? [];
    }

    if (s === 'factory' && t === 'time') {
      return TIME_KEYS;
    }

    if (s === 'factory' && t === 'temperature') {
      return TEMP_KEYS;
    }

    if (s === 'payment' && t === 'price') {
      return PRICE_KEYS;
    }

    return [];
  });

  /**
   * Checks whether the operator has changed
   * any value in the current screen.
   */

  readonly hasChanges = computed(() => {

    const s = this.section();

    const t = this.tab();

    if (s === 'ads') {

      const saved = this.savedAd();

      return (
        this.adName() !== saved.name ||
        this.adPhone() !== saved.phone ||
        this.adAddress() !== saved.address
      );
    }

    if (s === 'payment' && t === 'mode') {
      return this.payMode() !== this.savedPayMode();
    }

    const current = this.fields();

    const saved = this.savedFields();

    return this.currentFieldKeys().some(
      (key) => current[key]?.value !== saved[key],
    );
  });

  /* NEW: Select tab and clear previous messages */

  selectTab(tabId: string): void {

    this.tab.set(tabId);

    this.actionMessage.set('');
  }

  /* =========================================================
     NEW: RESET CURRENT SCREEN
  ========================================================= */

  resetCurrent(): void {

    const s = this.section();


    const t = this.tab();

    if (!this.showActions()) {
      return;
    }

    // Reset advertisement details.

    if (s === 'ads') {

      const saved = this.savedAd();

      this.adName.set(saved.name);

      this.adPhone.set(saved.phone);

      this.adAddress.set(saved.address);

      this.adUpdated.set(false);
    }

    // Reset payment mode.

    else if (s === 'payment' && t === 'mode') {

      this.payMode.set(this.savedPayMode());
    }

    // Reset beverage, timing, temperature and price fields.

    else {

      const keys = this.currentFieldKeys();

      const saved = this.savedFields();

      this.fields.update((all) => {

        const updated = { ...all };

        for (const key of keys) {

          if (
            updated[key] &&
            saved[key] !== undefined
          ) {

            updated[key] = {
              ...updated[key],
              value: saved[key],
            };
          }
        }

        return updated;
      });
    }

    this.actionMessage.set('Values restored');
  }

  /* =========================================================
     NEW: VALIDATE CURRENT SETTINGS
  ========================================================= */

  private validateCurrent(): boolean {

    const s = this.section();

    const t = this.tab();

    const fields = this.fields();

    // Validate the currently displayed numeric fields.

    for (const key of this.currentFieldKeys()) {

      const field = fields[key];

      if (
        !field ||
        !Number.isFinite(field.value) ||
        field.value < field.min ||
        field.value > field.max
      ) {

        this.actionMessage.set(
          'Please enter valid settings',
        );

        return false;
      }
    }

    // Ensure minimum temperature does not exceed maximum.

    if (s === 'factory' && t === 'temperature') {

      for (const group of this.tempGroups) {

        const min = fields[`${group.id}_min`].value;

        const max = fields[`${group.id}_max`].value;

        if (min > max) {

          this.actionMessage.set(
            `${group.label}: Minimum cannot exceed maximum`,
          );

          return false;
        }
      }
    }

    return true;
  }

  /* =========================================================
     NEW: SAVE CURRENT SCREEN

     Currently saves values in component memory only.
     Backend persistence requires confirmed write endpoints.
  ========================================================= */

  saveCurrent(): void {

    const s = this.section();

    const t = this.tab();

    if (!this.showActions()) {
      return;
    }

    if (!this.hasChanges()) {

      this.actionMessage.set('No changes to save');

      return;
    }

    if (!this.validateCurrent()) {
      return;
    }

    // Save advertisement details locally.

    if (s === 'ads') {

      this.savedAd.set({
        name: this.adName(),
        phone: this.adPhone(),
        address: this.adAddress(),
      });
    }

    // Save payment mode locally.

    else if (s === 'payment' && t === 'mode') {

      this.savedPayMode.set(this.payMode());
    }

    // Save beverage, time, temperature and price fields locally.

    else {

      const keys = this.currentFieldKeys();

      const current = this.fields();

      this.savedFields.update((saved) => {

        const updated = { ...saved };

        for (const key of keys) {

          if (current[key]) {

            updated[key] = current[key].value;
          }
        }

        return updated;
      });
    }

    this.actionMessage.set(
      'Saved locally - not sent to machine',
    );
  }

  /* =========================================================
     LOADING FROM THE BACKEND - EXISTING
  ========================================================= */

  readonly loadFailed = signal(false);

  ngOnInit(): void {

    this.load();
  }

  load(): void {

    this.loadFailed.set(false);

    this.loadCounts();

    this.getJson(
      '/settings/info',
      (b) => this.applyInfo(b),
    );

    this.getJson(
      '/settings/payment/mode',
      (b) => this.applyPayMode(b),
    );

    this.getJson(
      '/settings/payment/price',
      (b) => this.applyPrices(b),
    );

    this.getJson(
      '/settings/ad-details',
      (b) => this.applyAd(b),
    );

    this.getJson(
      '/settings/factory',
      (b) => this.applyFactory(b),
    );
  }

  private loadCounts(): void {

    this.getJson(
      '/settings/brev/count',
      (b) => this.applyCounts(b),
    );
  }

  private getJson(
    path: string,
    apply: (body: Record<string, unknown>) => void,
  ): void {

    this.http.get<unknown>(
      `${environment.api}${path}`,
    ).subscribe({

      next: (res) =>
        apply(
          (
            res && typeof res === 'object'
              ? res
              : {}
          ) as Record<string, unknown>,
        ),

      error: () => this.loadFailed.set(true),
    });
  }

  /** Sets a stepper value, widening its limits if the machine reports a value outside them. */

  private setField(
    key: string,
    raw: unknown,
  ): void {

    const n = num(raw);

    if (n === null) {
      return;
    }

    this.fields.update((all) => {

      const field = all[key];

      if (!field) {
        return all;
      }

      return {
        ...all,

        [key]: {
          ...field,
          value: n,
          min: Math.min(field.min, n),
          max: Math.max(field.max, n),
        },
      };
    });

    /* NEW: Remember values received from the backend. */

    if (this.fields()[key]) {

      this.savedFields.update((saved) => ({
        ...saved,
        [key]: n,
      }));
    }
  }

  private applyCounts(
    b: Record<string, unknown>,
  ): void {

    const l = lowerKeys(b);

    this.counts.update((c) => ({

      coffee:
        num(l['coffee']) ?? c.coffee,

      'black-coffee':
        num(l['bcoffee'] ?? l['b_coffee'])
        ?? c['black-coffee'],

      milk:
        num(l['milk']) ?? c.milk,

      'hot-water':
        num(l['hotwater'] ?? l['hot_water'])
        ?? c['hot-water'],
    }));
  }

  private applyInfo(
    b: Record<string, unknown>,
  ): void {

    this.info.set([

      {
        label: 'Device ID',
        value: text(b['device_id']),
      },

      {
        label: 'Device IP address',
        value: text(b['local_ip']),
      },

      {
        label: 'UI version',
        value: version(b['ui_version']),
      },

      {
        label: 'Firmware version',
        value: version(b['firmware_version']),
      },

      {
        label: 'Backend version',
        value: version(b['backend_version']),
      },
    ]);
  }

  private applyPayMode(
    b: Record<string, unknown>,
  ): void {

    const mode = String(
      b['mode'] ?? '',
    ).toLowerCase();

    if (mode === 'cash' || mode === 'upi') {

      this.payMode.set(mode);

      // NEW: Remember backend payment mode.
      this.savedPayMode.set(mode);
    }
  }

  private applyPrices(
    b: Record<string, unknown>,
  ): void {

    const l = lowerKeys(b);

    this.setField(
      'price.coffee',
      l['coffee'],
    );

    this.setField(
      'price.black-coffee',
      l['bcoffee'] ?? l['b_coffee'],
    );

    this.setField(
      'price.milk',
      l['milk'],
    );

    this.setField(
      'price.hot-water',
      l['hotwater'] ?? l['hot_water'],
    );
  }

  private applyAd(
    b: Record<string, unknown>,
  ): void {

    this.adName.set(String(b['name'] ?? ''));

    this.adPhone.set(String(b['phone'] ?? ''));

    this.adAddress.set(String(b['address'] ?? ''));

    this.adUpdated.set(false);

    // NEW: Remember advertisement values from backend.

    this.savedAd.set({
      name: this.adName(),
      phone: this.adPhone(),
      address: this.adAddress(),
    });
  }

  private applyFactory(
    b: Record<string, unknown>,
  ): void {

    const time =
      (b['set_time'] ?? {}) as Record<string, unknown>;

    const temp =
      (b['set_temp'] ?? {}) as Record<string, unknown>;

    for (const [api, key] of Object.entries(TIME_FROM_API)) {

      this.setField(key, time[api]);
    }

    for (const [api, key] of Object.entries(TEMP_FROM_API)) {

      this.setField(key, temp[api]);
    }
  }

  ngOnDestroy(): void {

    clearTimeout(this.adTimer);
  }
}