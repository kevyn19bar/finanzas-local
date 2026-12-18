# Finanzas Local (100% Offline en Android — Termux + SQLite + MacroDroid)

Servidor Fastify + SQLite nativo (`node:sqlite`, cero compilación nativa) + Frontend React compilado servido directamente en `http://127.0.0.1:3000`.

## 1. Instalación en Android (Termux)
1. Instala **Termux** (desde F-Droid) y opcionalmente **Termux:Boot** para inicio automático al encender el teléfono.
2. En Termux:
   ```bash
   pkg update && pkg install -y nodejs git
   git clone <TU_REPO_FINANZAS_LOCAL> ~/finanzas-local
   cd ~/finanzas-local
   bash termux-setup.sh
   npm start
   ```
3. Abre Chrome en tu teléfono en `http://127.0.0.1:3000` y toca **"Agregar a pantalla principal"** (funciona como app instalada sin internet).

## 2. Automatizaciones MacroDroid (URL base `http://127.0.0.1:3000`)

### A. Auto-registro de Bancos (Push / Gmail / SMS — Nu, Nequi, Bancolombia, Daviplata)
- **Disparador 1:** Notificación recibida → selecciona `Nubank` (Nu), `Nequi`, `Bancolombia`, `Daviplata`.
- **Disparador 2 (opcional para correos de alertas):** Notificación recibida → `Gmail` con filtro de contenido `Bancolombia` o `alertasynotificaciones` o `Davipay`.
- **Acción:** Solicitud HTTP → `POST http://127.0.0.1:3000/api/finanzas/importar-notificacion?auto_registrar=true`
- **Tipo de contenido:** `text/plain` *(importante: evita que los saltos de línea de Gmail rompan el JSON y usa los magic texts reales de MacroDroid; `{not_text}` NO existe en MacroDroid)*.
- **Cuerpo:**
  ```text
  APP: {not_app_name}
  TITULO: {not_title}
  TEXTO: {notification}
  EXTRA: {not_text_big}
  ```
- *(Incluye deduplicación automática por `idempotency_key`: si la notificación se reintenta, no duplica el gasto).*

### B. Gasto Rápido en Efectivo (Quick Tile / Widget / Geofence)
- **Disparador:** Mosaico de Ajustes Rápidos (o al salir de un supermercado por Geofence).
- **Acción 1:** Cuadro de diálogo de entrada → guarda variable `{lv=monto}` y `{lv=desc}`.
- **Acción 2:** Solicitud HTTP → `POST http://127.0.0.1:3000/api/finanzas/macrodroid/gasto-rapido`
- **Cuerpo:**
  ```json
  {"monto": "{lv=monto}", "descripcion": "{lv=desc}", "cuenta": "EFECTIVO", "tipo": "GASTO"}
  ```
- **Acción 3:** Mostrar notificación con la respuesta JSON (`mensaje_notificacion`).

### C. Resumen Diario Nativo (7:00 AM / 9:00 PM)
- **Disparador:** Día/Hora (ej. 07:00 y 21:00).
- **Acción 1:** Solicitud HTTP → `GET http://127.0.0.1:3000/api/finanzas/macrodroid/resumen-diario` → guardar respuesta en `{lv=resumen_json}`.
- **Acción 2:** Diccionario / JSON Parse de `texto_notificacion` → Mostrar Notificación Android.

### D. Backup Semanal Automático a `Download/`
- **Disparador:** Domingo 23:00.
- **Acción:** Solicitud HTTP → `GET http://127.0.0.1:3000/api/finanzas/backup/export` → Guardar respuesta en archivo `/storage/emulated/0/Download/finanzas-backup.json`.
