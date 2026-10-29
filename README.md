# SICAF-TEST: Sistema Integral de Control Operativo y Administrativo de la Cafetería ITCA FEPADE

Repositorio oficial del proyecto académico SICAF-TEST v1.0, un prototipo funcional desarrollado bajo un enfoque ágil de 5 semanas para la gestión y control de operaciones de la cafetería del ITCA FEPADE Santa Tecla.

--------------------------------------------------------------------------------

## Características del MVP (Módulos Principales)

- Seguridad y Roles: Autenticación por roles (Administrador, Bodeguero, Cocinero, Cajero) y contraseñas cifradas con hash.

- Inventario y Kardex: Control de entradas, salidas, stock mínimo y alertas automáticas.

- Producción y Recetas: Registro de recetas por porción y descuento automático de materia prima del inventario.

- Mermas: Registro de mermas técnicas y por factor humano.

- Reportes y Compras: Generación y exportación de reportes en PDF y Excel, junto con requisiciones de compra.

- Dashboard: Visualización de producción diaria, insumos críticos y mermas.

--------------------------------------------------------------------------------

## Estructura del Repositorio

El repositorio está organizado para separar la documentación administrativa de control de calidad del código fuente de la aplicación:

sicaf-itca-fepade/

│

├── 01_plan/                  # Plan de Pruebas oficial en formato PDF

├── 02_casos_prueba/          # Matriz de Casos de Prueba y Trazabilidad en Excel

├── 03_evidencias/            # Capturas y registros por semana (Semana 1 a 5)

├── 04_defectos/              # Registro y seguimiento de incidencias

├── 05_reportes_generados/    # Archivos de ejemplo en PDF, Excel y CSV

├── 06_seed_data/             # Script de datos iniciales (seed-data.sql)

├── 07_documentacion/         # Manual de despliegue y lecciones aprendidas

│

├── src/                      # Código fuente del Backend (Node.js / Express)

│   ├── config/               # Configuración de base de datos

│   ├── controllers/          # Lógica de negocio (Inventario, Producción, etc.)

│   ├── models/               # Modelos y consultas

│   ├── routes/               # Rutas de la API

│   └── app.js                # Archivo principal del servidor

│

├── .gitignore                # Archivos ignorados por Git

├── package.json              # Dependencias y scripts de Node.js

└── README.md                 # Documentación del proyecto

--------------------------------------------------------------------------------

## Requisitos Técnicos e Instalación

### Requisitos Previos

- Node.js en versión LTS.

- Git.

### Pasos para levantar el proyecto localmente

1. Clonar el repositorio:

   git clone https://github.com/tu-usuario/sicaf-itca-fepade.git

   cd sicaf-itca-fepade

2. Instalar las dependencias de Node.js:

   npm install

3. Configurar las variables de entorno:

   Crear un archivo .env en la raíz del proyecto basándose en la configuración local y definir los accesos a la base de datos (SQLite para desarrollo o PostgreSQL para producción).

4. Ejecutar el servidor en modo de desarrollo:

   npm run dev

--------------------------------------------------------------------------------

## Autores y Roles

- Estudiante / Desarrollador / QA: Leonel Alexander Flores Zepeda

- Institución: ITCA FEPADE - Ingeniería en Desarrollo de Software