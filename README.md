# SØD Runner

Endless runner web game listo para deploy automático en Vercel.

## Controles

- Click / tap / Space / ArrowUp / W: saltar.
- Máximo **2 saltos por ciclo aéreo**.
- El tercer click no hace nada.
- El contador de saltos se resetea únicamente cuando SØD vuelve a tocar el suelo.

## Deploy en Vercel

1. Descomprimí el ZIP y subí la carpeta a un repositorio de GitHub.
2. En Vercel: **Add New → Project → Import Git Repository**.
3. Vercel usa automáticamente `vercel.json`.
4. Deploy.

No hay variables de entorno ni dependencias externas. Los assets están dentro de `public/assets/`, así que producción no depende de Imgur.

## Build local

```bash
npm run check
npm run build
```

El build final queda en `dist/`.
