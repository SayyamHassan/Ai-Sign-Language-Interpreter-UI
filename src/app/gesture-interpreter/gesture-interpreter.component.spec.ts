import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GestureInterpreterComponent } from './gesture-interpreter.component';

describe('GestureInterpreterComponent', () => {
  let component: GestureInterpreterComponent;
  let fixture: ComponentFixture<GestureInterpreterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GestureInterpreterComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(GestureInterpreterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
