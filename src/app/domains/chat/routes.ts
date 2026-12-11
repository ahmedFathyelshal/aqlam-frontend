import { Routes } from '@angular/router';
import { authenticatedGuard } from '@/app/core/auth/guards/authenticated.guard';
import { ChatLayout } from './layout';

/** Chat for every signed-in user; the API decides who may write to whom. */
const routes: Routes = [
  {
    path: '',
    component: ChatLayout,
    canActivate: [authenticatedGuard],
    children: [
      { path: '', loadComponent: () => import('./chat.page') },
      { path: ':id', loadComponent: () => import('./chat.page') },
    ],
  },
];

export default routes;
