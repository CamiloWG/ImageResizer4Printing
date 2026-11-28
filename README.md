# ImageResizer4Printing - App

Aplicación web, solo frontend, para recortar fotos en figuras de tamaño exacto (por ahora, círculos) y luego imprimirlas y cortarlas con Cricut.

- **PNG a 300 DPI con fondo transparente**, una por imagen, para *Print Then Cut* en Cricut Design Space.
- **Hoja PDF** que acomoda todas las figuras (en cuadrícula o en tresbolillo) para aprovechar el papel.
- Todo se procesa en el navegador: las imágenes no salen de tu equipo.

## Uso

1. **Imágenes:** sube una o varias fotos (botón, arrastrar o pegar). En cada una indica cuántas copias quieres; **Llenar hoja** agrega copias hasta completar la última hoja.
2. **Ajustar:** elige el diámetro en cm y encuadra la foto (arrastrar, zoom, rotación, espejo). La línea rosa es el corte; la punteada, la zona segura. El indicador de resolución avisa si la foto se verá borrosa a ese tamaño.
3. **Hoja para imprimir:** papel, margen, separación, sangrado y acomodo. La vista previa muestra cuántas hojas salen.

### ¿PNG o PDF?

- **PNG → Print Then Cut.** Súbelo a Design Space, comprueba que ancho y alto sean el tamaño elegido y corrígelo a mano si no lo son. Duplica las copias e imprime desde Design Space, que agrega las marcas del sensor y su propio sangrado.
- **PDF → hoja completa.** La Cricut no puede leer esta hoja para cortar sola, porque no lleva las marcas del sensor. Úsala si recortas a mano o alineas el corte por tu cuenta. Imprime siempre al **100 % / tamaño real** y mide la barra de 5 cm.

## Desarrollo

No hay dependencias ni build: es HTML, CSS y JavaScript con módulos nativos.

```bash
npm start   # sirve la app en http://localhost:8000 (usa python3)
npm test    # pruebas de la lógica: acomodo, PDF y DPI del PNG (Node 20 o superior)
```

Los módulos se cargan como ES modules, así que abrir `index.html` con doble clic (`file://`) no funciona: hace falta un servidor local.

| Archivo | Qué hace |
| --- | --- |
| `src/layout.js` | Acomodo de figuras en hojas (cuadrícula por filas o tresbolillo) |
| `src/pdf.js` | Generador mínimo de PDF (imágenes JPEG recortadas, guías, barra de escala) |
| `src/png-dpi.js` | Escribe 300 DPI en el PNG (chunk `pHYs`) |
| `src/render.js` | Dibuja la figura en un canvas a la resolución de salida |
| `src/editor.js` | Editor interactivo de encuadre |
| `src/shapes.js` | Figuras de recorte; aquí se agregan nuevas |
| `src/main.js` | Interfaz y estado |

## Publicar en GitHub Pages

El despliegue es automático con GitHub Actions (`.github/workflows/deploy.yml`). En cada push a `main` corre las pruebas y, si pasan, publica `index.html`, `styles.css` y `src/`.

Configuración, una sola vez: en el repositorio, **Settings → Pages → Build and deployment → Source: GitHub Actions**.

La app queda en `https://<tu-usuario>.github.io/<nombre-del-repo>/`. También se puede lanzar a mano desde la pestaña **Actions** con **Run workflow**.

Las rutas son relativas, así que funciona dentro de la subcarpeta del repositorio sin configurar nada más.
