

export const routes = [
  {
    path: '',
    loadChildren: () => import('./gesture-interpreter/gesture-interpreter.module')
                        .then(m => m.GestureInterpreterModule)
  }
];
