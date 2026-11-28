# Requisitos y decisiones

Última actualización: 2026-11-27.

## Objetivo

Recortar fotos en figuras de tamaño físico exacto para imprimirlas y cortarlas con Cricut, sin pelear con Word para que las medidas cuadren.

## Flujo

Subir fotos → elegir figura (círculo) → tamaño en cm → encuadrar → exportar:

- PNG individual para *Print Then Cut* (Design Space imprime las marcas del sensor y corta).
- PDF con todas las figuras acomodadas para aprovechar el papel.

## Requisitos implementados

| Requisito | Detalle |
| --- | --- |
| Varias imágenes | Subir con botón, arrastrar o pegar; copias por imagen |
| Figura círculo | Diámetro en cm (con equivalencia en pulgadas) y tamaños rápidos |
| Encuadre | Mover, zoom, rotación, espejo, color de fondo; con zoom ≥ 1 la foto siempre cubre la figura |
| Zona segura | Círculo interior configurable (mm), solo como guía en pantalla |
| Aviso de resolución | DPI efectivo: ≥ 240 bueno, 150–240 aceptable, < 150 bajo. Son umbrales orientativos, no una norma |
| PNG | 300 DPI escritos en el archivo (`pHYs`), fondo transparente y sin sangrado: el borde es la línea de corte |
| PDF | Carta, A4 u Oficio; margen, separación y sangrado; línea de corte opcional; barra de 5 cm para verificar la escala |
| Acomodo | Cuadrícula por filas o "máximo aprovechamiento", que usa tresbolillo cuando caben más (ej.: 15 en vez de 12 círculos de 5 cm en Carta con margen de 10 mm y separación de 3 mm) |
| Llenar hoja | Agrega copias de una imagen hasta completar la última hoja |
| Privacidad | Todo en el navegador; solo se guardan los ajustes de la hoja en `localStorage` |

## Decisiones

- **Sin framework ni build (vanilla JS + ES modules).** Motivo: la instalación con npm no se pudo ejecutar en la sesión de desarrollo y, sin build, GitHub Pages sirve el repo tal cual. La lógica (`layout`, `pdf`, `png-dpi`, `units`, `shapes`) no depende del DOM y se reutilizaría tal cual si se migra a React. **Pendiente:** confirmar si se migra a Vite + React.
- **PDF generado a mano** en lugar de una librería: solo se necesitan imágenes JPEG recortadas, líneas y un texto. Se validó la estructura con pruebas y abriendo el resultado en macOS.
- **El PNG no lleva sangrado**: Design Space agrega el suyo. El sangrado del PDF extiende la orilla de la foto cuando esta termina justo en la línea de corte.

## Limitaciones conocidas

- El PDF **no** sirve para que la Cricut corte sola, porque no lleva las marcas del sensor de Design Space.
- Con tamaños mezclados, el acomodo es por filas y puede dejar huecos.
- Las fotos HEIC solo abren en navegadores que las soportan, como Safari.

## Por verificar con el equipo real

- [ ] Cómo interpreta Design Space el tamaño de un PNG al subirlo (no hay documentación oficial sobre DPI). Prueba: subir un PNG de 5 cm y medir.
- [ ] Tamaño máximo de *Print Then Cut* para la máquina concreta: [tabla oficial de Cricut](https://help.cricut.com/hc/en-us/articles/360009429814-How-large-can-I-Print-Then-Cut).
- [ ] Imprimir el PDF al 100 % y medir la barra de 5 cm con regla.

## Ideas siguientes

Más figuras (cuadrado, corazón, hexágono), borde o marco tipo sticker, exportar todas las PNG en un ZIP y guardar proyectos.
