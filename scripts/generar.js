#!/usr/bin/env node
// Genera la web entera de Chollos de Libros [19/12/2026].
//
//  · Páginas de contenido: contenido/<slug>.html, con una cabecera <!--meta {...}--> en JSON.
//  · Páginas con datos de Amazon (ofertas y comparativa de lectores): se rellenan con la Creators API.
//
// NORMAS DE AMAZON QUE ESTE SCRIPT CUMPLE (licencia de la API, leída el 19/12/2026):
//  · Precio con sello de fecha y hora y la exoneración literal (AVISO_PRECIOS).
//  · Nada de la API se guarda más de 24 h: la web se regenera varias veces al día y, si la API
//    falla, las páginas salen SIN precio (nunca con uno viejo).
//  · Las imágenes no se copian: se enlazan a la URL que da la API en cada generación.
//  · No se acumulan precios (nada de historial): la licencia lo prohíbe sin permiso por escrito.
//  · Ni robots que lean amazon.es ni acortadores.
//
//   node scripts/generar.js            genera todo (con la API si hay credencial)
//   node scripts/generar.js --sin-api  genera sin llamar a Amazon (páginas sin precio)

const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const DOMINIO = 'https://chollosdelibros.es';
const TAG = process.env.AMAZON_TAG || 'letrasespanol-21';
const NODO_OFERTAS = '214982142031';
const SIN_API = process.argv.includes('--sin-api');
const AVISO_PRECIOS = 'Los precios y disponibilidad del Producto son precisos en la fecha y hora indicados y están sujetos a cambios.';
const AVISO_AFILIADO = 'En calidad de Afiliado de Amazon, obtengo ingresos por las compras adscritas que cumplen los requisitos aplicables.';
const espera = ms => new Promise(r => setTimeout(r, ms));

// ---------- utilidades ----------
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const euros = n => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
function sello(d = new Date()) {
  const f = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(d);
  const g = t => f.find(x => x.type === t).value;
  return `${g('hour')}:${g('minute')} del ${g('day')}/${g('month')}/${g('year')}`;
}
const hoyISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const enlaceDp = asin => `https://www.amazon.es/dp/${asin}?tag=${TAG}`;

// ---------- API de Amazon ----------
let _token;
async function token() {
  if (_token !== undefined) return _token;
  let id = process.env.AMAZON_CREDENTIAL_ID, secreto = process.env.AMAZON_SECRET;
  if (!id) {   // en local, la credencial del panel (fuera de este repo)
    try { const c = require(path.join(RAIZ, '..', 'panel', 'credenciales.json')).amazon_creators_api; id = c.credential_id; secreto = c.secret; } catch {}
  }
  if (!id || !secreto || SIN_API) return (_token = null);
  const r = await fetch('https://api.amazon.co.uk/auth/o2/token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grant_type: 'client_credentials', client_id: id, client_secret: secreto, scope: 'creatorsapi::default' }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error(`token de Amazon: ${r.status} ${j.error || ''}`);
  return (_token = j.access_token);
}

// Amazon admite más o menos una consulta por segundo. Todas pasan por aquí: se espacian y, si aun así
// contesta 429, se reintenta. Sin esto, al crecer los artículos la página de ofertas salía vacía (26/12/2026).
let _ultima = 0;
async function api(ruta, cuerpo) {
  for (let intento = 1; ; intento++) {
    const falta = _ultima + 1200 - Date.now();
    if (falta > 0) await espera(falta);
    _ultima = Date.now();
    try { return await pedir(ruta, cuerpo); }
    catch (e) { if (intento >= 4 || !/: 429 /.test(e.message)) throw e; await espera(2000 * intento); }
  }
}

async function pedir(ruta, cuerpo) {
  const tk = await token();
  if (!tk) return null;
  const r = await fetch(`https://creatorsapi.amazon/catalog/v1/${ruta}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json', 'x-marketplace': 'www.amazon.es' },
    body: JSON.stringify({ partnerTag: TAG, marketplace: 'www.amazon.es', ...cuerpo }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if ((j.errors || []).some(e => e.code === 'NoResults')) return {};
  if (!j.itemsResult && !j.searchResult) throw new Error(`${ruta}: ${r.status} ${JSON.stringify(j.errors || j).slice(0, 200)}`);
  return j;
}

const RECURSOS = ['itemInfo.title', 'itemInfo.byLineInfo', 'itemInfo.contentInfo', 'browseNodeInfo.browseNodes',
  'offersV2.listings.price', 'offersV2.listings.dealDetails', 'images.primary.medium'];

function precioDe(it) {
  const l = (it.offersV2?.listings || [])[0] || {};
  const p = l.price || {};
  const precio = p.money?.amount;
  const antes = p.savingBasis?.money?.amount;
  const etiqueta = p.savingBasis?.savingBasisTypeLabel || '';
  return { precio, antes: antes > precio ? antes : null, etiqueta, oferta: !!l.dealDetails?.badge, fin: l.dealDetails?.endTime };
}

// ---------- plantilla común ----------
const MENU = [
  ['/', 'Inicio'],
  ['/ofertas-kindle-hoy.html', 'Ofertas de hoy'],
  ['/mejor-kindle-comparativa.html', 'Qué Kindle comprar'],
  ['/guias.html', 'Guías'],
];

// Oferta temporal de la librería (Awin, correo del 28/12/2026). El generador deja de ponerla al pasar
// OFERTA_FIN y, entre dos generaciones, la oculta el script de la página. Enlaza a nuestras webs y no a
// la librería: el programa de Awin está aprobado para ellas y no para chollosdelibros.es.
const OFERTA_FIN = '2027-01-03T00:00:00+01:00';
const ofertaLibreria = () => Date.now() >= Date.parse(OFERTA_FIN) ? '' : `<div class="oferta-libreria" hidden><div class="envoltura">🚚 <strong>Libros en papel con envío gratis hasta el 2 de enero</strong>, sin pedido mínimo y con un 5 % de descuento: <a href="https://davidmateos.com/blog/post-20.html">32 libros para regalar a niños y adolescentes</a> y <a href="https://letrasespanolas.org/libros.html">novedades más vendidas</a>.</div></div>
<script>if(Date.now()<Date.parse("${OFERTA_FIN}"))document.querySelector(".oferta-libreria").hidden=false</script>
`;

function pagina({ slug, titulo, descripcion, h1, cuerpo, migas, jsonld = [], noindex = false }) {
  const url = slug === 'index' ? `${DOMINIO}/` : `${DOMINIO}/${slug}.html`;
  const ruta = slug === 'index' ? '/' : `/${slug}.html`;
  const menu = MENU.map(([h, t]) => `<a href="${h}"${h === ruta ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  const migasHtml = migas ? `<p class="migas"><a href="/">Inicio</a> › ${migas.map(([h, t]) => h ? `<a href="${h}">${esc(t)}</a>` : esc(t)).join(' › ')}</p>` : '';
  const ld = jsonld.map(o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descripcion)}">
${noindex ? '<meta name="robots" content="noindex, follow">\n' : ''}<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:url" content="${url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_ES">
<link rel="stylesheet" href="/estilo.css">
<script src="/cookies.js" defer></script>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📚</text></svg>">
${ld}
</head>
<body>
<header class="cabecera"><div class="envoltura">
<a class="marca" href="/">Chollos de <span>Libros</span></a>
<nav class="menu" aria-label="Principal">${menu}</nav>
</div></header>
${noindex ? '' : ofertaLibreria()}<main class="envoltura">
${migasHtml}
${h1 ? `<h1>${esc(h1)}</h1>` : ''}
${cuerpo}
</main>
<footer class="pie"><div class="envoltura">
<nav><a href="/sobre.html">Quiénes somos</a><a href="/aviso-legal.html">Aviso legal</a><a href="/privacidad.html">Privacidad y cookies</a><a href="https://t.me/chollosdelibros" rel="noopener">Canal de Telegram</a></nav>
<p>${AVISO_AFILIADO} Los enlaces a Amazon de esta web son de afiliado: si compras a través de ellos, Amazon nos paga una comisión y a ti no te cuesta más.</p>
<p>Amazon, Kindle y Kindle Paperwhite son marcas de Amazon.com, Inc. o de sus filiales. Esta web no pertenece a Amazon.</p>
</div></footer>
</body>
</html>
`;
}

const migaLd = (pares) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: [['/', 'Inicio'], ...pares].map(([h, t], i) => ({ '@type': 'ListItem', position: i + 1, name: t, item: DOMINIO + h })) });
const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: faq.map(([p, r]) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r.replace(/<[^>]+>/g, '') } })) });
const faqHtml = (faq) => `<div class="faq">${faq.map(([p, r]) => `<details><summary>${esc(p)}</summary><p>${r}</p></details>`).join('')}</div>`;

// ---------- ofertas ----------
const NO_GENERO = /^(custom stores|ebooks kindle( en español)?|libros|categorías|ofertas semanales|lee y escucha|tienda kindle)$/i;
const nombre = n => { const m = String(n).match(/^([^,]+),\s*(.+)$/); return (m ? `${m[2]} ${m[1]}` : String(n)).trim(); };

async function leerOfertas() {
  const items = [];
  for (let n = 1; n <= 10; n++) {
    const j = await api('searchItems', { browseNodeId: NODO_OFERTAS, searchIndex: 'KindleStore', itemCount: 10, itemPage: n, resources: RECURSOS });
    if (!j) return null;
    const its = j.searchResult?.items || [];
    items.push(...its);
    if (its.length < 10) break;
  }
  const out = [];
  for (const it of items) {
    const idiomas = (it.itemInfo?.contentInfo?.languages?.displayValues || []).filter(x => /publicado/i.test(x.type || ''));
    if (!idiomas.length || !idiomas.every(x => x.displayValue === 'Español')) continue;
    const p = precioDe(it);
    if (!p.oferta || !(p.precio > 0)) continue;
    let pct = null;
    if (/digital/i.test(p.etiqueta) && p.antes) pct = (p.antes - p.precio) / p.antes * 100;
    // Mismo criterio que el canal: ≥50 % sobre el PVP digital, o ≤3 € si Amazon solo compara con el impreso.
    if (!(pct >= 50) && !(p.precio <= 3)) continue;
    const autores = (it.itemInfo?.byLineInfo?.contributors || []).filter(x => x.roleType === 'author').map(x => nombre(x.name));
    const genero = (it.browseNodeInfo?.browseNodes || []).find(b => b.displayName && !NO_GENERO.test(b.displayName.trim()))?.displayName?.trim() || '';
    out.push({
      asin: it.asin,
      titulo: (it.itemInfo?.title?.displayValue || '').replace(/\s*\((?:Castellano|Catalá|Galego)\s*-[^)]*\)\s*$/i, '').trim(),
      autor: autores.join(', '),
      genero, url: it.detailPageURL || enlaceDp(it.asin),
      img: it.images?.primary?.medium?.url || '',
      precio: p.precio, antes: /digital/i.test(p.etiqueta) ? p.antes : null, pct,
    });
  }
  out.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  return out;
}

function fichaLibro(l, cuando) {
  const rebaja = l.pct ? `<span class="rebaja">-${Math.floor(l.pct)} %</span>` : '';
  return `<article class="libro">
<div class="portada">${l.img ? `<img src="${esc(l.img)}" alt="Portada de ${esc(l.titulo)}" loading="lazy">` : ''}</div>
<h3>${esc(l.titulo)}</h3>
<div class="autor">${esc(l.autor)}</div>
${l.genero ? `<div class="nota">${esc(l.genero)}</div>` : ''}
<div class="precio">${euros(l.precio)}${l.antes ? `<s>${euros(l.antes)}</s>` : ''}${rebaja}</div>
<div class="sello">Precio en Amazon.es a las ${cuando}</div>
<a class="boton" href="${esc(l.url)}" rel="sponsored noopener" target="_blank">Ver en Amazon</a>
</article>`;
}

async function paginaOfertas() {
  let libros = null;
  try { libros = await leerOfertas(); } catch (e) { console.log(`AVISO ofertas: ${e.message}`); }
  const cuando = sello();
  let lista;
  if (!libros) {
    lista = `<p class="aviso">Ahora mismo no podemos consultar los precios de Amazon. Las ofertas del día también salen en nuestro <a href="https://t.me/chollosdelibros">canal de Telegram</a>.</p>`;
  } else if (!libros.length) {
    lista = `<p class="aviso">Hoy no hay ningún ebook en oferta que cumpla nuestro criterio (mitad de precio o menos sobre el precio digital, o 3 € o menos). Vuelve mañana o síguenos en <a href="https://t.me/chollosdelibros">Telegram</a>.</p>`;
  } else {
    const grandes = libros.filter(l => l.pct), baratos = libros.filter(l => !l.pct);
    lista = `<p class="aviso">${AVISO_PRECIOS} Lista actualizada a las ${cuando}.</p>`;
    if (grandes.length) lista += `<h2>A mitad de precio o menos</h2><p>El descuento está calculado sobre el precio normal del ebook, no sobre el del libro en papel.</p><div class="rejilla">${grandes.map(l => fichaLibro(l, cuando)).join('')}</div>`;
    if (baratos.length) lista += `<h2>Por 3 € o menos</h2><p>Amazon calcula su descuento sobre el libro en papel, así que no ponemos porcentaje.</p><div class="rejilla">${baratos.map(l => fichaLibro(l, cuando)).join('')}</div>`;
  }
  const faq = [
    ['¿Cuánto duran las ofertas Kindle?', 'Las ofertas flash de Amazon suelen durar un día y acaban a medianoche. Por eso esta página se actualiza varias veces al día. Un libro que hoy está aquí puede no estar mañana.'],
    ['¿Por qué no sale el descuento que pone Amazon?', 'Amazon suele calcular el descuento sobre el precio del libro en papel. Así, un ebook puede aparecer rebajado un 80 % aunque su precio apenas haya bajado. Nosotros lo calculamos sobre el precio normal del ebook.'],
    ['¿Hace falta tener un Kindle para leerlos?', 'No. Los ebooks de Amazon se leen también en la aplicación Kindle del móvil, la tableta o el ordenador, que es gratuita. Si estás pensando en comprar un libro electrónico, tienes nuestra <a href="/mejor-kindle-comparativa.html">comparativa de modelos Kindle</a>.'],
  ];
  const cuerpo = `<p class="entradilla">Ebooks en español en oferta hoy en Amazon.es. Solo publicamos los que cuestan la mitad o menos de su precio digital normal, o 3 € o menos.</p>
${lista}
<h2>Preguntas frecuentes</h2>
${faqHtml(faq)}
<p>Las ofertas también se publican en el <a href="https://t.me/chollosdelibros">canal de Telegram</a>.</p>`;
  return pagina({
    slug: 'ofertas-kindle-hoy', titulo: 'Ofertas Kindle de hoy: ebooks rebajados en español',
    descripcion: 'Ebooks en español en oferta hoy en Amazon.es, a mitad de precio o menos sobre su precio digital, o por 3 € o menos. Se actualiza varias veces al día.',
    h1: 'Ofertas Kindle de hoy', cuerpo, migas: [[null, 'Ofertas de hoy']],
    jsonld: [migaLd([['/ofertas-kindle-hoy.html', 'Ofertas de hoy']]), faqLd(faq)],
  });
}

// ---------- comparativa de lectores ----------
async function paginaComparativa() {
  const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'lectores.json'), 'utf8'));
  const asins = [...datos.lectores.flatMap(l => [l.asin, l.asin_con_publicidad].filter(Boolean)), ...datos.anteriores.map(a => a.asin)];
  const info = {};
  try {
    const j = await api('getItems', { itemIds: asins, itemIdType: 'ASIN', resources: ['itemInfo.title', 'offersV2.listings.price', 'images.primary.medium'] });
    for (const it of j?.itemsResult?.items || []) info[it.asin] = { ...precioDe(it), url: it.detailPageURL, img: it.images?.primary?.medium?.url };
  } catch (e) { console.log(`AVISO comparativa: ${e.message}`); }
  const cuando = sello();
  const hayPrecios = Object.values(info).some(x => x.precio > 0);
  const precioTxt = (asin) => {
    const x = info[asin];
    if (!x || !(x.precio > 0)) return '';
    return `${euros(x.precio)}${x.antes ? ` <s>${euros(x.antes)}</s>` : ''}`;
  };
  const url = asin => esc(info[asin]?.url || enlaceDp(asin));

  const filas = datos.lectores.map(l => `<tr><th scope="row"><a href="#${l.id}">${esc(l.nombre.replace(' (última generación)', ''))}</a></th><td>${esc(l.pantalla)}</td><td>${esc(l.almacenamiento.split(' (')[0])}</td><td>${esc(l.bateria)}</td><td${l.agua === 'sí' ? ' class="si"' : ''}>${esc(l.agua)}</td><td>${esc(l.luz_calida.split(',')[0])}</td>${hayPrecios ? `<td>${precioTxt(l.asin) || '—'}</td>` : ''}</tr>`).join('');

  const fichas = datos.lectores.map(l => {
    const x = info[l.asin] || {};
    const pub = l.asin_con_publicidad && info[l.asin_con_publicidad]?.precio > 0 && x.precio > 0
      ? `<p>Con publicidad en la pantalla de bloqueo cuesta ${euros(info[l.asin_con_publicidad].precio)}, ${euros(x.precio - info[l.asin_con_publicidad].precio)} menos. <a href="${url(l.asin_con_publicidad)}" rel="sponsored noopener" target="_blank">Ver la versión con publicidad</a>.</p>` : '';
    return `<section class="lector" id="${l.id}">
<div class="foto">${x.img ? `<img src="${esc(x.img)}" alt="${esc(l.nombre)}" loading="lazy">` : ''}</div>
<div>
<h3>${esc(l.nombre)}</h3>
<p>${esc(l.para_quien)}</p>
<ul>${l.puntos.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
${x.precio > 0 ? `<p class="precio">${precioTxt(l.asin)}</p><p class="sello">Precio en Amazon.es a las ${cuando}, versión sin publicidad.</p>` : ''}
${pub}
<a class="boton" href="${url(l.asin)}" rel="sponsored noopener" target="_blank">${x.precio > 0 ? 'Ver en Amazon' : 'Ver precio en Amazon'}</a>
</div>
</section>`;
  }).join('');

  const anteriores = datos.anteriores.map(a => {
    const x = info[a.asin] || {}, nuevo = info[datos.lectores.find(l => l.id === a.sustituto).asin] || {};
    const comp = x.precio > 0 && nuevo.precio > 0
      ? (x.precio < nuevo.precio ? ` Ahora mismo cuesta ${euros(nuevo.precio - x.precio)} menos que el modelo nuevo.` : ' Ahora mismo no es más barato que el modelo nuevo.') : '';
    return `<li><strong>${esc(a.nombre)}</strong>: ${esc(a.resumen)}${comp} ${x.precio > 0 ? `<span class="precio" style="font-size:16px">${precioTxt(a.asin)}</span> ` : ''}<a href="${url(a.asin)}" rel="sponsored noopener" target="_blank">Ver en Amazon</a></li>`;
  }).join('');

  const faq = [
    ['¿Qué diferencia hay entre el Kindle y el Kindle Paperwhite?', 'El Paperwhite tiene la pantalla más grande (7" frente a 6") y luz cálida para leer de noche. Además, resiste el agua y su batería dura el doble (hasta 12 semanas frente a 6). El Kindle básico es más pequeño, más ligero y más barato.'],
    ['¿Merece la pena el Kindle sin publicidad?', 'La publicidad solo sale en la pantalla de bloqueo y en la de inicio, nunca dentro de los libros. Para leer, los dos modelos son iguales.'],
    ['¿Qué Kindle es mejor para cómics?', 'El Kindle Colorsoft, porque tiene la pantalla en color. Para leer novelas no tiene ventajas sobre el Paperwhite y su batería dura menos.'],
    ['¿Y el Kindle Scribe?', 'Sirve para escribir. Tiene pantalla de 11" y trae un lápiz para tomar notas y escribir sobre documentos. Si solo vas a leer novelas, es demasiado grande y caro.'],
  ];

  const cuerpo = `<p class="entradilla">Amazon vende cinco modelos de Kindle. Aquí explicamos en qué se diferencian, para quién es cada uno y cuánto cuestan hoy.</p>
<p class="fecha">Actualizado el ${hoyISO().split('-').reverse().join('/')}. Los datos salen de las fichas de Amazon.es. No hemos probado los aparatos.</p>
<h2>En resumen</h2>
<ul>
<li>Si lees novelas y quieres el más barato, el <a href="#kindle">Kindle básico</a>.</li>
<li>Si no sabes cuál elegir, el <a href="#paperwhite">Kindle Paperwhite</a>. Tiene la pantalla más grande, luz cálida, resiste el agua y su batería dura el doble.</li>
<li>Si lees cómics o libros ilustrados, el <a href="#colorsoft">Kindle Colorsoft</a>.</li>
<li>Si quieres escribir a mano y tomar notas, el <a href="#scribe">Kindle Scribe</a>.</li>
</ul>
<h2>Comparativa de los cinco modelos</h2>
${hayPrecios ? `<p class="aviso">${AVISO_PRECIOS} Precios de Amazon.es a las ${cuando}, versión sin publicidad.</p>` : ''}
<div class="tabla-scroll"><table>
<thead><tr><th>Modelo</th><th>Pantalla</th><th>Memoria</th><th>Batería</th><th>Resistente al agua</th><th>Luz cálida</th>${hayPrecios ? '<th>Precio hoy</th>' : ''}</tr></thead>
<tbody>${filas}</tbody></table></div>
<p>«No consta» significa que la ficha de Amazon no lo dice.</p>
<h2>Los modelos uno a uno</h2>
${fichas}
<h2>Modelos anteriores que todavía se venden</h2>
<p>Amazon sigue vendiendo algunos modelos de 2024. Son algo más gruesos que los nuevos y a veces más baratos.</p>
<ul>${anteriores}</ul>
<h2>Preguntas frecuentes</h2>
${faqHtml(faq)}
${masGuias(guias())}
<p>Si ya tienes Kindle, aquí están las <a href="/ofertas-kindle-hoy.html">ofertas de ebooks de hoy</a>.</p>`;

  return pagina({
    slug: 'mejor-kindle-comparativa', titulo: 'Qué Kindle comprar: comparativa de los modelos de Amazon',
    descripcion: 'Kindle, Paperwhite, Colorsoft y Scribe comparados: pantalla, batería, agua y luz cálida, con el precio de hoy en Amazon.es y para quién es cada uno.',
    h1: 'Qué Kindle comprar', cuerpo,
    migas: [[null, 'Qué Kindle comprar']],
    jsonld: [migaLd([['/mejor-kindle-comparativa.html', 'Qué Kindle comprar']]), faqLd(faq)],
  });
}

// ---------- páginas de contenido ----------
// Precios en vivo dentro de los artículos de contenido/: {{precio:ASIN}} pone el precio de hoy
// (o nada si la API no lo da), {{enlace:ASIN}} el enlace de afiliado y {{aviso-precios}} el aviso
// obligatorio de Amazon con la hora. Los precios NO se escriben a mano en contenido/ (normas de Afiliados).
async function preciosContenido(textos) {
  const asins = [...new Set(textos.flatMap(t => [...t.matchAll(/\{\{precio:([A-Z0-9]{10})\}\}/g)].map(m => m[1])))];
  const info = {};
  for (let i = 0; i < asins.length; i += 10) {
    try {
      const j = await api('getItems', { itemIds: asins.slice(i, i + 10), itemIdType: 'ASIN', resources: ['offersV2.listings.price'] });
      for (const it of j?.itemsResult?.items || []) info[it.asin] = precioDe(it);
    } catch (e) { console.log(`AVISO precios de artículos: ${e.message}`); }
  }
  return info;
}
function rellenarPrecios(txt, info, cuando) {
  const hay = /\{\{precio:/.test(txt) && Object.values(info).some(x => x.precio > 0);
  return txt
    .replace(/\{\{precio:([A-Z0-9]{10})\}\}/g, (_, a) => info[a]?.precio > 0 ? `<strong>${euros(info[a].precio)}</strong>` : 'consulta el precio en Amazon')
    .replace(/\{\{enlace:([A-Z0-9]{10})\}\}/g, (_, a) => esc(enlaceDp(a)))
    .replace(/\{\{aviso-precios\}\}/g, hay ? `<p class="aviso">${AVISO_PRECIOS} Precios de Amazon.es a las ${cuando}.</p>` : '');
}

// Las guías se enlazan solas: las tres últimas en la portada ({{ultimas-guias}}), todas en guias.html con
// buscador, y cuatro al pie de cada artículo (primero las de su tema). Basta con que la cabecera del
// artículo lleve "tarjeta", "resumen" y "tema" (una clave de TEMAS).
const TEMAS = { comparativas: 'Un modelo frente a otro', uso: 'Según para qué lo quieras' };
function guias() {
  const dir = path.join(RAIZ, 'contenido');
  return fs.readdirSync(dir).filter(f => f.endsWith('.html')).map(f => {
    const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/^<!--meta\s*([\s\S]*?)-->/);
    return { slug: f.replace(/\.html$/, ''), ...JSON.parse(m[1]) };
  }).filter(g => g.tarjeta).map(g => { if (!TEMAS[g.tema]) throw new Error(`${g.slug}: falta el "tema" (${Object.keys(TEMAS).join(', ')})`); return g; }).sort((a, b) => b.articulo.localeCompare(a.articulo) || a.slug.localeCompare(b.slug));
}
const tarjetas = (l) => l.map(g => `<a class="tarjeta" href="/${g.slug}.html"><h3>${esc(g.tarjeta)}</h3><p>${esc(g.resumen)}</p></a>`).join('\n');

const VER_TODAS = '<p><a href="/guias.html">Ver todas las guías</a></p>';
function masGuias(lista, propia) {
  const otras = lista.filter(g => g.slug !== propia?.slug);
  const orden = propia ? [...otras.filter(g => g.tema === propia.tema), ...otras.filter(g => g.tema !== propia.tema)] : otras;
  return `<h2>Más guías</h2><div class="tarjetas">${tarjetas(orden.slice(0, 4))}</div>${VER_TODAS}`;
}

// Índice de guías con buscador. La lista va entera en el HTML; el buscador solo oculta tarjetas.
function paginaGuias() {
  const lista = guias();
  const plano = t => t.replace(/<[^>]+>/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const tarjeta = g => `<a class="tarjeta" href="/${g.slug}.html" data-texto="${esc(plano([g.tarjeta, g.h1, g.resumen, g.descripcion, ...(g.faq || []).map(f => f[0])].join(' ')))}"><h3>${esc(g.tarjeta)}</h3><p>${esc(g.resumen)}</p></a>`;
  const general = { slug: 'mejor-kindle-comparativa', tarjeta: 'Qué Kindle comprar', h1: '', descripcion: 'comparativa de todos los modelos de Kindle paperwhite colorsoft scribe signature', resumen: 'Todos los modelos de Kindle comparados, con el precio de hoy y para quién es cada uno.' };
  const grupo = (titulo, gs) => gs.length ? `<section class="grupo-guias"><h2>${titulo}</h2><div class="tarjetas">${gs.map(tarjeta).join('\n')}</div></section>` : '';
  const cuerpo = `<p class="entradilla">Comparativas y consejos para elegir libro electrónico, con el precio de hoy en Amazon.es.</p>
<div class="buscador" hidden><label for="buscar">Buscar una guía</label><input id="buscar" type="search" placeholder="Por ejemplo: agua, niños, Kobo" autocomplete="off"></div>
<p id="sin-guias" class="aviso" role="status" hidden>No hay ninguna guía con esas palabras. Prueba con otras o borra la búsqueda.</p>
${grupo('Para empezar', [general])}
${Object.entries(TEMAS).map(([k, t]) => grupo(t, lista.filter(g => g.tema === k))).join('\n')}
<script src="/guias.js" defer></script>`;
  return pagina({ slug: 'guias', titulo: 'Guías para elegir libro electrónico: Kindle, Kobo y más',
    descripcion: 'Todas las guías para elegir libro electrónico: comparativas entre modelos de Kindle y Kobo, y cuál comprar para niños, para escribir o con botones.',
    h1: 'Guías para elegir libro electrónico', cuerpo, migas: [[null, 'Guías']], jsonld: [migaLd([['/guias.html', 'Guías']])] });
}

async function paginasContenido() {
  const dir = path.join(RAIZ, 'contenido');
  const out = [];
  const ficheros = fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort();
  const info = await preciosContenido(ficheros.map(f => fs.readFileSync(path.join(dir, f), 'utf8')));
  const cuando = sello();
  const lista = guias();
  for (const f of ficheros) {
    const txt = rellenarPrecios(fs.readFileSync(path.join(dir, f), 'utf8'), info, cuando);
    const m = txt.match(/^<!--meta\s*([\s\S]*?)-->\s*/);
    if (!m) throw new Error(`${f}: falta la cabecera <!--meta {...}-->`);
    const meta = JSON.parse(m[1]);
    const slug = f.replace(/\.html$/, '');
    if (meta.articulo && meta.miga) meta.miga.unshift(['/guias.html', 'Guías']);
    const jsonld = [];
    if (meta.miga) jsonld.push(migaLd(meta.miga));
    if (meta.faq) jsonld.push(faqLd(meta.faq));
    if (meta.articulo) jsonld.push({ '@context': 'https://schema.org', '@type': 'Article', headline: meta.h1, datePublished: meta.articulo, dateModified: meta.modificado || meta.articulo, inLanguage: 'es', mainEntityOfPage: `${DOMINIO}/${slug}.html` });
    const cuerpo = txt.slice(m[0].length).replace('{{ultimas-guias}}', () => tarjetas(lista.slice(0, 3))) + (meta.faq ? `<h2>Preguntas frecuentes</h2>${faqHtml(meta.faq)}` : '')
      + (meta.articulo ? masGuias(lista, lista.find(g => g.slug === slug)) : '');
    out.push({ slug, meta, html: pagina({ slug, titulo: meta.titulo, descripcion: meta.descripcion, h1: meta.h1, cuerpo, migas: meta.miga ? meta.miga.map(([h, t], i, a) => [i === a.length - 1 ? null : h, t]) : null, jsonld, noindex: !!meta.noindex }) });
  }
  return out;
}

// ---------- principal ----------
async function main() {
  const escribir = (slug, html) => fs.writeFileSync(path.join(RAIZ, slug === 'index' ? 'index.html' : `${slug}.html`), html);
  const urls = [];
  for (const p of await paginasContenido()) { escribir(p.slug, p.html); if (!p.meta.noindex) urls.push(p.slug); }
  escribir('ofertas-kindle-hoy', await paginaOfertas()); urls.push('ofertas-kindle-hoy');
  escribir('mejor-kindle-comparativa', await paginaComparativa()); urls.push('mejor-kindle-comparativa');
  escribir('guias', paginaGuias()); urls.push('guias');
  const hoy = hoyISO();
  fs.writeFileSync(path.join(RAIZ, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(s => `<url><loc>${s === 'index' ? DOMINIO + '/' : `${DOMINIO}/${s}.html`}</loc><lastmod>${hoy}</lastmod></url>`).join('\n')}
</urlset>
`);
  console.log(`Generadas ${urls.length} páginas del sitemap. Precios a las ${sello()}${_token ? '' : ' (SIN API: páginas sin precio)'}.`);
}

main().catch(e => { console.error(e); process.exit(1); });
