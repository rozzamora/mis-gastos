# Mis Gastos

App personal para llevar el control de tus gastos diarios. Funciona sin internet y **todos los datos se guardan solo en tu iPhone** (no hay servidor ni cuenta).

## Qué hace
- **Acumulado del mes siempre visible** arriba, con barra de presupuesto, gasto de la quincena y de hoy.
- **Registro en 2 pasos:** botón **+** → monto → categoría (obligatoria). Nota y fecha opcionales.
- **Resumen quincenal automático** (1–15 y 16–fin de mes): al empezar una quincena nueva te muestra cómo te fue en la anterior; el día 1 también incluye el cierre del mes.
- **Totales mes con mes** con desglose por quincena y por categoría.
- **Alertas:** 50 %, 80 % y 100 % del presupuesto mensual; 80 % y 100 % del límite por categoría; ritmo de gasto acelerado; gasto grande (≥ 15 % del presupuesto); día con más del doble de tu promedio.
- **Categorías editables** (hasta 8): Personal, Comida, Diversión y Pareja por defecto.
- **Respaldo** en JSON e importación, y exportación a CSV para Excel.

## Instalarla en el iPhone
Una PWA necesita estar servida por **HTTPS** para funcionar sin internet. La opción gratuita más simple es GitHub Pages:

1. Sube esta carpeta a un repositorio de GitHub y activa **Settings → Pages** (rama `main`, carpeta raíz).
2. En el iPhone abre la URL `https://<tu-usuario>.github.io/<repo>/` en **Safari**.
3. Toca **Compartir** ⬆️ → **Agregar a inicio**.
4. Abre “Mis Gastos” desde el ícono. En **Ajustes** de la app activa las notificaciones (iOS 16.4+).

> Tus gastos no se suben a GitHub: solo el código. Los datos se quedan en el almacenamiento local de la app en tu teléfono.

## Probar en la computadora
```
python -m http.server 8123
```
y abre http://localhost:8123

## Actualizar la app
Si cambias algún archivo, sube el número en `CACHE` de `sw.js` (p. ej. `misgastos-v2`) para que el iPhone descargue la versión nueva. Se aplica al abrir la app por segunda vez.

## Limitaciones
- Las alertas se generan al registrar un gasto o al abrir la app. Sin un servidor, iOS no permite que la app mande avisos mientras está cerrada (por ejemplo, un recordatorio diario). Para eso puedes usar una automatización de **Atajos** o un recordatorio en la app **Recordatorios**.
- Si borras la app del inicio, iOS borra sus datos: exporta un respaldo de vez en cuando.
