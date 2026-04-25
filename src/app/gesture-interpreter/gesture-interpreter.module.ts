import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GestureInterpreterComponent } from './component/gesture-interpreter/gesture-interpreter.component';
import { RouterModule } from '@angular/router';
import { HttpClientModule } from '@angular/common/http';




@NgModule({
  declarations: [ GestureInterpreterComponent],
  imports: [
    CommonModule,
     HttpClientModule,
    RouterModule.forChild([
      {
        path: '',
        component: GestureInterpreterComponent
      }
    ])
  ]
})
export class GestureInterpreterModule { }
