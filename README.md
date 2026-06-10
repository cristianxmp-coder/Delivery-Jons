
# DeliveryJOSE app development

This is a code bundle for DeliveryJOSE app development. The original project is available at https://www.figma.com/design/947yQ1lmCXf5mpsGg3FmcM/DeliveryJOSE-app-development.

## Frontend - Ejecutar desarrollo

Desde la raíz del proyecto:

```bash
npm i
npm run dev
```

El frontend estará disponible en `http://127.0.0.1:5173/`.

## Backend Django - Configuración rápida (PostgreSQL)

### Archivos de entorno

- `.env`: archivo real que Django lee al iniciar. Guarda la conexion local a PostgreSQL y valores sensibles como `POSTGRES_PASSWORD`. Esta ignorado por Git.
- `.env.example`: plantilla sin secretos reales. Sirve para reconstruir `.env` en otro equipo o despues de descargar el proyecto.
- `backend/venv/`: entorno virtual de Python. Guarda paquetes instalados como Django, `python-dotenv`, `reportlab` y `psycopg2-binary`. No guarda variables de conexion.

En resumen: `venv` guarda dependencias; `.env` guarda configuracion.

### 1. Instalar dependencias

Desde la raíz del proyecto:

```bash
npm run setup:all
```

Esto instala:
- Dependencias del frontend (`npm install`)
- Dependencias de Python del backend (`pip install -r backend/requirements.txt`)
- Migraciones de Django en PostgreSQL
- Datos iniciales en PostgreSQL (`npm run backend-seed`)
- Verificacion de Django
- Build de produccion del frontend

### 2. Ejecutar migraciones manualmente si hace falta

```bash
npm run backend-migrate
```

Esto crea o actualiza las tablas necesarias en PostgreSQL dentro de la base configurada en `.env`.

### 3. Crear usuario administrador

```bash
npm run backend-create-superuser
```

Te pedirá:
- Usuario (ej: `admin`)
- Email (ej: `admin@localhost`)
- Contraseña (ej: `admin123`)

### 4. Iniciar servidor Django

```bash
npm run backend-dev
```

El servidor estará disponible en `http://127.0.0.1:8000/`.

### Datos iniciales

Si el admin aparece vacio o necesitas restaurar los datos base:

```bash
npm run backend-seed
```

Esto crea/actualiza productos, trabajadores, pedidos de ejemplo y caja chica en PostgreSQL sin duplicarlos.

## Acceso a funcionalidades

### Admin Django (gestionar roles, productos, pedidos, nóminas)

```
http://127.0.0.1:8000/admin/
```

Ingresa con el usuario y contraseña que creaste en el paso 3.

### Vistas del backend (HTML templates)

- **Productos por rol**: `http://127.0.0.1:8000/core/products/comedor/`
- **Agregar producto**: `http://127.0.0.1:8000/core/products/add/`
- **Pedidos**: `http://127.0.0.1:8000/core/orders/`
- **Crear pedido**: `http://127.0.0.1:8000/core/orders/add/`
- **Nóminas**: `http://127.0.0.1:8000/core/payroll/`

### Funcionalidades principales

#### Roles y Productos
- Crea roles (ej: "comedor", "almacén", "cocina")
- Asigna usuarios a roles
- Crea productos dentro de cada rol con nombre y precio
- Desde `http://127.0.0.1:8000/admin/` puedes gestionar todo

#### Pedidos
- Crea pedidos con nombre, precio y producto asociado
- Cada pedido registra quién lo creó y cuándo
- Desde el listado de pedidos (`/core/orders/`) puedes:
  - **Exportar a PDF**: descarga el pedido en PDF
  - **Agregar a nómina**: suma el pedido a la nómina del día

#### Nóminas
- Se crean/actualizan automáticamente al agregar pedidos
- Listado ordenado por fecha
- Muestra creador y última actualización con hora y usuario
- Descarga de PDF con todos los ítems y total

## Pasos rápidos (resumen)

```bash
# 1. Clonar/descargar y cambiar a carpeta
cd "C:\Users\novic\Downloads\DeliveryJOSE app"

# 2. Instalar, migrar, verificar y compilar
npm run setup:all

# 3. Crear usuario admin
npm run backend-create-superuser

# 4. En terminal 1: Iniciar backend
npm run backend-dev

# 5. En terminal 2: Iniciar frontend
npm run dev
```

Luego abre:
- Backend: `http://127.0.0.1:8000/`
- Admin: `http://127.0.0.1:8000/admin/`
- Frontend: `http://127.0.0.1:5173/`

## Estructura funcional actualizada

- **Vite/React (`src/`)**: ejecuta la interfaz principal en `http://127.0.0.1:5173/`, con roles, comedor, rutas, contabilidad, nominas por fecha, abonos, vista previa de factura y exportacion rapida PDF/Excel desde el navegador.
- **Django (`backend/`)**: gestiona modelos, base PostgreSQL, admin, archivos JSON diarios, endpoints para React y reportes PDF/Excel persistentes.
- **Admin Django**: reconoce roles, productos, pedidos, lineas de pedido, abonos y nominas.

### API Django para Vite/React

- **Pedidos JSON**: `http://127.0.0.1:8000/core/api/orders/`
- **Observaciones de comedor**: `http://127.0.0.1:8000/core/api/observations/`
- **Nominas diarias JSON**: `http://127.0.0.1:8000/core/api/payroll/`
- **Detalle de nomina**: `http://127.0.0.1:8000/core/api/payroll/<id>/`
- **Registrar abono**: `POST http://127.0.0.1:8000/core/api/orders/<id>/payments/`
- **Exportar nomina PDF**: `http://127.0.0.1:8000/core/payroll/<id>/export_pdf/`
- **Exportar nomina Excel**: `http://127.0.0.1:8000/core/payroll/<id>/export_excel/`

Cada consulta de nomina deja una copia JSON en `backend/data/daily_sales/<fecha>.json`. Los abonos actualizan el pedido, el saldo pendiente y el reporte diario.

### Comedor y facturacion

- Comedor muestra cantidades agrupadas y un subapartado de avisos por cada observacion del cliente.
- Cada aviso incluye cliente, direccion, pedido exacto y la indicacion especial.
- Contabilidad puede abrir una venta previa y ver una previsualizacion tipo cotizacion/factura con direcciones, contacto, IVA y total.

## Nota sobre la base de datos

Se usa **PostgreSQL**. La conexion se configura en `.env`:

```env
POSTGRES_DB=deliveryjose
POSTGRES_USER=postgres
POSTGRES_PASSWORD=12345
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
```

Para verificar la conexion:

```bash
backend\venv\Scripts\python backend\manage.py shell
```

Dentro del shell:

```python
from django.db import connection
connection.vendor
```

Debe devolver:

```python
'postgresql'
```
