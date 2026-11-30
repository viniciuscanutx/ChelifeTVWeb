import { Routes } from '@angular/router';
import { authGuard } from './shared/guards/auth.guard';
import { permissionGuard } from './shared/guards/permission.guard';

export const routes: Routes = [
  {
    path: 'profile/favorites/movies',
    loadComponent: () => import('./pages/profile/favorites-page/favorites-page').then(m => m.FavoritesPage),
    title: 'CHELIFETV - Filmes favoritos',
    canActivate: [authGuard],
    data: { contentType: 'movie' },
  },
  {
    path: 'profile/favorites/series',
    loadComponent: () => import('./pages/profile/favorites-page/favorites-page').then(m => m.FavoritesPage),
    title: 'CHELIFETV - Séries favoritas',
    canActivate: [authGuard],
    data: { contentType: 'series' },
  },
  {
    path: 'profile',
    loadComponent: () => import('./pages/profile/profile').then(m => m.Profile),
    title: 'CHELIFETV - Meu perfil',
    canActivate: [authGuard],
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
    title: 'CHELIFETV - Entrar',
  },
  {
    path: 'acesso-negado',
    loadComponent: () =>
      import('./pages/access-denied/access-denied').then((m) => m.AccessDenied),
    title: 'CHELIFETV - Acesso negado',
    canActivate: [authGuard],
  },
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
    title: 'CHELIFETV - Início',
    canActivate: [authGuard, permissionGuard],
    data: { permission: 'home.view' },
  },
  {
    path: 'movies',
    loadComponent: () => import('./pages/movies/movies').then((m) => m.Movies),
    title: 'CHELIFETV - Filmes',
    canActivate: [authGuard, permissionGuard],
    data: { permission: 'movies.view' },
  },
  {
    path: 'filmes',
    redirectTo: 'movies',
    pathMatch: 'full',
  },
  {
    path: 'series',
    loadComponent: () => import('./pages/series/series').then((m) => m.SeriesPage),
    title: 'CHELIFETV - Séries',
    canActivate: [authGuard, permissionGuard],
    data: { permission: 'series.view' },
  },
  // Tela de Busca oculta: os dois endereços voltam para o Início
  {
    path: 'search',
    redirectTo: '',
    pathMatch: 'full',
  },
  {
    path: 'busca',
    redirectTo: '',
    pathMatch: 'full',
  },
  {
    path: 'channels',
    loadComponent: () => import('./pages/channels/channels').then((m) => m.ChannelsPage),
    title: 'CHELIFETV - Canais ao Vivo',
    canActivate: [authGuard, permissionGuard],
    data: { permission: 'channels.view' },
  },
  {
    path: 'canais',
    redirectTo: 'channels',
    pathMatch: 'full',
  },
  {
    path: 'watch/:type/:id',
    loadComponent: () => import('./pages/watch/watch').then((m) => m.Watch),
    title: 'CHELIFETV - Assistir',
    canActivate: [authGuard, permissionGuard],
    data: { permission: 'watch' },
  },
  {
    path: 'assistir/:type/:id',
    redirectTo: 'watch/:type/:id',
    pathMatch: 'full',
  },
  {
    path: 'person/:id',
    loadComponent: () => import('./pages/person/person').then((m) => m.PersonPage),
    title: 'CHELIFETV - Elenco',
    canActivate: [authGuard, permissionGuard],
    data: { permission: 'watch' },
  },
  {
    path: 'about',
    loadComponent: () => import('./pages/about/about').then((m) => m.About),
    title: 'CHELIFETV - Sobre',
    canActivate: [authGuard],
  },
  {
    path: 'sobre',
    redirectTo: 'about',
    pathMatch: 'full',
  },
  { path: '**', redirectTo: '' },
];


