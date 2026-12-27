# Chollos de Libros (web) — chollosdelibros.es

Web hermana del canal https://t.me/chollosdelibros: ofertas Kindle del día y comparativas de lectores,
con precio de la Creators API de Amazon. Empezada el 19/12/2026 y **publicada desde el 19/12** (repo `groguer1/chollosdelibros-web`, GitHub Pages, https activo). El workflow regenera precios y ofertas 4 veces al día.

## Cómo se genera
`node scripts/generar.js` (en local lee la credencial de `../panel/credenciales.json`; en GitHub, de los
secretos `AMAZON_CREDENTIAL_ID` y `AMAZON_SECRET`). `--sin-api` genera sin precios.
- Páginas de texto: `contenido/<slug>.html` con cabecera `<!--meta {json}-->` (titulo, descripcion, h1,
  miga, faq, articulo, noindex). El script las envuelve con cabecera, menú y pie.
- Ofertas: nodo de ofertas Kindle, mismo criterio que el canal (≥50 % sobre el PVP digital o ≤3 €).
- Comparativa: `datos/lectores.json` (características redactadas por nosotros) + precio de la API.
- Vista local: `preview_start` → `chollosdelibros-web` (puerto 4180).

## Normas de Amazon que NO se tocan (leídas el 19/12/2026)
- **El dominio no puede llevar «kindle» ni otra marca de Amazon** (Requisitos de participación 1(g)).
- Precio siempre con fecha y hora y la frase literal: «Los precios y disponibilidad del Producto son
  precisos en la fecha y hora indicados y están sujetos a cambios.»
- Nada de la API guardado más de 24 h: el workflow regenera 4 veces al día y, si la API falla, las
  páginas salen SIN precio. Las imágenes se enlazan, no se copian.
- **Prohibido el historial de precios** sin permiso escrito de Amazon (licencia 2(e)).
- Nada de robots que lean amazon.es. Sin acortadores. `rel="sponsored"` en los enlaces.

## Pendiente antes de publicar
1. David compra **chollosdelibros.es** (libre el 19/12 según DNS; se confirma al comprar).
2. ✅ Correo info@chollosdelibros.es: alias de Nominalia que reenvía al Gmail de David (19/12/2026), ya en el aviso legal.
- ✅ Google Analytics G-JTTQQKTL8K (cuenta 191519599, propiedad «chollosdelibros.es», 19/12/2026). Se carga desde `cookies.js` SOLO si el visitante acepta; sin aceptar no se pide nada a Google. Si se cambia de herramienta o se añaden cookies, actualizar `contenido/privacidad.html`.
3. Dar de alta la web como sitio en Amazon Afiliados y, si se quiere medir aparte, un ID de
   seguimiento propio (variable `AMAZON_TAG`; hoy usa `letrasespanol-21`).
4. Crear el repo, los secretos, activar Pages con el dominio, `CNAME`, Search Console y sitemap.

## Artículos publicados
- `kindle-o-kobo.html` (19/12) · `kindle-paperwhite-o-colorsoft.html` (21/12, de las fichas de Amazon por la API).

- 26/12: `kindle-para-ninos.html`, `kindle-basico-o-paperwhite.html`, `libro-electronico-que-no-sea-kindle.html`, `kindle-para-escribir.html`.
- 27/12: `libro-electronico-con-botones.html` (botones confirmados en las fichas de Amazon, pocketbook.ch/en-ch y onyxboox.com).
- **Ritmo desde el 26/12/2026: tres guías por semana** (David: «cómo pretendes hacerla subir si no la alimentas»). No pelear «chollos libros» ni «mejor ebook» (Chollometro, Xataka); sí búsquedas concretas de quien va a comprar.
- Toda guía nueva lleva `tarjeta`, `resumen` y `tema` (`comparativas` o `uso`; los temas están en `TEMAS`, en `generar.js`). Con eso sale sola en **`guias.html`** (índice con buscador, en el menú desde el 27/12/2026), en la portada (solo las tres últimas) y al pie de las demás (cuatro, primero las de su tema). Sin `tema`, el generador se para. Al llegar a unas 20 guías, partir los temas en más grupos.

## Siguientes guías, por orden (de `pc_ideas`, 26/12)
1. ✅ Libro electrónico con botones · 2. Libro electrónico para cómics y manga · 3. Libro electrónico resistente al agua
4. Kindle Scribe o Kobo Elipsa 2E · 5. Kindle Paperwhite o Kobo Clara · 6. Paperwhite o Signature Edition · 7. Funda para cada modelo de Kindle (la lista de modelos y generaciones, solo con fuente)
8. Libro electrónico o tableta · 9. Qué Kindle tengo (generaciones) · 10. Libro electrónico para leer PDF

## Contenido siguiente (de `pc_ideas`, 19/12)
- ⛔ **«Kindle con o sin publicidad»** tiene mucha demanda (43 ideas el 21/12) pero **no se escribe hasta tener fuente oficial**: la ayuda de Amazon da 503, la ficha de la API solo dice «Con publicidad» en el título y la única página oficial que carga (Amazon Ads, 24/04/2026) habla de la pantalla de bloqueo **solo en EE. UU.** Las guías de terceros dicen que se quita pagando la diferencia: no es fuente.
- ✅ `kindle-para-ninos.html` (26/12). Si la gama Kindle Kids llega a Amazon.es, actualizarla.
- Siguiente con demanda: «kindle paperwhite o kindle básico».
- **Guía «pasar EPUB al Kindle»**: en `_borradores/` (con guion bajo para que GitHub Pages no lo publique; el 21/12 se vio que `borradores/` salía en la web). Sin escribir: la ayuda de Amazon no carga desde
  aquí (503 y bloqueo en Chrome) y no se escribe de memoria. Hace falta que David abra la página de
  ayuda de «Enviar a Kindle» y la pase, o leerla cuando cargue.
- Kindle vs Kobo (Kobo se vende en Amazon; specs de la API, ayuda de Kobo en help.kobo.com/hc/es;
  las fichas de kobo.com dan 403).
- Generaciones de Kindle, Kindle con o sin publicidad, Kindle para niños, para PDF y cómics.
- Ofertas por género y «cuándo hay ofertas Kindle» (Prime Day, Black Friday, Día del Libro).
- Ojo: las fichas de Amazon de 2026 hablan de «Kindle+»; comprobar si sustituye a Kindle Unlimited
  antes de escribir nada de suscripciones.
