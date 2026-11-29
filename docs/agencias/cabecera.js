// Al bajar, queda una franja fina con el escudo y la sección. Va aparte del encabezado grande para que la página no salte.
const grande = document.querySelector('.cab');
const mini = document.createElement('button');
mini.type = 'button'; mini.className = 'mini no-imprimir'; mini.hidden = true;
mini.setAttribute('aria-label', 'Volver arriba');
mini.innerHTML = `<img src="${new URL('logo.svg', import.meta.url).pathname}" alt="" width="34" height="34"><b>Mutual Bell</b><span></span>`;
document.body.append(mini);
const rotulo = mini.querySelector('span');

function pintar() {
  const tecla = document.querySelector('.menu [aria-selected="true"]');
  mini.hidden = !(grande.offsetHeight && grande.getBoundingClientRect().bottom < 8);
  if (mini.hidden) return;
  const texto = tecla ? tecla.querySelector('span').firstChild.textContent : '';
  if (rotulo.textContent !== texto) rotulo.textContent = texto;
  mini.dataset.sec = tecla ? tecla.dataset.tab || tecla.dataset.vista : '';
}
mini.addEventListener('click', () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
addEventListener('scroll', pintar, { passive: true });
addEventListener('click', () => setTimeout(pintar));
