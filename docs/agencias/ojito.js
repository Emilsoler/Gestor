// El «ojito» de la contraseña del ingreso: la muestra o la oculta sin volver a dibujar la pantalla (no se pierde lo escrito).
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('button.ojo');
  if (!b) return;
  const campo = b.parentElement.querySelector('input');
  const ver = campo.type === 'password';
  campo.type = ver ? 'text' : 'password';
  b.setAttribute('aria-pressed', String(ver));
  b.setAttribute('aria-label', ver ? 'Ocultar la contraseña' : 'Mostrar la contraseña');
});
