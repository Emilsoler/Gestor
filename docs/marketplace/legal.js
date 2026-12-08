// Términos y condiciones y política de privacidad de Salones de venta.
// Si se cambia el texto de fondo, subir VERSION_LEGAL: los comercios vuelven a aceptar al entrar a su panel
// y las consultas nuevas guardan la versión aceptada.
export const VERSION_LEGAL = '2026-12-08';

// Datos del responsable. Los que estén vacíos se muestran como «a completar» (falta que Emi los pase).
export const RESPONSABLE = {
  nombre: 'POTE Sociedad Anónima',
  marca: 'Salones de venta',
  cuit: '',
  domicilio: '',
  correo: '',
};
const dato = (v, que) => v ? v : `<span class="falta-dato">[${que}: a completar]</span>`;
const fecha = () => VERSION_LEGAL.split('-').reverse().join('/');

export function terminosHtml() {
  const R = RESPONSABLE;
  return `
<h1>Términos y condiciones</h1>
<p class="nota">Versión del ${fecha()}.</p>

<h2>1. Qué es Salones de venta</h2>
<p>${R.marca} es una plataforma de ${R.nombre} (CUIT ${dato(R.cuit, 'CUIT')}, domicilio en ${dato(R.domicilio, 'domicilio legal')}), en adelante «POTE». Es una vidriera: muestra los vehículos que publican agencias independientes de Bell Ville y la zona, y los datos de comercios del rubro automotor (talleres, repuestos, gomerías, auxilio, lavaderos, gestorías y productores de seguros).</p>
<p><b>POTE no vende, no compra, no intermedia ni cobra comisión por las operaciones.</b> No es dueña de los vehículos ni presta los servicios publicados. Cada compra, venta o servicio se acuerda directamente entre el interesado y el comercio, que es el único responsable de lo que ofrece.</p>

<h2>2. Aceptación</h2>
<p>Quien navega la plataforma acepta estos términos. Quien envía una consulta o da de alta un comercio los acepta expresamente al tildar la casilla correspondiente, junto con la <a href="#legal/privacidad">política de privacidad</a>.</p>

<h2>3. Para quien busca un vehículo o un servicio</h2>
<ul>
<li>Se puede mirar todo sin registrarse.</li>
<li>Al enviar una consulta, el nombre, el WhatsApp y, si se lo carga, el DNI le llegan a la agencia que publica ese vehículo, para que responda. Si se pide financiación, también le llegan a la Asociación Mutual Bell.</li>
<li>Los precios, fotos, kilometraje y demás datos los carga cada agencia. Antes de comprar conviene ver el vehículo, revisar su documentación, pedir el informe de dominio y confirmar el precio con la agencia.</li>
</ul>

<h2>4. Financiación</h2>
<p>Las cuotas que se muestran son <b>simulaciones orientativas</b> de crédito prendario de la <b>Asociación Mutual Bell</b>, calculadas con las condiciones que ella informa. No son una oferta. El crédito es solo para asociados de la Mutual, está sujeto a su aprobación crediticia y los importes pueden variar según la fecha de liquidación. Junto a cada cuota se informa el costo financiero total (CFT). POTE no otorga créditos ni decide sobre su aprobación.</p>

<h2>5. Para los comercios</h2>
<ul>
<li><b>Alta.</b> El comercio crea su cuenta y POTE la habilita. POTE puede rechazar o suspender un alta sin expresar causa.</li>
<li><b>Datos reales.</b> El comercio declara que sus datos son verdaderos y los mantiene al día.</li>
<li><b>Vehículos.</b> La agencia declara que cada vehículo que publica es suyo o que tiene autorización de su dueño para venderlo; que las fotos son del vehículo publicado; que el precio, el año y el kilometraje son reales; y que informa al interesado cualquier deuda, prenda, embargo u otra restricción. Marca como «reservado» o «vendido» lo que ya no está disponible.</li>
<li><b>Su responsabilidad.</b> Lo que se publica es responsabilidad exclusiva del comercio, que cumple las normas que le correspondan, entre ellas la Ley 24.240 de Defensa del Consumidor.</li>
<li><b>Datos de los interesados.</b> El comercio usa los datos de cada consulta solo para responder esa consulta. No los usa para otros fines, no los vende ni los cede, y los borra cuando ya no los necesita. Es responsable del trato que les da, según la Ley 25.326.</li>
<li><b>Logo y marca.</b> El comercio autoriza a POTE, sin cargo y mientras esté en la plataforma, a mostrar su nombre, logo y datos comerciales en la plataforma y en su difusión. Declara que tiene derecho a usar ese logo.</li>
<li><b>Lo que no se permite.</b> Publicaciones falsas o engañosas, vehículos que no se tienen para vender, precios que no se respetan, datos de otras personas sin autorización, contenido ofensivo o ilegal, y usar la plataforma para molestar a los interesados.</li>
<li><b>Medidas.</b> POTE puede pausar o quitar una publicación, o suspender una cuenta, si no cumple estos términos o las reglas de publicación que dé a conocer.</li>
<li><b>Costo.</b> Por ahora publicar es gratis. Si POTE decide cobrar, avisará con al menos 30 días de anticipación y el comercio podrá darse de baja sin costo.</li>
</ul>

<h2>6. Lo que POTE no garantiza</h2>
<p>POTE no revisa los vehículos ni los servicios, y no garantiza su estado, titularidad, precio ni disponibilidad. Tampoco garantiza que la plataforma funcione siempre sin interrupciones. Nada de esto limita los derechos que la ley le da a quien sea consumidor.</p>

<h2>7. Propiedad del diseño</h2>
<p>El diseño, los textos propios y el código de la plataforma son de POTE. Las fotos y logos de cada comercio son de ese comercio.</p>

<h2>8. Cambios</h2>
<p>POTE puede actualizar estos términos. La versión vigente es la publicada en esta página, con su fecha. A los comercios se les pide aceptar de nuevo cuando hay un cambio.</p>

<h2>9. Ley y tribunales</h2>
<p>Se aplica la ley argentina. Para los comercios, son competentes los tribunales ordinarios de Bell Ville, Provincia de Córdoba. Quien actúe como consumidor puede acudir además a los tribunales de su domicilio y a las oficinas de defensa del consumidor.</p>

<h2>10. Contacto</h2>
<p>${dato(R.correo, 'correo de contacto')}</p>`;
}

export function privacidadHtml() {
  const R = RESPONSABLE;
  return `
<h1>Política de privacidad</h1>
<p class="nota">Versión del ${fecha()}.</p>

<h2>1. Quién es responsable</h2>
<p>El responsable de la base de datos es ${R.nombre} (CUIT ${dato(R.cuit, 'CUIT')}), con domicilio en ${dato(R.domicilio, 'domicilio legal')}. Para cualquier consulta sobre tus datos escribí a ${dato(R.correo, 'correo de contacto')}.</p>

<h2>2. Qué datos guardamos</h2>
<ul>
<li><b>Si mandás una consulta:</b> nombre, WhatsApp, DNI (si lo cargás), tu mensaje, el vehículo consultado, si pediste financiación y el texto exacto que aceptaste, con su fecha.</li>
<li><b>Si tenés un comercio:</b> el correo de la cuenta, los datos del comercio, el logo y las fotos y datos de los vehículos que publicás.</li>
<li><b>Técnicos:</b> para mantener abierta la sesión de los comercios se guarda un dato en el navegador. No usamos cookies de publicidad ni herramientas de seguimiento.</li>
</ul>
<p>No pedimos datos sensibles. La plataforma no está pensada para menores de 18 años.</p>

<h2>3. Para qué los usamos</h2>
<ul>
<li>Hacerle llegar tu consulta a la agencia que publica el vehículo, para que te responda.</li>
<li>Si lo pediste, hacerle llegar tus datos a la Asociación Mutual Bell para que te contacte por un crédito prendario.</li>
<li>Controlar que las consultas se atiendan y que la plataforma se use bien.</li>
<li>Mostrar en la vidriera los datos públicos de los comercios.</li>
</ul>
<p>No vendemos tus datos ni los usamos para mandarte publicidad.</p>

<h2>4. Quién los recibe</h2>
<ul>
<li><b>La agencia</b> a la que le consultaste (solo los de tu consulta).</li>
<li><b>La Asociación Mutual Bell</b>, solo si pediste financiación.</li>
<li><b>Nuestros proveedores técnicos</b>, que guardan la información por cuenta nuestra: Supabase (base de datos y archivos, con servidores en San Pablo, Brasil) y GitHub (publica la página, sin datos personales). Al aceptar esta política consentís que tus datos se alojen en Brasil.</li>
<li>Autoridades, cuando una ley o un juez lo ordene.</li>
</ul>

<h2>5. Cuánto tiempo</h2>
<p>Los datos de las consultas se guardan como máximo 24 meses desde que se enviaron, salvo que haga falta conservarlos más por una obligación legal. Los de los comercios, mientras tengan su cuenta.</p>

<h2>6. Cómo los cuidamos</h2>
<p>El acceso está restringido: cada agencia ve solo las consultas que recibe y solo POTE ve el conjunto. La conexión va cifrada y las contraseñas no se guardan en texto legible.</p>

<h2>7. Tus derechos</h2>
<p>Podés pedir ver, corregir, actualizar o borrar tus datos, y retirar tu consentimiento, escribiendo a ${dato(R.correo, 'correo de contacto')}. Respondemos el pedido de acceso dentro de los 10 días corridos y el de corrección o supresión dentro de los 5 días hábiles (Ley 25.326, arts. 14 y 16).</p>
<p class="leyenda-ley">El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley N° 25.326. La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.</p>

<h2>8. Cambios</h2>
<p>Si cambiamos esta política, publicamos la versión nueva en esta página con su fecha.</p>`;
}
