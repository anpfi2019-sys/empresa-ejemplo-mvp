# Design System

## Overview

Interfaz de producto densa y serena para trabajo administrativo. El contenido se organiza en una barra lateral estable, cabeceras compactas, tablas de datos y paneles de indicadores.

## Color

- Sidebar: `#0f172a`
- Main background: `#f8fafc`
- Surface: `#ffffff`
- Border: `#e2e8f0`
- Primary text: `#0f172a`
- Secondary text: `#64748b`
- Accent: `#3b82f6`
- Success: `#10b981`
- Warning: `#f59e0b`
- Danger: `#ef4444`

El azul se reserva para navegación activa y acciones principales. Verde, ámbar y rojo comunican estado y siempre se acompañan de texto o icono.

## Typography

Manrope para toda la aplicación, con `system-ui` como alternativa. Escala compacta: títulos de página de 20 px, títulos de panel de 14-16 px, texto normal de 14 px y etiquetas de 11-12 px. Sin espaciado negativo.

## Layout

Barra lateral de 224 px en escritorio y contenido principal desplazable. Separación base de 24 px entre secciones y 16 px entre elementos relacionados. Las tablas pueden tener desplazamiento horizontal en pantallas estrechas.

## Components

- Botones con iconos Lucide, estados de foco, carga y desactivado.
- Tarjetas solo para indicadores, herramientas o grupos funcionales reales.
- Radio máximo de 8-12 px según el componente.
- Tablas con cabecera discreta, alineación numérica a la derecha y filas escaneables.
- Insignias con texto explícito para validado, pendiente, error e ignorado.
- Estados vacíos que indican la siguiente acción disponible.

## Motion

Transiciones de estado de 150-200 ms. La entrada de página es una aparición breve y no bloquea contenido. Con movimiento reducido, las animaciones se desactivan.
