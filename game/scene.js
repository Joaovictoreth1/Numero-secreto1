export function mountScene(figure) {
  if (!CSS.supports('transform-style', 'preserve-3d')) return;
  const stage = figure.querySelector('.signal-stage');
  const model = document.createElement('div');
  model.className = 'model';
  const plane = document.createElement('div');
  plane.className = 'plane';
  for (let i = 0; i < 4; i++) {
    const orbit = document.createElement('span');
    orbit.className = 'orbit orbit-' + i;
    plane.append(orbit);
  }
  const star = document.createElement('span');
  star.className = 'star';
  plane.append(star);
  model.append(plane);
  stage.append(model);
  stage.classList.add('has-model');
}
