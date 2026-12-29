import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./HomeScreen/home.component')
        .then(m => m.Home)
  },
  {
  path: 'wifi',
  loadComponent: () =>
    import('./WifiScreen/wifi.component').then((m) => m.WifiComponent),
  },
{
  path: 'pass/:target',
  loadComponent: () =>
    import('./PassScreen/pass.component').then((m) => m.PassComponent),
},
{
  path: 'settings',
  loadComponent: () =>  
    import('./SettingsScreen/setting.component').then((m) => m.SettingsComponent),
},
{
  path: 'maintenance',
  loadComponent: () =>
    import('./SettingsScreen/setting.component').then((m) => m.SettingsComponent),
},
];
